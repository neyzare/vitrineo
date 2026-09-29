import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '@vitrio/server-prisma';
import {
  type DnsChecker,
  type DomainRegistrar,
  includedDomainPaid,
  type Ingress,
  isApexHostname,
  type RegistrantContact,
} from '@vitrio/server-domains';
import {
  DOMAIN_JOBS,
  type DomainJob,
  domainJobId,
  purgeSiteCacheOptions,
  QUEUES,
  SITE_CACHE_KEYS,
  SITE_JOBS,
} from '@vitrio/server-queues';
import type { Queue } from 'bullmq';
import type Redis from 'ioredis';
import { WORKER_REDIS } from '../sites/site-cache-purge.service';

export const WORKER_DOMAINS = Symbol('WORKER_DOMAINS');

/** Registrar, vérification DNS et réglages des domaines (voir app.module). */
export interface WorkerDomains {
  registrar: DomainRegistrar;
  dns: DnsChecker;
  ingress: Ingress;
  priceCapCents: number;
  /** Stripe configuré : le domaine inclus attend le premier paiement. */
  billingEnabled: boolean;
}

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
/** Domaine relié jamais configuré : abandonné au bout de 7 jours. */
const PENDING_EXPIRY_MS = 7 * DAY;
/** Domaine relié actif qui ne pointe plus vers Vitrio depuis 3 jours : désactivé. */
const FAILING_EXPIRY_MS = 3 * DAY;
/** Domaine relié en échec depuis 30 jours : supprimé (le nom redevient disponible). */
const FAILED_RETENTION_MS = 30 * DAY;
/** Commande sans livraison au-delà : alerte (journal), la commande reste suivie. */
const ORDER_ALERT_MS = 2 * DAY;
/** Domaine inclus jamais payé (site résilié à l'inscription) : abandonné. */
const UNPAID_REGISTRATION_MS = 30 * DAY;
/** Expiration relue chez le registrar dans les 30 jours qui précèdent. */
const EXPIRY_REFRESH_MS = 30 * DAY;
/** Statuts d'abonnement qui gardent le domaine inclus renouvelé. */
const RENEWING = ['ACTIVE', 'TRIALING', 'PAST_DUE'];

const DOMAIN_SELECT = {
  id: true,
  siteId: true,
  hostname: true,
  type: true,
  status: true,
  isPrimary: true,
  managedByVitrio: true,
  verificationToken: true,
  failingSince: true,
  registrarCartId: true,
  registrarOrderId: true,
  autoRenew: true,
  expiresAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

/**
 * Tâches de fond des domaines (file `domains`) : commande du domaine inclus, vérification des
 * DNS, activation (le domaine devient l'adresse principale), désactivation d'un domaine qui ne
 * pointe plus vers Vitrio, renouvellement selon l'abonnement. Chaque job relit le domaine avec
 * son site : un job ne peut agir que sur le domaine du site qu'il désigne.
 */
@Injectable()
export class DomainSyncService {
  private readonly logger = new Logger(DomainSyncService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(WORKER_DOMAINS) private readonly domains: WorkerDomains,
    @Inject(WORKER_REDIS) private readonly redis: Redis,
    @InjectQueue(QUEUES.domains) private readonly queue: Queue<DomainJob>,
    @InjectQueue(QUEUES.sites) private readonly sites: Queue,
  ) {}

  // --- Commande du domaine inclus ------------------------------------------------------------

  /**
   * Commande en étapes enregistrées : panier (titulaire = l'entreprise de l'artisan), prix
   * relu sous le plafond, paiement, livraison, zone DNS. Une relance reprend à l'étape
   * suivante : un panier ne se paie qu'une fois, et un domaine déjà à nous n'est pas racheté.
   */
  async register({ siteId, domainId }: DomainJob): Promise<void> {
    const domain = await this.prisma.domain.findFirst({
      where: { id: domainId, siteId, managedByVitrio: true, status: 'REGISTERING' },
      select: DOMAIN_SELECT,
    });
    if (!domain) return;
    const site = await this.prisma.site.findUnique({
      where: { id: siteId },
      select: { status: true },
    });
    const paid = await includedDomainPaid(this.prisma, siteId, this.domains.billingEnabled);
    if (!paid || site?.status !== 'ACTIVE') {
      // Jamais de commande avant le premier paiement ; abandon après 30 jours sans paiement.
      if (
        !domain.registrarCartId &&
        Date.now() - domain.createdAt.getTime() > UNPAID_REGISTRATION_MS
      ) {
        await this.fail(domain.id, 'Commande abandonnée : abonnement non payé.');
      }
      return;
    }
    const { registrar } = this.domains;

    let orderId = domain.registrarOrderId;
    if (!orderId) {
      let cartId = domain.registrarCartId;
      if (!cartId) {
        const owner = await this.registrant(siteId);
        if (!owner) {
          await this.issue(
            domain.id,
            'Mentions légales incomplètes : titulaire du domaine inconnu.',
          );
          return;
        }
        const cart = await registrar.createCart(domain.hostname, owner);
        cartId = cart.cartId;
        await this.prisma.domain.update({
          where: { id: domain.id },
          data: { registrarCartId: cartId, lastIssue: null },
        });
      }
      // Prix relu juste avant de payer : un domaine premium ou une hausse ne passe jamais.
      const price = await registrar.cartPrice(cartId);
      if (price > this.domains.priceCapCents) {
        await this.fail(domain.id, 'Prix du domaine au-dessus de ce que la formule inclut.');
        this.logger.warn(`Domaine ${domain.hostname} non commandé : ${price} centimes HT.`);
        return;
      }
      if (await registrar.owns(domain.hostname)) {
        // Commande déjà passée par une tentative précédente (identifiant perdu) : livrée.
        orderId = 'owned';
      } else {
        orderId = (await registrar.checkout(cartId)).orderId;
      }
      await this.prisma.domain.update({
        where: { id: domain.id },
        data: { registrarOrderId: orderId },
      });
      this.logger.log(`Domaine ${domain.hostname} commandé (site ${siteId}, commande ${orderId}).`);
    }

    const state = orderId === 'owned' ? 'delivered' : await registrar.orderState(orderId);
    if (state === 'failed') {
      await this.fail(domain.id, 'Commande refusée par le registrar.');
      this.logger.error(`Commande ${orderId} du domaine ${domain.hostname} refusée.`);
      return;
    }
    if (state === 'pending') {
      if (Date.now() - domain.updatedAt.getTime() > ORDER_ALERT_MS) {
        this.logger.error(`Commande ${orderId} du domaine ${domain.hostname} toujours en attente.`);
      }
      return; // Le balayage reprend la commande.
    }

    await registrar.configureDns(domain.hostname, this.domains.ingress);
    await registrar.setAutoRenew(domain.hostname, true);
    const now = new Date();
    const expiresAt =
      (await registrar.expiration(domain.hostname)) ??
      new Date(Date.UTC(now.getUTCFullYear() + 1, now.getUTCMonth(), now.getUTCDate()));
    await this.prisma.domain.update({
      where: { id: domain.id },
      data: {
        status: 'PENDING_VERIFICATION',
        registeredAt: now,
        expiresAt,
        autoRenew: true,
        lastIssue: null,
      },
    });
    await this.enqueueCheck(siteId, domain.id);
  }

  /**
   * Titulaire du domaine : l'entreprise de l'artisan, depuis ses mentions légales publiées
   * (elle en est propriétaire), avec l'e-mail du propriétaire du site.
   */
  private async registrant(siteId: string): Promise<RegistrantContact | null> {
    const site = await this.prisma.site.findUnique({
      where: { id: siteId },
      select: {
        publishedContent: { select: { data: true } },
        members: {
          where: { role: 'OWNER' },
          orderBy: { createdAt: 'asc' },
          take: 1,
          select: { user: { select: { email: true } } },
        },
      },
    });
    const business = (site?.publishedContent?.data as { business?: PublishedBusiness } | null)
      ?.business;
    const email = site?.members[0]?.user.email;
    const legal = business?.legal;
    const address = business?.address;
    if (
      !legal?.legalName ||
      !legal.director ||
      !address?.postalCode ||
      !business?.phone ||
      !email
    ) {
      return null;
    }
    const [firstName = '', ...rest] = legal.director.trim().split(/\s+/);
    return {
      legalName: legal.legalName,
      firstName: rest.length ? firstName : '',
      lastName: rest.length ? rest.join(' ') : firstName,
      email,
      phone: business.phone,
      street: address.street ?? '',
      postalCode: address.postalCode,
      city: address.city ?? '',
      siren: legal.siret ? legal.siret.replace(/\s/g, '').slice(0, 9) : null,
    };
  }

  // --- Vérification des DNS -----------------------------------------------------------------

  /**
   * Vérifie un domaine (relié : preuve TXT et routage ; acheté : routage seul). Activé, il
   * devient l'adresse principale du site (sauf si un domaine acheté l'est déjà). Un domaine
   * relié actif qui ne pointe plus vers Vitrio depuis 3 jours est désactivé : son nouveau
   * propriétaire peut alors le relier à son propre site.
   */
  async check({ siteId, domainId }: DomainJob): Promise<void> {
    const domain = await this.prisma.domain.findFirst({
      where: { id: domainId, siteId, type: 'CUSTOM' },
      select: DOMAIN_SELECT,
    });
    if (!domain || !['PENDING_VERIFICATION', 'ACTIVE', 'FAILED'].includes(domain.status)) return;
    const result = await this.domains.dns.check({
      hostname: domain.hostname,
      apex: isApexHostname(domain.hostname),
      token: domain.managedByVitrio ? null : domain.verificationToken,
    });
    const now = new Date();

    if (result.ok) {
      if (domain.status === 'ACTIVE') {
        await this.prisma.domain.update({
          where: { id: domain.id },
          data: { lastCheckedAt: now, lastIssue: null, failingSince: null },
        });
        return;
      }
      await this.activate(domain.id, siteId);
      return;
    }

    const age = now.getTime() - domain.createdAt.getTime();
    if (domain.status === 'ACTIVE') {
      const failingSince = domain.failingSince ?? now;
      if (!domain.managedByVitrio && now.getTime() - failingSince.getTime() > FAILING_EXPIRY_MS) {
        await this.deactivate(domain.id, siteId, result.issue);
        return;
      }
      if (domain.managedByVitrio && !domain.failingSince) {
        this.logger.error(`Domaine acheté ${domain.hostname} mal configuré : ${result.issue}`);
      }
      await this.prisma.domain.update({
        where: { id: domain.id },
        data: { lastCheckedAt: now, lastIssue: result.issue, failingSince },
      });
      return;
    }
    const expired =
      domain.status === 'PENDING_VERIFICATION' &&
      !domain.managedByVitrio &&
      age > PENDING_EXPIRY_MS;
    await this.prisma.domain.update({
      where: { id: domain.id },
      data: {
        lastCheckedAt: now,
        lastIssue: expired
          ? 'Configuration DNS introuvable après 7 jours : vérifiez les enregistrements, puis relancez la vérification.'
          : result.issue,
        ...(expired ? { status: 'FAILED' as const } : {}),
      },
    });
  }

  /**
   * Domaine vérifié : actif, et adresse principale du site si celle-ci est le sous-domaine ou
   * un domaine relié (un domaine acheté reste principal). Le cache du site est purgé (l'adresse
   * canonique change), avec l'outbox en cas de perte du job.
   */
  private async activate(domainId: string, siteId: string): Promise<void> {
    const hostname = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Site" WHERE "id" = ${siteId}::uuid FOR UPDATE`;
      const domain = await tx.domain.findFirstOrThrow({
        where: { id: domainId, siteId },
        select: { hostname: true, managedByVitrio: true },
      });
      const primary = await tx.domain.findFirst({
        where: { siteId, isPrimary: true, status: 'ACTIVE' },
        select: { id: true, type: true, managedByVitrio: true },
      });
      const becomesPrimary =
        !primary ||
        primary.type === 'SUBDOMAIN' ||
        (domain.managedByVitrio && !primary.managedByVitrio);
      if (becomesPrimary) {
        await tx.domain.updateMany({
          where: { siteId, isPrimary: true },
          data: { isPrimary: false },
        });
      }
      const now = new Date();
      await tx.domain.update({
        where: { id: domainId },
        data: {
          status: 'ACTIVE',
          verifiedAt: now,
          lastCheckedAt: now,
          lastIssue: null,
          failingSince: null,
          ...(becomesPrimary ? { isPrimary: true } : {}),
        },
      });
      await tx.site.update({ where: { id: siteId }, data: { cachePurgePendingSince: now } });
      return domain.hostname;
    });
    this.logger.log(`Domaine ${hostname} actif pour le site ${siteId}.`);
    await this.purge(siteId, [hostname, `www.${hostname}`]);
  }

  /** Domaine relié qui ne pointe plus vers Vitrio : plus servi, le sous-domaine reprend la main. */
  private async deactivate(domainId: string, siteId: string, issue: string | null): Promise<void> {
    const hostname = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Site" WHERE "id" = ${siteId}::uuid FOR UPDATE`;
      const domain = await tx.domain.update({
        where: { id: domainId },
        data: {
          status: 'FAILED',
          isPrimary: false,
          failingSince: null,
          lastCheckedAt: new Date(),
          lastIssue: `Le domaine ne pointe plus vers Vitrio : ${issue ?? 'configuration DNS modifiée'}`,
        },
        select: { hostname: true, isPrimary: true },
      });
      await this.restorePrimary(tx, siteId);
      await tx.site.update({ where: { id: siteId }, data: { cachePurgePendingSince: new Date() } });
      return domain.hostname;
    });
    this.logger.warn(`Domaine ${hostname} désactivé pour le site ${siteId} (DNS modifiés).`);
    await this.purge(siteId, [hostname, `www.${hostname}`]);
  }

  /** Sans domaine principal actif : le domaine acheté, sinon le sous-domaine. */
  private async restorePrimary(
    tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0],
    siteId: string,
  ): Promise<void> {
    const primary = await tx.domain.count({ where: { siteId, isPrimary: true, status: 'ACTIVE' } });
    if (primary) return;
    await tx.domain.updateMany({ where: { siteId, isPrimary: true }, data: { isPrimary: false } });
    const fallback =
      (await tx.domain.findFirst({
        where: { siteId, status: 'ACTIVE', managedByVitrio: true },
        select: { id: true },
      })) ??
      (await tx.domain.findFirst({
        where: { siteId, status: 'ACTIVE', type: 'SUBDOMAIN' },
        select: { id: true },
      }));
    if (fallback) await tx.domain.update({ where: { id: fallback.id }, data: { isPrimary: true } });
  }

  // --- Balayage -------------------------------------------------------------------------------

  /**
   * Toutes les 15 minutes : vérifications en attente (toutes les 15 minutes le premier jour,
   * puis toutes les heures), domaines actifs revérifiés chaque jour (toutes les heures s'ils
   * échouent), commandes à reprendre, domaines reliés abandonnés, renouvellement.
   */
  async sweep(): Promise<void> {
    const now = Date.now();
    const pending = await this.prisma.domain.findMany({
      where: {
        type: 'CUSTOM',
        OR: [
          {
            status: 'PENDING_VERIFICATION',
            createdAt: { gte: new Date(now - DAY) },
          },
          {
            status: 'PENDING_VERIFICATION',
            OR: [{ lastCheckedAt: null }, { lastCheckedAt: { lt: new Date(now - HOUR) } }],
          },
          {
            status: 'ACTIVE',
            failingSince: { not: null },
            lastCheckedAt: { lt: new Date(now - HOUR) },
          },
          {
            status: 'ACTIVE',
            OR: [{ lastCheckedAt: null }, { lastCheckedAt: { lt: new Date(now - DAY) } }],
          },
        ],
      },
      orderBy: { lastCheckedAt: { sort: 'asc', nulls: 'first' } },
      take: 500,
      select: { id: true, siteId: true },
    });
    for (const domain of pending) await this.enqueueCheck(domain.siteId, domain.id);

    const registering = await this.prisma.domain.findMany({
      where: { status: 'REGISTERING', managedByVitrio: true },
      take: 200,
      select: { id: true, siteId: true },
    });
    for (const domain of registering) {
      await this.queue.add(
        DOMAIN_JOBS.register,
        { siteId: domain.siteId, domainId: domain.id },
        { jobId: domainJobId.register(domain.id) },
      );
    }

    // Domaines reliés en échec depuis 30 jours : supprimés (le nom redevient disponible).
    const { count } = await this.prisma.domain.deleteMany({
      where: {
        type: 'CUSTOM',
        managedByVitrio: false,
        status: 'FAILED',
        updatedAt: { lt: new Date(now - FAILED_RETENTION_MS) },
      },
    });
    if (count) this.logger.log(`${count} domaine(s) relié(s) abandonné(s) supprimé(s).`);

    await this.syncRenewals();
  }

  /**
   * Renouvellement automatique du domaine inclus tant que l'abonnement donne accès (actif, en
   * essai, en relance) ; arrêté sinon (le domaine reste à l'artisan, transférable). Expiration
   * relue dans les 30 jours qui précèdent ; un domaine expiré n'est plus servi.
   */
  private async syncRenewals(): Promise<void> {
    const managed = await this.prisma.domain.findMany({
      where: {
        managedByVitrio: true,
        status: { in: ['PENDING_VERIFICATION', 'ACTIVE'] },
        registeredAt: { not: null },
      },
      take: 500,
      select: {
        ...DOMAIN_SELECT,
        site: { select: { subscription: { select: { status: true } } } },
      },
    });
    const now = Date.now();
    for (const domain of managed) {
      try {
        const renew = this.domains.billingEnabled
          ? RENEWING.includes(domain.site.subscription?.status ?? '')
          : true;
        if (renew !== domain.autoRenew) {
          await this.domains.registrar.setAutoRenew(domain.hostname, renew);
          await this.prisma.domain.update({ where: { id: domain.id }, data: { autoRenew: renew } });
          this.logger.log(`Renouvellement de ${domain.hostname} ${renew ? 'repris' : 'arrêté'}.`);
        }
        if (!domain.expiresAt || domain.expiresAt.getTime() - now > EXPIRY_REFRESH_MS) continue;
        const expiresAt = await this.domains.registrar.expiration(domain.hostname);
        if (expiresAt && expiresAt.getTime() !== domain.expiresAt.getTime()) {
          await this.prisma.domain.update({ where: { id: domain.id }, data: { expiresAt } });
        } else if (domain.expiresAt.getTime() < now) {
          await this.expire(domain.id, domain.siteId, domain.hostname);
        }
      } catch (error) {
        this.logger.error(`Renouvellement de ${domain.hostname} : ${String(error)}`);
      }
    }
  }

  private async expire(domainId: string, siteId: string, hostname: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Site" WHERE "id" = ${siteId}::uuid FOR UPDATE`;
      await tx.domain.update({
        where: { id: domainId },
        data: { status: 'EXPIRED', isPrimary: false, lastIssue: 'Domaine expiré, non renouvelé.' },
      });
      await this.restorePrimary(tx, siteId);
      await tx.site.update({ where: { id: siteId }, data: { cachePurgePendingSince: new Date() } });
    });
    this.logger.warn(`Domaine ${hostname} expiré (site ${siteId}).`);
    await this.purge(siteId, [hostname, `www.${hostname}`]);
  }

  // --- Outils ---------------------------------------------------------------------------------

  /** Premier paiement reçu : commandes en attente du site reprises tout de suite. */
  async resumeRegistrations(siteId: string): Promise<void> {
    const domains = await this.prisma.domain.findMany({
      where: { siteId, status: 'REGISTERING', managedByVitrio: true },
      select: { id: true },
    });
    for (const domain of domains) {
      await this.queue.add(
        DOMAIN_JOBS.register,
        { siteId, domainId: domain.id },
        { jobId: domainJobId.register(domain.id) },
      );
    }
  }

  private async enqueueCheck(siteId: string, domainId: string): Promise<void> {
    await this.queue.add(
      DOMAIN_JOBS.check,
      { siteId, domainId },
      { jobId: domainJobId.check(domainId) },
    );
  }

  private async fail(domainId: string, issue: string): Promise<void> {
    await this.prisma.domain.update({
      where: { id: domainId },
      data: { status: 'FAILED', lastIssue: issue },
    });
  }

  private async issue(domainId: string, issue: string): Promise<void> {
    await this.prisma.domain.update({ where: { id: domainId }, data: { lastIssue: issue } });
  }

  /** Clés Redis du site et des hôtes tout de suite, CDN par le job de purge. */
  private async purge(siteId: string, removedHosts: string[]): Promise<void> {
    const domains = await this.prisma.domain.findMany({
      where: { siteId },
      select: { hostname: true },
    });
    const hosts = [...new Set([...domains.map((domain) => domain.hostname), ...removedHosts])];
    await this.redis.del(SITE_CACHE_KEYS.content(siteId), ...hosts.map(SITE_CACHE_KEYS.host));
    await this.redis.sadd(SITE_CACHE_KEYS.purgeHosts(siteId), ...removedHosts);
    await this.sites.add(SITE_JOBS.purgeCache, { siteId }, purgeSiteCacheOptions(siteId));
  }
}

/** Champs du contenu publié utiles au titulaire du domaine (lus sans schéma complet). */
interface PublishedBusiness {
  phone?: string;
  address?: { street?: string; postalCode?: string; city?: string };
  legal?: { legalName?: string; director?: string; siret?: string };
}
