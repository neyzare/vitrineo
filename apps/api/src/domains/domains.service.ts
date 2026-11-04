import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  dnsInstructions,
  type DomainOffer,
  domainCandidates,
  includedDomainPaid,
  includedDomainUsed,
  TRANSFER_CODE_DELAY_MS,
  lockSiteDomains,
  newVerificationToken,
  type ParsedHostname,
  parseCustomHostname,
  requestCachePurge,
  restorePrimaryDomain,
} from '@weboria/server-domains';
import { type Prisma, PrismaService } from '@weboria/server-prisma';
import { DOMAIN_JOBS, type DomainJob, domainJobId, QUEUES } from '@weboria/server-queues';
import {
  DOMAIN_ERRORS,
  type DomainSearchResponse,
  type DomainSuggestion,
  normalizeHostname,
  type SiteDomain,
  type SiteDomainsResponse,
} from '@weboria/shared-types';
import type { Queue } from 'bullmq';
import type Redis from 'ioredis';
import { STRIPE, type StripeContext } from '../billing/stripe.module';
import { REDIS } from '../common/redis.module';
import { isUniqueViolation } from '../common/prisma-errors';
import { InternalSitesService } from '../internal-sites/internal-sites.service';
import { SiteCacheService } from '../site-cache/site-cache.service';
import { DOMAINS, type DomainsContext } from './domains.context';

/** Recherches par utilisateur sur 10 minutes (chaque nom interroge le registrar). */
const SEARCH_LIMIT = 30;
const SEARCH_WINDOW_SECONDS = 10 * 60;
/** Disponibilité et prix gardés 10 minutes par nom. */
const OFFER_TTL_SECONDS = 10 * 60;
/** Délai par nom pendant une recherche : au-delà, disponibilité inconnue. */
const SEARCH_TIMEOUT_MS = 3000;
/** Domaines reliés (non échoués) par site : au-delà, abus. */
const MAX_CONNECTED_DOMAINS = 5;
/** Demande d'un autre site non vérifiée au-delà : remplaçable (la preuve TXT départage). */
const STALE_CLAIM_MS = 24 * 60 * 60_000;
const FAILED_RELEASE_MS = 30 * STALE_CLAIM_MS;

type DomainRow = {
  id: string;
  hostname: string;
  type: 'SUBDOMAIN' | 'CUSTOM';
  status: SiteDomain['status'];
  isPrimary: boolean;
  managedByWeboria: boolean;
  verificationToken: string | null;
  expiresAt: Date | null;
  registeredAt: Date | null;
  lastCheckedAt: Date | null;
  lastIssue: string | null;
  createdAt: Date;
};

const DOMAIN_SELECT = {
  id: true,
  hostname: true,
  type: true,
  status: true,
  isPrimary: true,
  managedByWeboria: true,
  verificationToken: true,
  expiresAt: true,
  registeredAt: true,
  lastCheckedAt: true,
  lastIssue: true,
  createdAt: true,
} as const;

/** Choix de l'étape Domaine de l'inscription (hors sous-domaine seul). */
export type DomainChoice = { kind: 'purchase' | 'connect'; hostname: string };

/**
 * Domaines d'un site : recherche et achat du domaine inclus dans la formule, connexion d'un
 * domaine existant (instructions DNS, vérification par le worker), retrait, code de transfert.
 * Aucune écriture DNS ni commande ici : tout passe par la file `domains`.
 */
@Injectable()
export class DomainsService {
  private readonly logger = new Logger(DomainsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(DOMAINS) private readonly ctx: DomainsContext,
    @InjectQueue(QUEUES.domains) private readonly queue: Queue<DomainJob>,
    private readonly cache: SiteCacheService,
    private readonly sites: InternalSitesService,
    @Optional() @Inject(STRIPE) private readonly stripe: StripeContext | null = null,
  ) {}

  async list(siteId: string): Promise<SiteDomainsResponse> {
    const [domains, canPurchase, used] = await Promise.all([
      this.prisma.domain.findMany({
        where: { siteId },
        orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
        select: DOMAIN_SELECT,
      }),
      this.purchaseAllowed(siteId),
      this.includedDomainUsed(siteId),
    ]);
    return {
      domains: domains.map((domain) => this.toDto(domain)),
      includedDomainAvailable: !used,
      canPurchase,
    };
  }

  // --- Recherche -----------------------------------------------------------------------------

  async search(siteId: string, userId: string, query: string): Promise<DomainSearchResponse> {
    const city = await this.siteCity(siteId);
    const candidates = domainCandidates(query, this.ctx.tlds, { city });
    if (!candidates.length) {
      throw new BadRequestException({
        message: 'Saisissez le nom de votre entreprise (deux lettres au moins).',
        code: DOMAIN_ERRORS.invalid,
      });
    }
    await this.limitSearches(userId);
    const [offers, used] = await Promise.all([
      Promise.all(candidates.map((hostname) => this.offer(hostname))),
      this.prisma.domain.findMany({
        where: { hostname: { in: candidates } },
        select: { hostname: true },
      }),
    ]);
    const taken = new Set(used.map((domain) => domain.hostname));
    return {
      query,
      suggestions: candidates.map((hostname, index) =>
        taken.has(hostname)
          ? { hostname, available: false, included: false, reason: 'Déjà pris' }
          : this.suggestion(hostname, offers[index] ?? null),
      ),
    };
  }

  private suggestion(hostname: string, offer: DomainOffer | null): DomainSuggestion {
    if (!offer) {
      return {
        hostname,
        available: null,
        included: false,
        reason: 'Vérification impossible, réessayez.',
      };
    }
    if (!offer.available) {
      return { hostname, available: false, included: false, reason: 'Déjà pris' };
    }
    if (!this.includedOffer(hostname, offer)) {
      return { hostname, available: true, included: false, reason: 'Non inclus dans la formule' };
    }
    return { hostname, available: true, included: true, reason: null };
  }

  /** Extension proposée et prix sous le plafond. */
  private includedOffer(hostname: string, offer: DomainOffer): boolean {
    const tld = hostname.slice(hostname.indexOf('.') + 1);
    return (
      offer.available &&
      offer.priceCents !== null &&
      offer.priceCents <= this.ctx.priceCapCents &&
      this.ctx.tlds.includes(tld)
    );
  }

  /** Disponibilité d'un nom (cache 10 min) ; `null` si le registrar ne répond pas à temps. */
  private async offer(hostname: string): Promise<DomainOffer | null> {
    const key = `domain-offer:${hostname}`;
    const cached = await this.redis.get(key).catch(() => null);
    if (cached) return JSON.parse(cached) as DomainOffer;
    try {
      const offer = await this.ctx.registrar.check(hostname, SEARCH_TIMEOUT_MS);
      await this.redis.set(key, JSON.stringify(offer), 'EX', OFFER_TTL_SECONDS).catch(() => null);
      return offer;
    } catch (error) {
      this.logger.warn(`Disponibilité de ${hostname} inconnue : ${String(error)}`);
      return null;
    }
  }

  private async limitSearches(userId: string): Promise<void> {
    const key = `domain-search-limit:${userId}`;
    let count = 0;
    try {
      [[, count]] = (await this.redis
        .multi()
        .incr(key)
        .expire(key, SEARCH_WINDOW_SECONDS, 'NX')
        .exec()) as [[Error | null, number], [Error | null, number]];
    } catch (error) {
      // Redis indisponible : recherche permise (le registrar a ses propres limites).
      this.logger.warn(`Limite des recherches de domaine illisible : ${String(error)}`);
    }
    if (count > SEARCH_LIMIT) {
      throw new HttpException(
        'Beaucoup de recherches en peu de temps. Réessayez dans quelques minutes.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /** Ville de l'entreprise (variante `nom-ville.fr`) : mentions légales ou contenu publié. */
  private async siteCity(siteId: string): Promise<string | null> {
    const site = await this.prisma.site.findUnique({
      where: { id: siteId },
      select: { onboarding: true, publishedContent: { select: { data: true } } },
    });
    const legal = (site?.onboarding as { legal?: { city?: unknown } } | null)?.legal;
    if (typeof legal?.city === 'string') return legal.city;
    const content = site?.publishedContent?.data as {
      business?: { address?: { city?: unknown } };
    } | null;
    const city = content?.business?.address?.city;
    return typeof city === 'string' ? city : null;
  }

  // --- Achat du domaine inclus ---------------------------------------------------------------

  /**
   * Domaine inclus choisi depuis l'écran Nom de domaine : site en ligne, abonnement payé et à
   * jour, droit de la formule encore libre, nom disponible sous le plafond.
   */
  async purchase(siteId: string, input: string): Promise<SiteDomain> {
    const site = await this.prisma.site.findUniqueOrThrow({
      where: { id: siteId },
      select: { status: true },
    });
    if (site.status !== 'ACTIVE' || !(await this.purchaseAllowed(siteId))) {
      throw new ForbiddenException({
        message: 'Le domaine inclus se commande avec un abonnement payé et à jour.',
        code: DOMAIN_ERRORS.subscriptionRequired,
      });
    }
    if (await this.includedDomainUsed(siteId)) throw includedUsed();
    const hostname = await this.validatePurchase(siteId, input);
    const domain = await this.createRegistration(siteId, hostname);
    return this.toDto(domain);
  }

  /** Abonnement en cours (le code de transfert est remis sans délai à la fin de l'abonnement). */
  private async subscriptionActive(siteId: string): Promise<boolean> {
    if (!this.stripe) return true;
    const subscription = await this.prisma.subscription.findUnique({
      where: { siteId },
      select: { status: true },
    });
    return !!subscription && !['CANCELED', 'INCOMPLETE_EXPIRED'].includes(subscription.status);
  }

  /** Achat possible maintenant (le worker applique la même règle avant de commander). */
  private purchaseAllowed(siteId: string): Promise<boolean> {
    return includedDomainPaid(this.prisma, siteId, this.stripe !== null);
  }

  /** Droit au domaine inclus utilisé (domaine détenu, ou commandé depuis moins de 12 mois). */
  private includedDomainUsed(siteId: string): Promise<boolean> {
    return includedDomainUsed(this.prisma, siteId);
  }

  /**
   * Nom achetable pour ce site : domaine nu sur une extension proposée, libre chez nous et
   * chez le registrar, prix sous le plafond (disponibilité relue, sans cache).
   */
  async validatePurchase(
    siteId: string,
    input: string,
    options: { allowUnknown?: boolean } = {},
  ): Promise<string> {
    const parsed = this.parse(input);
    const tld = parsed.hostname.slice(parsed.hostname.indexOf('.') + 1);
    if (!parsed.apex || !this.ctx.tlds.includes(tld)) {
      throw new BadRequestException({
        message: `Extensions incluses : ${this.ctx.tlds.map((item) => `.${item}`).join(', ')}.`,
        code: DOMAIN_ERRORS.notIncluded,
      });
    }
    await this.assertFree(siteId, parsed.hostname);
    let offer: DomainOffer;
    try {
      offer = await this.ctx.registrar.check(parsed.hostname);
    } catch (error) {
      this.logger.warn(`Disponibilité de ${parsed.hostname} inconnue : ${String(error)}`);
      // Inscription : une panne du registrar ne bloque pas le paiement (le worker revérifie
      // disponibilité et prix avant de commander).
      if (options.allowUnknown) return parsed.hostname;
      throw new ServiceUnavailableException({
        message: 'Vérification du nom impossible pour le moment. Réessayez.',
        code: DOMAIN_ERRORS.searchUnavailable,
      });
    }
    if (!offer.available) {
      throw new ConflictException({
        message: 'Ce nom de domaine est déjà pris.',
        code: DOMAIN_ERRORS.unavailable,
      });
    }
    if (!this.includedOffer(parsed.hostname, offer)) {
      throw new BadRequestException({
        message: 'Ce nom de domaine n’est pas inclus dans la formule.',
        code: DOMAIN_ERRORS.notIncluded,
      });
    }
    return parsed.hostname;
  }

  /**
   * Domaine inclus en attente de commande. Le worker commande seulement après le premier
   * paiement de l'abonnement ; l'index unique partiel garantit un seul domaine inclus.
   */
  private async createRegistration(siteId: string, hostname: string): Promise<DomainRow> {
    await this.releaseStaleClaim(siteId, hostname);
    let domain: DomainRow;
    try {
      domain = await this.prisma.domain.create({
        data: {
          siteId,
          hostname,
          type: 'CUSTOM',
          status: 'REGISTERING',
          managedByWeboria: true,
        },
        select: DOMAIN_SELECT,
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const existing = await this.prisma.domain.count({ where: { hostname } });
      throw existing ? taken() : includedUsed();
    }
    await this.enqueue(DOMAIN_JOBS.register, { siteId, domainId: domain.id });
    return domain;
  }

  // --- Domaine relié ------------------------------------------------------------------------

  async connect(siteId: string, input: string): Promise<SiteDomain> {
    const hostname = await this.validateConnect(siteId, input);
    const connected = await this.prisma.domain.count({
      where: { siteId, type: 'CUSTOM', managedByWeboria: false, status: { not: 'FAILED' } },
    });
    if (connected >= MAX_CONNECTED_DOMAINS) {
      throw new ConflictException(`${MAX_CONNECTED_DOMAINS} domaines reliés au plus par site.`);
    }
    await this.releaseStaleClaim(siteId, hostname);
    let domain: DomainRow;
    try {
      domain = await this.prisma.domain.create({
        data: {
          siteId,
          hostname,
          type: 'CUSTOM',
          status: 'PENDING_VERIFICATION',
          managedByWeboria: false,
          verificationToken: newVerificationToken(),
        },
        select: DOMAIN_SELECT,
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw taken();
      throw error;
    }
    await this.enqueue(DOMAIN_JOBS.check, { siteId, domainId: domain.id });
    return this.toDto(domain);
  }

  /** Domaine reliable : nom valide (hors adresses Weboria), pas déjà relié. */
  async validateConnect(siteId: string, input: string): Promise<string> {
    const { hostname } = this.parse(input);
    await this.assertFree(siteId, hostname);
    return hostname;
  }

  /**
   * Nom libre pour ce site. La demande d'un autre site jamais vérifiée (en échec, ou en attente
   * depuis plus de 24 h) ne bloque pas : c'est la preuve TXT qui départage. Un inconnu ne peut
   * donc retenir le domaine de quelqu'un d'autre plus de 24 h.
   */
  private async assertFree(siteId: string, hostname: string): Promise<void> {
    const existing = await this.prisma.domain.findUnique({
      where: { hostname },
      select: {
        siteId: true,
        type: true,
        status: true,
        managedByWeboria: true,
        createdAt: true,
        verifiedAt: true,
        updatedAt: true,
      },
    });
    if (!existing) return;
    if (existing.siteId === siteId) {
      throw new ConflictException({
        message: 'Ce domaine est déjà relié à votre site.',
        code: DOMAIN_ERRORS.taken,
      });
    }
    if (isStaleClaim(existing)) return;
    if (existing.type === 'CUSTOM' && existing.status === 'PENDING_VERIFICATION') {
      throw new ConflictException({
        message:
          'Ce domaine est en cours de connexion sur un autre compte. S’il est à vous, réessayez dans 24 h.',
        code: DOMAIN_ERRORS.taken,
      });
    }
    throw taken();
  }

  /** Supprime la demande abandonnée d'un autre site sur ce nom (voir `assertFree`). */
  private async releaseStaleClaim(siteId: string, hostname: string): Promise<void> {
    const { count } = await this.prisma.domain.deleteMany({
      where: { hostname, siteId: { not: siteId }, ...staleClaimWhere() },
    });
    if (count) this.logger.log(`Demande abandonnée sur ${hostname} remplacée (site ${siteId}).`);
  }

  /** Nouvelle vérification des DNS (une par minute au plus). */
  async check(siteId: string, domainId: string): Promise<SiteDomain> {
    const domain = await this.find(siteId, domainId);
    // Sous-domaine et domaine inclus : suivis par le worker (un domaine inclus n'est vérifiable
    // qu'une fois acheté, sans preuve TXT) ; le bouton sert aux domaines reliés.
    if (domain.type === 'SUBDOMAIN' || domain.managedByWeboria) return this.toDto(domain);
    await this.enqueue(DOMAIN_JOBS.check, { siteId, domainId });
    return this.toDto(domain);
  }

  /**
   * Retire un domaine relié (jamais le sous-domaine ni le domaine acheté, qui appartient à
   * l'artisan et se transfère). S'il était principal, le sous-domaine le redevient.
   */
  async remove(siteId: string, domainId: string): Promise<void> {
    const domain = await this.find(siteId, domainId);
    if (domain.type === 'SUBDOMAIN' || domain.managedByWeboria) {
      throw new ConflictException('Ce domaine ne peut pas être retiré.');
    }
    await this.prisma.$transaction(async (tx) => {
      await lockSiteDomains(tx, siteId);
      await tx.domain.deleteMany({ where: { id: domainId, siteId } });
      // Principal retiré : domaine inclus actif, sinon sous-domaine (même règle que le worker).
      await restorePrimaryDomain(tx, siteId);
      // Adresse canonique changée : purge garantie (outbox) même si Redis est indisponible.
      await requestCachePurge(tx, siteId);
    });
    await this.cache.invalidate(siteId, [domain.hostname, `www.${domain.hostname}`]);
  }

  /** Code de transfert d'un domaine acheté : l'artisan peut le déplacer chez un autre registrar. */
  async transferCode(
    siteId: string,
    domainId: string,
  ): Promise<{ hostname: string; code: string }> {
    const domain = await this.find(siteId, domainId);
    if (!domain.managedByWeboria || !['ACTIVE', 'PENDING_VERIFICATION'].includes(domain.status)) {
      throw new ConflictException('Ce domaine n’a pas de code de transfert.');
    }
    // Domaine payé par Weboria : code remis 60 jours après l'achat, ou dès la fin de
    // l'abonnement (le domaine reste alors à l'artisan).
    const availableAt = domain.registeredAt
      ? new Date(domain.registeredAt.getTime() + TRANSFER_CODE_DELAY_MS)
      : null;
    if (availableAt && availableAt > new Date() && (await this.subscriptionActive(siteId))) {
      throw new ConflictException(
        `Le code de transfert est disponible 60 jours après l’achat du domaine, à partir du ${availableAt.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' })}.`,
      );
    }
    try {
      const code = await this.ctx.registrar.transferCode(domain.hostname);
      this.logger.log(`Code de transfert remis pour ${domain.hostname} (site ${siteId}).`);
      return { hostname: domain.hostname, code };
    } catch (error) {
      this.logger.error(`Code de transfert de ${domain.hostname} : ${String(error)}`);
      throw new ServiceUnavailableException('Code de transfert indisponible. Réessayez plus tard.');
    }
  }

  // --- Inscription ------------------------------------------------------------------------------

  /** Choix de l'étape Domaine vérifié (enregistrement de la réponse, paiement). */
  async validateChoice(siteId: string, choice: DomainChoice): Promise<void> {
    if (choice.kind === 'purchase') {
      await this.validatePurchase(siteId, choice.hostname, { allowUnknown: true });
    } else {
      await this.validateConnect(siteId, choice.hostname);
    }
  }

  /**
   * Après la mise en ligne : domaine inclus en attente de commande (le worker attend le
   * paiement), ou domaine relié à vérifier. Ne fait jamais échouer la mise en ligne : un nom
   * pris entre-temps laisse le droit libre, à utiliser depuis l'écran Nom de domaine.
   */
  async applyChoice(siteId: string, choice: DomainChoice): Promise<void> {
    try {
      if (choice.kind === 'purchase') {
        const hostname = this.parse(choice.hostname).hostname;
        if (!(await this.includedDomainUsed(siteId))) {
          await this.createRegistration(siteId, hostname);
        }
      } else {
        await this.connect(siteId, choice.hostname);
      }
    } catch (error) {
      this.logger.warn(
        `Domaine choisi à l'inscription (${choice.hostname}) non repris pour le site ${siteId} : ${String(error)}`,
      );
    }
  }

  // --- Caddy (on-demand TLS) ---------------------------------------------------------------

  /**
   * Certificat à délivrer pour ce nom : domaine d'un client actif (ou `www.` de celui-ci),
   * site en ligne ou en pause. Jamais les sous-domaines Weboria (certificat générique), jamais
   * la base pour un nom mal formé, et `false` si Redis ou la base ne répondent pas.
   */
  async allowsCertificate(rawDomain: string): Promise<boolean> {
    const hostname = normalizeHostname(rawDomain)?.replace(/^www\./, '');
    if (!hostname) return false;
    const parsed = parseCustomHostname(hostname, this.hostRules);
    if ('issue' in parsed) return false;
    try {
      return await this.sites.isServedHost(parsed.hostname);
    } catch (error) {
      this.logger.error(`Contrôle du certificat de ${parsed.hostname} : ${String(error)}`);
      return false;
    }
  }

  // --- Outils -----------------------------------------------------------------------------------

  private async find(siteId: string, domainId: string): Promise<DomainRow> {
    const domain = await this.prisma.domain.findFirst({
      where: { id: domainId, siteId },
      select: DOMAIN_SELECT,
    });
    if (!domain) throw new NotFoundException();
    return domain;
  }

  /** Règles des domaines de clients : adresses Weboria exclues, `.test` en bac à sable. */
  private get hostRules() {
    return {
      baseDomain: this.ctx.baseDomain,
      cnameTarget: this.ctx.ingress.cnameTarget,
      sandbox: this.ctx.registrar.sandbox,
    };
  }

  private parse(input: string): ParsedHostname {
    const parsed = parseCustomHostname(input, this.hostRules);
    if ('issue' in parsed) {
      throw new BadRequestException({ message: parsed.issue, code: DOMAIN_ERRORS.invalid });
    }
    return parsed;
  }

  /** Mise en file sans bloquer l'appelant : le balayage du worker rattrape un job perdu. */
  private async enqueue(name: string, job: DomainJob): Promise<void> {
    const jobId =
      name === DOMAIN_JOBS.register
        ? domainJobId.register(job.domainId)
        : domainJobId.check(job.domainId);
    try {
      await this.queue.add(name, job, { jobId });
    } catch (error) {
      this.logger.error(`Job ${name} du domaine ${job.domainId} non planifié : ${String(error)}`);
    }
  }

  private toDto(domain: DomainRow): SiteDomain {
    const pending =
      domain.type === 'CUSTOM' &&
      !domain.managedByWeboria &&
      domain.verificationToken !== null &&
      domain.status !== 'ACTIVE';
    const parsed = pending ? parseCustomHostname(domain.hostname, this.hostRules) : null;
    return {
      id: domain.id,
      hostname: domain.hostname,
      type: domain.type,
      status: domain.status,
      isPrimary: domain.isPrimary,
      managedByWeboria: domain.managedByWeboria,
      expiresAt: domain.expiresAt?.toISOString() ?? null,
      lastCheckedAt: domain.lastCheckedAt?.toISOString() ?? null,
      issue: domain.lastIssue,
      dns:
        pending && domain.verificationToken
          ? dnsInstructions(
              domain.hostname,
              parsed && !('issue' in parsed) ? parsed.apex : true,
              domain.verificationToken,
              this.ctx.ingress,
            )
          : null,
      createdAt: domain.createdAt.toISOString(),
    };
  }
}

/**
 * Domaine relié repris par un autre site : demande jamais vérifiée (en échec, ou en attente
 * depuis plus de 24 h), ou domaine vérifié puis en échec depuis 30 jours (une panne DNS de
 * quelques jours ne le libère pas).
 */
function staleClaimWhere(): Prisma.DomainWhereInput {
  return {
    type: 'CUSTOM',
    managedByWeboria: false,
    OR: [
      { status: 'FAILED', verifiedAt: null },
      { status: 'FAILED', updatedAt: { lt: new Date(Date.now() - FAILED_RELEASE_MS) } },
      { status: 'PENDING_VERIFICATION', createdAt: { lt: new Date(Date.now() - STALE_CLAIM_MS) } },
    ],
  };
}

function isStaleClaim(domain: {
  type: string;
  status: string;
  managedByWeboria: boolean;
  createdAt: Date;
  verifiedAt: Date | null;
  updatedAt: Date;
}): boolean {
  return (
    domain.type === 'CUSTOM' &&
    !domain.managedByWeboria &&
    ((domain.status === 'FAILED' &&
      (!domain.verifiedAt || Date.now() - domain.updatedAt.getTime() > FAILED_RELEASE_MS)) ||
      (domain.status === 'PENDING_VERIFICATION' &&
        Date.now() - domain.createdAt.getTime() > STALE_CLAIM_MS))
  );
}

function taken(): ConflictException {
  return new ConflictException({
    message: 'Ce domaine est déjà utilisé par un autre site.',
    code: DOMAIN_ERRORS.taken,
  });
}

function includedUsed(): ConflictException {
  return new ConflictException({
    message: 'Le domaine inclus dans votre formule est déjà choisi.',
    code: DOMAIN_ERRORS.includedUsed,
  });
}
