import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@weboria/server-prisma';
import { type EmailVerificationJob, generateOpaqueToken, sha256 } from '@weboria/server-queues';
import type { WorkerEnv } from '../config/env';
import { button, paragraph } from '../billing/billing-emails';
import { layout } from '../leads/lead-emails';
import { MailerService, type OutgoingMail } from './mailer.service';

/** Durée de validité d'un lien de confirmation. */
const VERIFY_TOKEN_TTL_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * Confirmation de l'adresse e-mail d'un compte : jeton à usage unique (seul son hash est
 * stocké, les anciens jetons non utilisés sont supprimés), lien vers le dashboard. Rien si
 * l'adresse est déjà confirmée.
 */
@Injectable()
export class EmailVerificationService {
  private readonly logger = new Logger(EmailVerificationService.name);
  private readonly appUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: MailerService,
    config: ConfigService<WorkerEnv, true>,
  ) {
    this.appUrl = config.get('APP_URL', { infer: true });
  }

  async handle({ userId }: EmailVerificationJob): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, firstName: true, emailVerifiedAt: true },
    });
    if (!user || user.emailVerifiedAt) return;

    const token = generateOpaqueToken();
    await this.prisma.$transaction([
      this.prisma.verificationToken.deleteMany({
        where: { userId, purpose: 'EMAIL_VERIFY', usedAt: null },
      }),
      this.prisma.verificationToken.create({
        data: {
          userId,
          purpose: 'EMAIL_VERIFY',
          tokenHash: sha256(token),
          expiresAt: new Date(Date.now() + VERIFY_TOKEN_TTL_MS),
        },
      }),
    ]);
    const link = `${this.appUrl}/verifier-email?jeton=${encodeURIComponent(token)}`;
    await this.mailer.send(emailVerificationMail(user.email, user.firstName, link, this.appUrl));
    this.logger.log(`E-mail de confirmation envoyé (utilisateur ${userId})`);
  }

  /** Quelqu'un s'est inscrit avec l'adresse d'un compte existant : son titulaire est prévenu. */
  async accountExists({ userId }: EmailVerificationJob): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, firstName: true },
    });
    if (!user) return;
    await this.mailer.send(accountExistsMail(user.email, user.firstName, this.appUrl));
    this.logger.log(`E-mail « compte existant » envoyé (utilisateur ${userId})`);
  }
}

export function accountExistsMail(to: string, firstName: string, appUrl: string): OutgoingMail {
  const greeting = firstName ? `Bonjour ${firstName},` : 'Bonjour,';
  const text =
    'Une inscription vient d’être demandée avec cette adresse, mais vous avez déjà un compte Weboria : il suffit de vous connecter.';
  const link = `${appUrl}/connexion`;
  const forgot = `Mot de passe oublié ? Choisissez-en un nouveau : ${appUrl}/mot-de-passe-oublie`;
  const ignore =
    'Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail : votre compte n’a pas changé.';
  return {
    to,
    subject: 'Vous avez déjà un compte Weboria',
    text: [greeting, '', text, link, '', forgot, '', ignore].join('\n'),
    html: layout({
      badge: null,
      title: 'Vous avez déjà un compte',
      body: `${paragraph(greeting)}${paragraph(text)}${button(link, 'Me connecter')}${paragraph(forgot)}${paragraph(ignore)}`,
      appUrl,
    }),
  };
}

/** E-mail de confirmation de l'adresse (texte et HTML, prénom échappé par `layout`). */
export function emailVerificationMail(
  to: string,
  firstName: string,
  link: string,
  appUrl: string,
): OutgoingMail {
  const greeting = firstName ? `Bonjour ${firstName},` : 'Bonjour,';
  const text =
    'Confirmez votre adresse e-mail pour vous connecter et recevoir les demandes de vos clients, vos rendez-vous et vos rapports. Ce lien est valable 3 jours.';
  return {
    to,
    subject: 'Confirmez votre adresse e-mail Weboria',
    text: [
      greeting,
      '',
      text,
      link,
      '',
      "Si vous n'avez pas créé de compte Weboria, ignorez cet e-mail.",
    ].join('\n'),
    html: layout({
      badge: null,
      title: 'Confirmez votre adresse e-mail',
      body: `${paragraph(greeting)}${paragraph(text)}${button(link, 'Confirmer mon adresse')}${paragraph("Si vous n'avez pas créé de compte Weboria, ignorez cet e-mail.")}`,
      appUrl,
    }),
  };
}
