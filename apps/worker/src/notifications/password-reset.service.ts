import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@weboria/server-prisma';
import { generateOpaqueToken, normalizeEmail, sha256 } from '@weboria/server-queues';
import type { WorkerEnv } from '../config/env';
import { MailerService, type OutgoingMail } from './mailer.service';

/** Durée de validité d'un lien de réinitialisation. */
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

/**
 * Traite une demande de réinitialisation : si un compte existe, crée un jeton à usage unique
 * (seul son hash est stocké, les anciens jetons non utilisés sont supprimés) et envoie le lien.
 * Sans compte, ne fait rien : l'API a déjà répondu la même chose dans les deux cas.
 */
@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);
  private readonly appUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: MailerService,
    config: ConfigService<WorkerEnv, true>,
  ) {
    this.appUrl = config.get('APP_URL', { infer: true });
  }

  async handle(rawEmail: string): Promise<void> {
    const email = normalizeEmail(rawEmail);
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, firstName: true },
    });
    if (!user) return;

    const token = generateOpaqueToken();
    await this.prisma.$transaction([
      this.prisma.verificationToken.deleteMany({
        where: { userId: user.id, purpose: 'PASSWORD_RESET', usedAt: null },
      }),
      this.prisma.verificationToken.create({
        data: {
          userId: user.id,
          purpose: 'PASSWORD_RESET',
          tokenHash: sha256(token),
          expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
        },
      }),
    ]);

    const link = `${this.appUrl}/reinitialiser-mot-de-passe?token=${encodeURIComponent(token)}`;
    await this.mailer.send(passwordResetMail(email, user.firstName, link));
    this.logger.log(`E-mail de réinitialisation envoyé (utilisateur ${user.id})`);
  }
}

/** E-mail en français, texte et HTML. Le prénom est échappé (saisi par l'utilisateur). */
export function passwordResetMail(to: string, firstName: string, link: string): OutgoingMail {
  const greeting = firstName ? `Bonjour ${firstName},` : 'Bonjour,';
  const text = [
    greeting,
    '',
    'Vous avez demandé à réinitialiser le mot de passe de votre espace Weboria.',
    'Choisissez un nouveau mot de passe en ouvrant ce lien (valable 1 heure) :',
    link,
    '',
    "Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail : votre mot de passe reste inchangé.",
    '',
    "L'équipe Weboria",
  ].join('\n');

  const html = `<!doctype html>
<html lang="fr">
  <body style="margin:0;padding:24px;background:#f5f6f2;font-family:Figtree,Arial,sans-serif;color:#0f172a">
    <table role="presentation" width="100%" style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e4e6e1;border-radius:14px">
      <tr><td style="padding:28px">
        <p style="margin:0 0 16px;font-size:15px">${escapeHtml(greeting)}</p>
        <p style="margin:0 0 20px;font-size:15px;line-height:1.5">Vous avez demandé à réinitialiser le mot de passe de votre espace Weboria. Ce lien est valable 1&nbsp;heure.</p>
        <p style="margin:0 0 24px"><a href="${escapeHtml(link)}" style="display:inline-block;background:#0e7c66;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 20px;border-radius:10px">Choisir un nouveau mot de passe</a></p>
        <p style="margin:0;font-size:13px;line-height:1.5;color:#66707c">Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail : votre mot de passe reste inchangé.</p>
      </td></tr>
    </table>
  </body>
</html>`;

  return { to, subject: 'Réinitialisez votre mot de passe Weboria', text, html };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
