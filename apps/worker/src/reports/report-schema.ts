import { SECTION_LABELS } from '@vitrio/site-schema';
import { ADVICE_SCREENS, type AdviceAction } from '@vitrio/shared-types';
import { z } from 'zod';
import { duplicatesPending } from './report-rules';

/** Sections qu'un conseil peut proposer d'ajouter (jamais l'en-tête ni les mentions légales). */
export const ADDABLE_SECTIONS = ['services', 'emergency', 'gallery', 'reviews', 'area'] as const;

const text = (min: number, max: number) => z.string().trim().min(min).max(max);

/** Action d'un conseil rédigé par l'IA (les pages du site ne sont pas proposées). */
const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ADD_SECTION'), section: z.enum(ADDABLE_SECTIONS) }),
  z.object({ type: z.literal('REPLY_REVIEWS') }),
  z.object({ type: z.literal('ENABLE_SMS_REMINDER') }),
  z.object({ type: z.literal('OPEN_SCREEN'), screen: z.enum(ADVICE_SCREENS) }),
]);

export const adviceDraftSchema = z.object({
  /** Identifiant stable en kebab-case : un conseil déjà proposé n'est pas répété. */
  key: z
    .string()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .max(60),
  title: text(5, 80),
  body: text(20, 320),
  expectedEffect: text(5, 90),
  impact: z.enum(['LOW', 'MEDIUM', 'HIGH']),
  action: actionSchema.nullable(),
});
export type AdviceDraft = z.infer<typeof adviceDraftSchema>;

/** Sortie structurée du rapport mensuel. */
export const reportOutputSchema = z.object({
  headline: text(5, 90),
  summary: text(20, 400),
  highlights: z.array(text(5, 180)).min(1).max(3),
  advices: z.array(adviceDraftSchema).length(3),
});
export type ReportOutput = z.infer<typeof reportOutputSchema>;

/** Brouillon de réponse à un avis. */
export const reviewReplySchema = z.object({ reply: text(20, 700) });

/** Coordonnées qu'un texte rédigé ne doit jamais contenir (aucune ne lui a été donnée). */
const CONTACT_PATTERNS = [
  /[\w.+-]+@[\w-]+\.[\w.-]+/,
  /(?:\+33|0)\s*[1-9](?:[\s.-]*\d{2}){4}/,
  /https?:\/\/|www\./i,
];

export function containsContact(value: string): boolean {
  return CONTACT_PATTERNS.some((pattern) => pattern.test(value));
}

/**
 * Validation stricte d'un rapport rédigé : schéma, aucune coordonnée, conseils cohérents avec
 * le site (section absente, avis à traiter) et jamais déjà proposés. Renvoie les erreurs à
 * transmettre au modèle pour qu'il corrige.
 */
export function checkReport(
  raw: string,
  context: {
    sections: string[];
    unansweredReviews: number;
    existingKeys: ReadonlySet<string>;
    pendingActions: readonly AdviceAction[];
  },
): { ok: true; report: ReportOutput } | { ok: false; errors: string } {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, errors: 'La réponse n’est pas un JSON valide.' };
  }
  const parsed = reportOutputSchema.safeParse(json);
  if (!parsed.success) return { ok: false, errors: z.prettifyError(parsed.error) };
  const report = parsed.data;
  const errors: string[] = [];
  const texts = [
    report.headline,
    report.summary,
    ...report.highlights,
    ...report.advices.flatMap((advice) => [advice.title, advice.body, advice.expectedEffect]),
  ];
  if (texts.some(containsContact)) {
    errors.push('Aucune adresse e-mail, aucun numéro de téléphone ni lien dans les textes.');
  }
  const keys = new Set<string>();
  for (const advice of report.advices) {
    if (context.existingKeys.has(advice.key) || keys.has(advice.key)) {
      errors.push(`Le conseil « ${advice.key} » a déjà été proposé : proposez-en un autre.`);
    }
    keys.add(advice.key);
    const action = advice.action;
    if (action?.type === 'ADD_SECTION' && context.sections.includes(action.section)) {
      errors.push(
        `La section « ${SECTION_LABELS[action.section]} » existe déjà : ne proposez pas de l’ajouter.`,
      );
    }
    if (duplicatesPending(action, context.pendingActions)) {
      errors.push(
        `Un conseil en attente demande déjà la même action (${action?.type}) : proposez autre chose.`,
      );
    }
    if (action?.type === 'REPLY_REVIEWS' && context.unansweredReviews === 0) {
      errors.push('Tous les avis ont une réponse : ne proposez pas d’y répondre.');
    }
  }
  return errors.length ? { ok: false, errors: errors.join('\n') } : { ok: true, report };
}
