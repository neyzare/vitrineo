import { HttpException, HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isValidSiret } from '@weboria/site-schema';
import type { SiretLookupResponse } from '@weboria/shared-types';
import type Redis from 'ioredis';
import { REDIS } from '../common/redis.module';
import type { ApiEnv } from '../config/env';

/** Réponse de l'annuaire gardée 24 h (les données changent rarement, l'annuaire est limité). */
const CACHE_TTL_SECONDS = 24 * 60 * 60;
const NOT_FOUND_TTL_SECONDS = 60 * 60;
/** Recherches par utilisateur sur 10 minutes. */
const USER_LIMIT = 20;
const USER_WINDOW_SECONDS = 10 * 60;
/** Au-delà, saisie manuelle : l'onboarding ne doit jamais attendre l'annuaire. */
const TIMEOUT_MS = 3_000;

/** Formes juridiques courantes (nomenclature INSEE des catégories juridiques). */
const LEGAL_FORMS: Readonly<Record<string, string>> = {
  '1000': 'EI',
  '5498': 'EURL',
  '5499': 'SARL',
  '5599': 'SA',
  '5710': 'SAS',
  '5720': 'SASU',
};

const NOT_FOUND: SiretLookupResponse = { found: false, legal: null };

interface DirectoryAddress {
  siret?: string;
  adresse?: string;
  numero_voie?: string | null;
  indice_repetition?: string | null;
  type_voie?: string | null;
  libelle_voie?: string | null;
  code_postal?: string;
  libelle_commune?: string;
  etat_administratif?: string;
}

interface DirectoryResult {
  nom_complet?: string;
  nom_raison_sociale?: string | null;
  nature_juridique?: string | null;
  etat_administratif?: string;
  dirigeants?: { nom?: string; prenoms?: string; qualite?: string; type_dirigeant?: string }[];
  siege?: DirectoryAddress;
  matching_etablissements?: DirectoryAddress[];
}

/**
 * Pré-remplissage des mentions légales depuis le SIRET, par l'annuaire public des entreprises
 * (recherche-entreprises.api.gouv.fr, sans clé). Toute panne, entreprise fermée ou non
 * diffusible donne `found: false` : l'artisan saisit alors ses informations à la main.
 */
@Injectable()
export class SiretLookupService {
  private readonly logger = new Logger(SiretLookupService.name);
  private readonly baseUrl: string;

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    config: ConfigService<ApiEnv, true>,
  ) {
    this.baseUrl = config.get('SIRET_LOOKUP_URL', { infer: true }).replace(/\/+$/, '');
  }

  async lookup(userId: string, rawSiret: string): Promise<SiretLookupResponse> {
    const siret = rawSiret.replace(/\s/g, '');
    // Clé de Luhn vérifiée avant tout appel : pas de requête inutile vers l'annuaire.
    if (!isValidSiret(siret) || !this.baseUrl) return NOT_FOUND;

    const cacheKey = `siret:${siret}`;
    const cached = await this.redis.get(cacheKey);
    if (cached) return JSON.parse(cached) as SiretLookupResponse;

    const limitKey = `siret-limit:${userId}`;
    const [[, count]] = (await this.redis
      .multi()
      .incr(limitKey)
      .expire(limitKey, USER_WINDOW_SECONDS, 'NX')
      .exec()) as [[Error | null, number], [Error | null, number]];
    if (count > USER_LIMIT) {
      throw new HttpException(
        'Beaucoup de recherches en peu de temps. Saisissez vos informations à la main.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    let result: SiretLookupResponse;
    try {
      const url = `${this.baseUrl}/search?q=${siret}&page=1&per_page=1`;
      const response = await fetch(url, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = (await response.json()) as { results?: DirectoryResult[] };
      result = toLegal(siret, body.results?.[0]);
    } catch (error) {
      // Annuaire indisponible ou lent : saisie manuelle, sans rien garder en cache.
      this.logger.warn(`Annuaire des entreprises indisponible : ${String(error)}`);
      return NOT_FOUND;
    }
    // Introuvable : gardé peu de temps (une entreprise tout juste créée apparaît vite).
    const ttl = result.found ? CACHE_TTL_SECONDS : NOT_FOUND_TTL_SECONDS;
    await this.redis.set(cacheKey, JSON.stringify(result), 'EX', ttl);
    return result;
  }
}

/** Réponse de l'annuaire → informations légales, ou introuvable. Exportée pour les tests. */
export function toLegal(siret: string, result: DirectoryResult | undefined): SiretLookupResponse {
  const establishment = result?.matching_etablissements?.find((item) => item.siret === siret);
  if (!result || !establishment || establishment.etat_administratif !== 'A') return NOT_FOUND;

  const legalName = result.nom_raison_sociale || result.nom_complet || '';
  const postalCode = establishment.code_postal ?? '';
  const city = establishment.libelle_commune ?? '';
  const street = streetOf(establishment, result.siege);
  const director = directorOf(result);

  const values = [legalName, street, postalCode, city, director];
  // Entreprise non diffusible : l'annuaire masque ses données (« [ND] »).
  if (values.some((value) => value.includes('[ND]')) || !legalName || !postalCode) {
    return NOT_FOUND;
  }
  return {
    found: true,
    legal: {
      legalName,
      legalForm: LEGAL_FORMS[result.nature_juridique ?? ''] ?? '',
      director: titleCase(director),
      street: titleCase(street),
      postalCode,
      city: titleCase(city),
    },
  };
}

/**
 * Rue de l'établissement : champs détaillés du siège quand c'est lui (le libellé complet mêle
 * complément et numéro : « 22-30 22 AVENUE… »), sinon ce qui précède le code postal.
 */
function streetOf(establishment: DirectoryAddress, siege: DirectoryAddress | undefined): string {
  if (siege && siege.siret === establishment.siret && siege.libelle_voie) {
    const number = [siege.numero_voie, siege.indice_repetition].filter(Boolean).join(' ');
    return [number, siege.type_voie, siege.libelle_voie].filter(Boolean).join(' ').trim();
  }
  const address = establishment.adresse ?? '';
  return address.split(` ${establishment.code_postal ?? ''} `)[0]?.trim() ?? '';
}

/**
 * Dirigeant à citer : le gérant ou le président (jamais un simple administrateur), sinon
 * rien (saisie). Le nom de naissance entre parenthèses est retiré.
 */
function directorOf(result: DirectoryResult): string {
  const people = (result.dirigeants ?? []).filter(
    (item) => item.type_dirigeant === 'personne physique',
  );
  const person =
    people.find((item) =>
      /g[ée]rant|pr[ée]sident|dirigeant|entrepreneur/i.test(item.qualite ?? ''),
    ) ?? (result.nature_juridique === '1000' ? people[0] : undefined);
  if (!person) return '';
  const name = (person.nom ?? '').replace(/\s*\(.*?\)\s*/g, ' ').trim();
  return `${person.prenoms ?? ''} ${name}`.trim();
}

const LOWER_WORDS = new Set([
  'de',
  'du',
  'des',
  'la',
  'le',
  'les',
  'et',
  'en',
  'sur',
  'sous',
  'aux',
  'au',
]);

/** « 12 RUE DES CARMES » → « 12 Rue des Carmes » (l'annuaire écrit tout en majuscules). */
function titleCase(value: string): string {
  return value
    .toLowerCase()
    .split(' ')
    .map((word, index) =>
      index > 0 && LOWER_WORDS.has(word)
        ? word
        : word.replace(
            /(^|[-'’])(\p{L})/gu,
            (_match, separator: string, letter: string) => `${separator}${letter.toUpperCase()}`,
          ),
    )
    .join(' ');
}
