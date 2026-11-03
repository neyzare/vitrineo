import { DeleteObjectsCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '@weboria/server-prisma';
import type { DeleteSiteJob } from '@weboria/server-queues';
import type { Stripe } from '@weboria/server-stripe';
import { STORAGE_KEYS } from '@weboria/server-storage';
import { WORKER_STRIPE } from '../billing/stripe-sync.service';
import { WORKER_DOMAINS, type WorkerDomains } from '../domains/domain-sync.service';
import type { WorkerEnv } from '../config/env';
import { WORKER_STORAGE, type WorkerStorage } from '../media/media-processing.service';
import { MailerService } from '../notifications/mailer.service';
import { SiteCachePurgeService } from '../sites/site-cache-purge.service';
import { accountDeletedMail } from './privacy-emails';

/** Abonnements Stripe encore actifs (à résilier) ; les autres sont déjà terminés. */
const STRIPE_OPEN = new Set<Stripe.Subscription.Status>([
  'active',
  'trialing',
  'past_due',
  'unpaid',
  'incomplete',
  'paused',
]);

/**
 * Suppression d'un site fermé par son propriétaire (`deletionRequestedAt`), en étapes
 * rejouables, dans cet ordre :
 * 1. résiliation immédiate des abonnements Stripe, puis suppression du client Stripe (les
 *    factures restent chez Stripe) ;
 * 2. renouvellement automatique coupé chez le registrar pour les domaines achetés par Weboria
 *    (ils expirent à leur échéance) ;
 * 3. purge du cache (Redis, CDN) tant que les domaines sont encore connus ;
 * 4. effacement des fichiers du site (photos, originaux, exports) ;
 * 5. suppression de la ligne du site : tout le reste part en cascade ;
 * 6. suppression des comptes des propriétaires qui n'ont plus aucun site, puis e-mail de
 *    confirmation.
 * Une étape impossible (Stripe ou stockage non configuré alors qu'il y a quelque chose à
 * effacer, registrar en panne) fait échouer le job avant toute suppression en base : il est
 * rejoué, puis repris par la tâche de nuit.
 */
@Injectable()
export class SiteDeletionService {
  private readonly logger = new Logger(SiteDeletionService.name);
  private readonly appUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: SiteCachePurgeService,
    private readonly mailer: MailerService,
    @Inject(WORKER_STORAGE) private readonly storage: WorkerStorage | null,
    @Inject(WORKER_STRIPE) private readonly stripe: Stripe | null,
    @Inject(WORKER_DOMAINS) private readonly domains: Pick<WorkerDomains, 'registrar'>,
    config: ConfigService<WorkerEnv, true>,
  ) {
    this.appUrl = config.get('APP_URL', { infer: true });
  }

  async delete({ siteId }: DeleteSiteJob): Promise<void> {
    const site = await this.prisma.site.findFirst({
      where: { id: siteId, status: 'CLOSED', deletionRequestedAt: { not: null } },
      select: {
        name: true,
        stripeCustomerId: true,
        members: { select: { userId: true, role: true, user: { select: { email: true } } } },
        domains: { where: { managedByWeboria: true }, select: { hostname: true } },
        _count: { select: { media: true, dataExports: true } },
      },
    });
    // Déjà supprimé (job rejoué) ou jamais demandé : rien à faire.
    if (!site) return;

    if (site.stripeCustomerId) await this.closeCustomer(site.stripeCustomerId);
    for (const domain of site.domains) {
      await this.domains.registrar.setAutoRenew(domain.hostname, false);
    }
    await this.cache.purge({ siteId });
    await this.deleteFiles(siteId, site._count.media + site._count.dataExports > 0);

    const owners = site.members.filter((member) => member.role === 'OWNER');
    await this.prisma.$transaction(async (tx) => {
      await tx.site.deleteMany({ where: { id: siteId, status: 'CLOSED' } });
      // Le compte d'un propriétaire part avec son dernier site (sessions et jetons en cascade).
      // Celui d'un collaborateur reste : il lui appartient.
      await tx.user.deleteMany({
        where: { id: { in: owners.map((owner) => owner.userId) }, memberships: { none: {} } },
      });
    });
    this.logger.log(`Site ${siteId} supprimé à la demande de son propriétaire`);

    // Au mieux : la suppression est faite, un e-mail perdu ne doit pas la rejouer.
    for (const owner of owners) {
      try {
        await this.mailer.send(
          accountDeletedMail({ to: owner.user.email, appUrl: this.appUrl, siteName: site.name }),
        );
      } catch (error) {
        this.logger.error(`Confirmation de suppression non envoyée : ${String(error)}`);
      }
    }
  }

  /** Résilie les abonnements ouverts puis supprime le client (moyen de paiement compris). */
  private async closeCustomer(customer: string): Promise<void> {
    if (!this.stripe) {
      throw new Error(`Client Stripe ${customer} à résilier, mais Stripe n'est pas configuré.`);
    }
    const subscriptions = await this.stripe.subscriptions.list({
      customer,
      status: 'all',
      limit: 20,
    });
    for (const subscription of subscriptions.data) {
      if (!STRIPE_OPEN.has(subscription.status)) continue;
      // Immédiate et sans prorata : le site est supprimé, rien n'est plus dû ni remboursé.
      await this.stripe.subscriptions.cancel(subscription.id, {
        prorate: false,
        invoice_now: false,
      });
    }
    try {
      await this.stripe.customers.del(customer);
    } catch (error) {
      // Déjà supprimé (job rejoué) : l'étape est faite.
      if ((error as { code?: string }).code !== 'resource_missing') throw error;
    }
  }

  /** Efface les trois dossiers du site, page par page (1 000 objets au plus par appel). */
  private async deleteFiles(siteId: string, hasFiles: boolean): Promise<void> {
    if (!this.storage) {
      if (hasFiles) {
        throw new Error(`Fichiers du site ${siteId} à effacer, mais S3 n'est pas configuré.`);
      }
      return;
    }
    const { s3, config } = this.storage;
    const prefixes = [
      STORAGE_KEYS.sitePrefix(siteId),
      STORAGE_KEYS.uploadPrefix(siteId),
      STORAGE_KEYS.exportPrefix(siteId),
    ];
    for (const prefix of prefixes) {
      let token: string | undefined;
      do {
        const page = await s3.send(
          new ListObjectsV2Command({
            Bucket: config.bucket,
            Prefix: prefix,
            ContinuationToken: token,
          }),
        );
        const keys = (page.Contents ?? []).flatMap((object) =>
          object.Key ? [{ Key: object.Key }] : [],
        );
        if (keys.length) {
          await s3.send(
            new DeleteObjectsCommand({
              Bucket: config.bucket,
              Delete: { Objects: keys, Quiet: true },
            }),
          );
        }
        token = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (token);
    }
  }
}
