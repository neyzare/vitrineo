import { slugify } from '@weboria/site-schema';
import { type AdviceAction, ofMonth, sitePageLabel } from '@weboria/shared-types';
import type { ReportData } from './report-data';
import { formatDelay } from './report-format';

/** Recherche reprise dans un titre (80 caractères au plus pour le titre). */
export function shortQuery(query: string): string {
  return query.length > 45 ? `${query.slice(0, 44).trimEnd()}…` : query;
}
import type { AdviceDraft, ReportOutput } from './report-schema';

/** Recherches qui montrent un besoin d'urgence. */
const URGENT_WORDS = /urgen|dépann|depann|dimanche|nuit|24h|24 h|week-end|weekend|férié/i;
/** Mots trop courants pour dire qu'une recherche est couverte par le site. */
const STOP_WORDS = new Set(['avec', 'pour', 'dans', 'pres', 'près', 'chez', 'moins', 'cher']);

export interface RuleContext {
  data: ReportData;
  /** Mois couvert, `2026-09`. */
  monthKey: string;
  existingKeys: ReadonlySet<string>;
  /** Avis le plus récent sans réponse (clé du conseil « Répondez à vos avis »). */
  latestUnansweredReviewId: string | null;
  /** Textes du site (titres, services, zone) : une recherche y est-elle traitée ? */
  siteText: string;
  /** Actions des conseils encore à faire : pas de second conseil pour la même chose. */
  pendingActions: readonly AdviceAction[];
}

/** Même chose à faire qu'un conseil en attente (les écrans génériques peuvent revenir). */
export function duplicatesPending(
  action: AdviceAction | null,
  pending: readonly AdviceAction[],
): boolean {
  if (!action || action.type === 'OPEN_SCREEN' || action.type === 'OPEN_PAGE') return false;
  return pending.some(
    (other) =>
      other.type === action.type &&
      (action.type !== 'ADD_SECTION' ||
        (other.type === 'ADD_SECTION' && other.section === action.section)),
  );
}

const numberFormat = new Intl.NumberFormat('fr-FR');

function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${numberFormat.format(count)} ${count > 1 ? pluralForm : singular}`;
}

/** Recherche dont aucun mot significatif n'apparaît dans les textes du site. */
export function uncoveredQuery(query: string, siteText: string): boolean {
  const text = slugify(siteText).replace(/-/g, ' ');
  const words = slugify(query)
    .split('-')
    .filter((word) => word.length >= 4 && !STOP_WORDS.has(word));
  return words.length > 0 && words.some((word) => !text.includes(word));
}

/**
 * Conseils tirés des chiffres, par ordre d'intérêt. Servent au rapport par règles (IA
 * indisponible) ; chaque conseil a une clé stable pour ne jamais être proposé deux fois.
 */
export function ruleAdvices(context: RuleContext): AdviceDraft[] {
  const { data, monthKey } = context;
  const advices: AdviceDraft[] = [];
  const urgentSearches = data.topQueries.filter((row) => URGENT_WORDS.test(row.query));
  const urgentVisitors = urgentSearches.reduce((sum, row) => sum + row.clicks, 0);

  if (!data.sections.includes('emergency') && (urgentSearches.length || data.leads.urgent)) {
    advices.push({
      key: 'add-emergency-section',
      title: 'Ajoutez une section « Urgences 7j/7 »',
      body: urgentSearches.length
        ? `${plural(urgentVisitors, 'visiteur')} sont arrivés en cherchant « ${urgentSearches[0]?.query} ». Votre site ne met pas en avant vos interventions d’urgence.`
        : `${plural(data.leads.urgent, 'demande urgente', 'demandes urgentes')} ce mois-ci : dites clairement que vous intervenez en urgence.`,
      expectedEffect: 'Plus d’appels depuis mobile',
      impact: 'HIGH',
      action: { type: 'ADD_SECTION', section: 'emergency' },
    });
  }

  if (data.reviews.unanswered && context.latestUnansweredReviewId) {
    advices.push({
      key: `reply-reviews-${context.latestUnansweredReviewId}`,
      title:
        data.reviews.unanswered > 1
          ? `Répondez à vos ${data.reviews.unanswered} derniers avis Google`
          : 'Répondez à votre dernier avis Google',
      body: `${plural(data.reviews.unanswered, 'avis n’a', 'avis n’ont')} pas de réponse. Répondre montre que vous êtes réactif, et Google en tient compte dans le classement local.`,
      expectedEffect: 'Meilleure image sur Google Maps',
      impact: 'MEDIUM',
      action: { type: 'REPLY_REVIEWS' },
    });
  }

  const overall = data.metrics.averageResponseMinutes;
  const slowest = Object.entries(data.responseByWeekday)
    .filter((entry): entry is [string, number] => entry[1] !== null)
    .sort(([, a], [, b]) => b - a)[0];
  if (overall && slowest && slowest[1] >= 180 && slowest[1] >= overall * 2) {
    advices.push({
      key: `faster-callback-${slowest[0]}-${monthKey}`,
      title: `Rappelez plus vite le ${slowest[0]}`,
      body: `Vos demandes du ${slowest[0]} attendent en moyenne ${formatDelay(slowest[1])} avant rappel, contre ${formatDelay(overall)} en moyenne. Un rappel rapide évite de perdre le client.`,
      expectedEffect: 'Moins de prospects perdus',
      impact: 'MEDIUM',
      action: { type: 'ENABLE_SMS_REMINDER' },
    });
  }

  if (!data.sections.includes('gallery')) {
    advices.push({
      key: 'add-gallery-section',
      title: 'Montrez vos réalisations',
      body: 'Des photos de chantiers récents rassurent les visiteurs et donnent des demandes plus précises.',
      expectedEffect: 'Des demandes plus qualifiées',
      impact: 'MEDIUM',
      action: { type: 'ADD_SECTION', section: 'gallery' },
    });
  }

  const newSearch = data.newQueries.find(
    (row) => slugify(row.query) && uncoveredQuery(row.query, context.siteText),
  );
  if (newSearch) {
    advices.push({
      key: `search-${slugify(newSearch.query).slice(0, 50)}`,
      title: `Parlez de « ${shortQuery(newSearch.query)} » sur votre site`,
      body: `Votre site est apparu ${plural(newSearch.impressions, 'fois', 'fois')} sur Google pour « ${newSearch.query} », sans page qui en parle. Une section dédiée vous ferait gagner des clics.`,
      expectedEffect: 'Plus de visites depuis Google',
      impact: 'MEDIUM',
      action: { type: 'OPEN_SCREEN', screen: 'mon-site' },
    });
  }

  if (!data.sections.includes('area')) {
    advices.push({
      key: 'add-area-section',
      title: 'Listez les communes où vous intervenez',
      body: 'Les recherches locales (« plombier + ville ») trouvent plus facilement un site qui cite ses communes.',
      expectedEffect: 'Plus de visites locales',
      impact: 'LOW',
      action: { type: 'ADD_SECTION', section: 'area' },
    });
  }

  const position = data.metrics.averagePosition;
  if (position !== null && position > 10) {
    advices.push({
      key: `improve-position-${monthKey}`,
      title: 'Gagnez des places sur Google',
      body: `Votre position moyenne est de ${String(position).replace('.', ',')} : au-delà de la première page, peu de clics. Vos recherches principales vous disent quoi améliorer.`,
      expectedEffect: 'Plus de visites depuis Google',
      impact: 'LOW',
      action: { type: 'OPEN_SCREEN', screen: 'visibilite' },
    });
  }

  const waiting = data.leads.byStatus['NEW'] ?? 0;
  advices.push(
    {
      key: `follow-up-leads-${monthKey}`,
      title:
        waiting > 1
          ? `Recontactez vos ${waiting} demandes en attente`
          : waiting
            ? 'Recontactez votre demande en attente'
            : 'Suivez vos demandes',
      body: waiting
        ? 'Une demande rappelée dans l’heure se transforme bien plus souvent en chantier.'
        : 'Mettre à jour le statut de vos demandes affine les conseils du mois prochain.',
      expectedEffect: 'Plus de devis signés',
      impact: 'LOW',
      action: { type: 'OPEN_SCREEN', screen: 'prospects' },
    },
    {
      key: `update-site-${monthKey}`,
      title: 'Gardez votre site à jour',
      body: 'Des horaires, services et photos à jour montrent aux visiteurs et à Google que votre activité est vivante.',
      expectedEffect: 'Plus de confiance',
      impact: 'LOW',
      action: { type: 'OPEN_SCREEN', screen: 'mon-site' },
    },
    {
      key: `check-visibility-${monthKey}`,
      title: 'Regardez d’où viennent vos visiteurs',
      body: 'Vos sources de visites et vos recherches Google montrent ce qui marche le mieux.',
      expectedEffect: 'Des choix mieux ciblés',
      impact: 'LOW',
      action: { type: 'OPEN_SCREEN', screen: 'visibilite' },
    },
  );

  return advices.filter(
    (advice) =>
      !context.existingKeys.has(advice.key) &&
      !duplicatesPending(advice.action, context.pendingActions),
  );
}

/** Rapport sans IA (clé absente, réponses invalides) : chiffres et conseils par règles. */
export function ruleReport(context: RuleContext): ReportOutput {
  const { data } = context;
  const { metrics } = data;
  const previous = data.previousMonthLabel.split(' ')[0];
  const headline =
    metrics.leadsPrevious !== null && metrics.leads > metrics.leadsPrevious
      ? `Plus de demandes qu’en ${previous}`
      : metrics.leadsPrevious !== null && metrics.leads < metrics.leadsPrevious
        ? `Un mois plus calme qu’en ${previous}`
        : `Votre bilan ${ofMonth(data.monthLabel)}`;
  const position =
    metrics.averagePosition !== null
      ? ` Position moyenne sur Google : ${String(metrics.averagePosition).replace('.', ',')}.`
      : '';
  const summary = `${plural(metrics.leads, 'demande')}, ${plural(metrics.callClicks, 'appel')} depuis le site et ${plural(metrics.visits, 'visite')} en ${data.monthLabel}.${position}`;

  const highlights: string[] = [];
  const [topSource] = Object.entries(data.sources);
  if (topSource)
    highlights.push(
      `Première source de visites : ${topSource[0]} (${plural(topSource[1], 'visite')}).`,
    );
  const [topPage] = data.topPages;
  if (topPage) {
    highlights.push(
      `La page ${sitePageLabel(topPage.path)} est la plus consultée (${plural(topPage.views, 'vue')}).`,
    );
  }
  if (metrics.averageResponseMinutes !== null) {
    highlights.push(
      `Vous rappelez vos clients en ${formatDelay(metrics.averageResponseMinutes)} en moyenne.`,
    );
  }
  if (!highlights.length) highlights.push('Votre site est en ligne et suivi chaque jour.');

  return {
    headline,
    summary,
    highlights: highlights.slice(0, 3),
    advices: ruleAdvices(context).slice(0, 3),
  };
}
