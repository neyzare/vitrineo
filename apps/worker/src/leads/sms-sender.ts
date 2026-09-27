import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { WorkerEnv } from '../config/env';

/** Envoi d'un SMS transactionnel. */
export abstract class SmsSender {
  abstract send(to: string, text: string): Promise<void>;
}

/** Numéro au format international sans « + » (`33612345678`), ou `null` s'il est inexploitable. */
export function toInternationalNumber(phone: string): string | null {
  const digits = phone.replace(/\(0\)/g, '').replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return /^\+\d{8,15}$/.test(digits) ? digits.slice(1) : null;
  if (digits.startsWith('00')) return /^00\d{8,15}$/.test(digits) ? digits.slice(2) : null;
  if (/^0[1-9]\d{8}$/.test(digits)) return `33${digits.slice(1)}`;
  return null;
}

/** SMS Brevo (API transactionnelle). */
@Injectable()
export class BrevoSmsSender extends SmsSender {
  private readonly apiKey: string;
  private readonly sender: string;

  constructor(config: ConfigService<WorkerEnv, true>) {
    super();
    this.apiKey = config.get('BREVO_API_KEY', { infer: true }) ?? '';
    this.sender = config.get('BREVO_SMS_SENDER', { infer: true });
  }

  async send(to: string, text: string): Promise<void> {
    const recipient = toInternationalNumber(to);
    if (!recipient) throw new Error('Numéro de téléphone inexploitable pour un SMS.');
    const response = await fetch('https://api.brevo.com/v3/transactionalSMS/sms', {
      method: 'POST',
      headers: {
        'api-key': this.apiKey,
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify({
        sender: this.sender,
        recipient,
        content: text,
        type: 'transactional',
      }),
      signal: AbortSignal.timeout(10_000),
    });
    // Erreur : le job est rejoué (backoff), le marqueur « envoyé » n'est pas posé.
    if (!response.ok) throw new Error(`Brevo a refusé le SMS (${response.status}).`);
  }
}

/** SMS simulé (local, tests) : journalisé, rien n'est envoyé. */
@Injectable()
export class LoggingSmsSender extends SmsSender {
  private readonly logger = new Logger('SMS');

  async send(to: string, text: string): Promise<void> {
    this.logger.log(`SMS simulé vers ${to} : ${text}`);
  }
}
