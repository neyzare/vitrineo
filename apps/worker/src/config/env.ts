import { z } from 'zod';

/** Variables d'environnement du worker, validées au démarrage (fail fast). */
export const workerEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.url(),
  REDIS_URL: z.url(),
  /** Origine du dashboard : liens des e-mails (réinitialisation du mot de passe…). */
  APP_URL: z.url().transform((url) => new URL(url).origin),
  /** Serveur SMTP (Mailpit en local, voir docker-compose.yml). */
  SMTP_HOST: z.string().min(1),
  SMTP_PORT: z.coerce.number().int().positive(),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  MAIL_FROM: z.string().min(3),
  /** SMS transactionnels (Brevo). Vide : SMS simulés dans les journaux (local). */
  BREVO_API_KEY: z
    .string()
    .optional()
    .transform((value) => value || undefined),
  /** Expéditeur affiché des SMS (11 caractères alphanumériques au plus). */
  BREVO_SMS_SENDER: z
    .string()
    .regex(/^[A-Za-z0-9]{1,11}$/)
    .default('Vitrio'),
});

export type WorkerEnv = z.infer<typeof workerEnvSchema>;

export function validateWorkerEnv(config: Record<string, unknown>): WorkerEnv {
  const result = workerEnvSchema.safeParse(config);
  if (!result.success) {
    throw new Error(`Configuration invalide :\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
