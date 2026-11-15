import { type AiCopy, type AiCopyInput, tradeDefinition } from '@vitrio/site-schema';

/**
 * Contrôles d'une copie rédigée par l'IA (étape 26), formulés pour être renvoyés au modèle.
 * Deux niveaux : `inventedClaims` (bloquant : un fait que le professionnel n'a pas déclaré ne
 * doit jamais être publié) et `styleIssues` (qualité : on relance, mais la copie reste
 * publiable si le dernier appel n'a pas mieux fait).
 *
 * ponytail: listes de mots et expressions régulières, pas d'analyse linguistique. Un fait
 * inventé écrit autrement passera ; à compléter au fil des cas réels (`AiGeneration.output`).
 */

/** Minuscules, sans accents, apostrophes droites : les comparaisons ne dépendent pas de la typographie. */
export function normalize(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’`]/g, "'").toLowerCase();
}

/** Tous les textes rédigés, sauf les titres des services (repris de la saisie). */
export function copyTexts(copy: AiCopy): string[] {
  return [
    copy.seo.title,
    copy.seo.description,
    copy.hero.badge,
    copy.hero.title,
    copy.hero.subtitle,
    ...(copy.hero.highlights ?? []),
    ...Object.values(copy.titles ?? {}),
    ...copy.services.map((service) => service.description),
    ...[copy.emergency, copy.area, copy.contact, copy.about].flatMap((block) =>
      block ? [block.title, block.text] : [],
    ),
    ...(copy.benefits ? [copy.benefits.title] : []),
    ...(copy.benefits?.items ?? []).flatMap((item) => [item.title, item.text]),
    ...(copy.process ? [copy.process.title] : []),
    ...(copy.process?.steps ?? []).flatMap((step) => [step.title, step.text]),
    ...(copy.faq ? [copy.faq.title] : []),
    ...(copy.faq?.items ?? []).flatMap((item) => [item.question, item.answer]),
  ];
}

/** Tout ce que le professionnel a saisi, normalisé : ce que l'IA a le droit de citer. */
function providedText(input: AiCopyInput): string {
  const { activity, trade } = input;
  return normalize(
    [
      activity.businessName,
      activity.zone,
      ...activity.services,
      activity.highlight ?? '',
      ...(activity.credentials ?? []),
      trade.customTrade ?? '',
      activity.foundedYear ? String(activity.foundedYear) : '',
    ].join(' \n '),
  );
}

/** Labels, certifications et titres : jamais cités s'ils ne sont pas dans la saisie. */
const CREDENTIAL_PATTERN =
  /\b(rge|qualibat|qualigaz|qualipac|qualifelec|qualit'?enr|decennale|maitre artisan|artisan d'art|meilleur ouvrier|label rouge|iso ?\d+|certifi\w+|agre(?:e|ee|es|ees|ment|ments)|labellis\w+|diplom\w+|assermente\w*)\b/g;

/** Ancienneté écrite en lettres (« dix ans d'expérience », « depuis vingt ans »). */
const EXPERIENCE_PATTERN =
  /\b\w+ (?:ans|annees) d'experience\b|\bdepuis (?:plus de |pres de )?\w+ ans\b/;

/** Faits non déclarés (bloquant) : label, certification, chiffre ou ancienneté absents de la saisie. */
export function inventedClaims(copy: AiCopy, input: AiCopyInput, now = new Date()): string[] {
  const provided = providedText(input);
  const written = normalize(copyTexts(copy).join(' \n '));
  const issues: string[] = [];

  const credentials = [...new Set(written.match(CREDENTIAL_PATTERN) ?? [])].filter(
    // Radical de 7 lettres : « certifié » est permis si la saisie dit « certification ».
    (term) => !provided.includes(term.slice(0, 7)),
  );
  if (credentials.length) {
    issues.push(
      `Label, certification ou titre non déclaré par le professionnel (${credentials.join(', ')}) : à retirer.`,
    );
  }

  const allowed = new Set(provided.match(/\d+/g) ?? []);
  const founded = input.activity.foundedYear;
  if (founded) allowed.add(String(now.getFullYear() - founded));
  // « 7j/7 », « 24h/24 » : seulement si le professionnel propose des urgences.
  if (input.activity.emergency) ['7', '24'].forEach((value) => allowed.add(value));
  const numbers = [...new Set(written.match(/\d+/g) ?? [])].filter((value) => !allowed.has(value));
  if (numbers.length) {
    issues.push(
      `Chiffres absents des données fournies (${numbers.join(', ')}) : aucun prix, délai, durée ni quantité inventé. Écris les petits nombres en toutes lettres (« trois étapes »).`,
    );
  }

  if (!founded && !/\bans\b|\bannees?\b/.test(provided) && EXPERIENCE_PATTERN.test(written)) {
    issues.push('Ancienneté ou années d’expérience non déclarées : à retirer.');
  }
  return issues;
}

/** Formules creuses : elles ne disent rien de l'entreprise. */
const FILLERS = [
  "n'hesitez pas",
  'a votre ecoute',
  'votre satisfaction',
  'sans plus attendre',
  'faire appel a nos services',
  'a votre service',
  'savoir-faire unique',
  'equipe de professionnels',
  'dans les meilleurs delais',
  'nous mettons tout en oeuvre',
  'bienvenue sur',
  'soucieux de',
];

const SUPERLATIVE_PATTERN =
  /\b(meilleure?s?|n° ?1|numero (?:1|un)|leader|inegale\w*|incomparables?|imbattables?)\b/g;

/** Défauts de rédaction (non bloquants) : formules creuses, répétitions, SEO, ponctuation. */
export function styleIssues(copy: AiCopy, input: AiCopyInput): string[] {
  const texts = copyTexts(copy);
  const raw = texts.join(' \n ');
  const written = normalize(raw);
  const issues: string[] = [];

  const fillers = FILLERS.filter((filler) => written.includes(filler));
  if (fillers.length) {
    issues.push(
      `Formules creuses à remplacer par un fait concret (${fillers.map((filler) => `« ${filler} »`).join(', ')}).`,
    );
  }
  const superlatives = [...new Set(written.match(SUPERLATIVE_PATTERN) ?? [])];
  if (superlatives.length) {
    issues.push(`Superlatifs invérifiables à retirer (${superlatives.join(', ')}).`);
  }
  if (/[—–]/.test(raw)) issues.push('Aucun tiret long : utilise une virgule ou deux-points.');
  if (/\p{Extended_Pictographic}/u.test(raw)) issues.push('Aucun emoji.');
  if (/!\s*!/.test(raw) || (raw.match(/!/g) ?? []).length > 2) {
    issues.push('Trop de points d’exclamation : deux au plus sur tout le site, jamais en série.');
  }

  const openings = copy.services.map((service) =>
    normalize(service.description).split(/\s+/).slice(0, 2).join(' '),
  );
  if (new Set(openings).size < openings.length) {
    issues.push(
      'services : plusieurs descriptions commencent par les mêmes mots, varie les tournures.',
    );
  }
  const sentences = texts
    .flatMap((text) => text.split(/[.!?]\s+/))
    .map((sentence) =>
      normalize(sentence)
        .replace(/[.!?]+$/, '')
        .trim(),
    )
    .filter((sentence) => sentence.length >= 30);
  if (new Set(sentences).size < sentences.length) {
    issues.push(
      'Une même phrase est répétée dans plusieurs sections : chaque section apporte du nouveau.',
    );
  }

  const { trade, activity } = input;
  const noun =
    trade.trade === 'autre' ? (trade.customTrade ?? '') : tradeDefinition(trade.trade).noun;
  const keywords = normalize(`${noun} ${activity.zone}`)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 4);
  const seoTitle = normalize(copy.seo.title);
  if (keywords.length && !keywords.some((word) => seoTitle.includes(word))) {
    issues.push('seo.title : doit contenir le métier ou la ville.');
  }
  if (copy.seo.description.length < 110) {
    issues.push(
      'seo.description : trop courte, vise 130 à 160 caractères qui donnent envie de cliquer.',
    );
  }

  const questions = (copy.faq?.items ?? []).map((item) => item.question.trim());
  if (questions.some((question) => !question.endsWith('?'))) {
    issues.push('faq : chaque question se termine par un point d’interrogation.');
  }
  if (new Set(questions.map(normalize)).size < questions.length) {
    issues.push('faq : questions en double.');
  }
  return issues;
}
