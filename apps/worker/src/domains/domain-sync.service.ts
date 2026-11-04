import { InjectQueue } from '@nestjs/bullmq';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { type Prisma, PrismaService, type SubscriptionStatus } from '@weboria/server-prisma';
import {
  type DnsChecker,
  type DomainRegistrar,
  INCLUDED_DOMAIN_PERIOD_MS,
  includedDomainPaid,
  type Ingress,
  isApexHostname,
  lockSiteDomains,
  type OrderState,
  type RegistrantContact,
  requestCachePurge,
  restorePrimaryDomain,
} from '@weboria/server-domains';
import {
  DOMAIN_JOBS,
  type DomainJob,
  domainJobId,
  purgeSiteCacheOptions,
  QUEUES,
  SITE_CACHE_KEYS,
  SITE_JOBS,
} from '@weboria/server-queues';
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

/** Commande retrouvée déjà livrée (domaine à nous), sans identifiant de commande. */
const OWNED = 'owned';
/** Paiement du panier commencé, identifiant de commande pas encore reçu. */
const CHECKOUT_STARTED = 'checkout-started';

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
/** Domaine relié jamais configuré : abandonné au bout de 7 jours. */
const PENDING_EXPIRY_MS = 7 * DAY;
/** Domaine relié actif qui ne pointe plus vers Weboria depuis 3 jours : désactivé. */
const FAILING_EXPIRY_MS = 3 * DAY;
/** Domaine relié en échec depuis 30 jours : supprimé (le nom redevient disponible). */
const FAILED_RETENTION_MS = 30 * DAY;
/** Domaine inclus jamais payé (site résilié à l'inscription) : abandonné. */
const UNPAID_REGISTRATION_MS = 30 * DAY;
/** Expiration relue chez le registrar dans les 30 jours qui précèdent. */
const EXPIRY_REFRESH_MS = 30 * DAY;
/** Statuts d'abonnement qui gardent le domaine inclus renouvelé. */
const RENEWING: SubscriptionStatus[] = ['ACTIVE', 'TRIALING', 'PAST_DUE'];

const DOMAIN_SELECT = {
  id: true,
  siteId: true,
  hostname: true,
  type: true,
  status: true,
  isPrimary: true,
  managedByWeboria: true,
  verificationToken: true,
  failingSince: true,
  registrarCartId: true,
  registrarOrderId: true,
  autoRenew: true,
  expiresAt: true,
  registeredAt: true,
  lastIssue: true,
  createdAt: true,
  updatedAt: true,
} as const;

/**
 * Tâches de fond des domaines (file `domains`) : commande du domaine inclus, vérification des
 * DNS, activation (le domaine devient l'adresse principale), désactivation d'un domaine qui ne
 * pointe plus vers Weboria, renouvellement selon l'abonnement. Chaque job relit le domaine avec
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
      where: { id: domainId, siteId, managedByWeboria: true, status: 'REGISTERING' },
      select: DOMAIN_SELECT,
    });
    if (!domain) return;
    const site = await this.prisma.site.findUnique({
      where: { id: siteId },
      select: { status: true, includedDomainRegisteredAt: true },
    });
    // Un domaine inclus par période de 12 mois : une seconde commande en file est abandonnée.
    const last = site?.includedDomainRegisteredAt;
    if (last && Date.now() - last.getTime() < INCLUDED_DOMAIN_PERIOD_MS) {
      await this.fail(domain, 'Domaine inclus déjà commandé il y a moins de 12 mois.');
      return;
    }
    const paid = await includedDomainPaid(this.prisma, siteId, this.domains.billingEnabled);
    if (!paid || site?.status !== 'ACTIVE') {
      // Jamais de commande avant le premier paiement ; abandon après 30 jours sans paiement.
      if (
        !domain.registrarCartId &&
        Date.now() - domain.createdAt.getTime() > UNPAID_REGISTRATION_MS
      ) {
        await this.fail(domain, 'Commande abandonnée : abonnement non payé.');
      }
      return;
    }
    const { registrar } = this.domains;

    let orderId = domain.registrarOrderId;
    if (!orderId) {
      let cartId = domain.registrarCartId ?? (await this.createCart(domain));
      if (!cartId) return;
      // Prix relu juste avant de payer : un domaine premium ou une hausse ne passe jamais.
      let price = await registrar.cartPrice(cartId);
      if (price === null) {
        // Panier expiré chez le registrar (commande restée en attente) : un nouveau panier.
        this.logger.warn(`Panier ${cartId} du domaine ${domain.hostname} expiré : recréé.`);
        cartId = await this.createCart(domain);
        if (!cartId) return;
        price = await registrar.cartPrice(cartId);
        if (price === null)
          throw new Error(`Panier ${cartId} introuvable juste après sa création.`);
      }
      if (price > this.domains.priceCapCents) {
        await this.fail(domain, 'Prix du domaine au-dessus de ce que la formule inclut.');
        this.logger.warn(`Domaine ${domain.hostname} non commandé : ${price} centimes HT.`);
        return;
      }
      if (await registrar.owns(domain.hostname)) {
        // Commande déjà passée par une tentative précédente (identifiant perdu) : livrée.
        orderId = OWNED;
      } else {
        // Marqueur posé AVANT de payer : si la réponse se perd (délai dépassé alors que le
        // registrar a traité le paiement), la relance ne repaie jamais ce panier.
        await this.prisma.domain.updateMany({
          where: { id: domain.id, siteId },
          data: { registrarOrderId: CHECKOUT_STARTED },
        });
        orderId = (await registrar.checkout(cartId)).orderId;
      }
      await this.prisma.domain.updateMany({
        where: { id: domain.id, siteId },
        data: { registrarOrderId: orderId },
      });
      this.logger.log(`Domaine ${domain.hostname} commandé (site ${siteId}, commande ${orderId}).`);
    }

    const state = await this.orderState(orderId, domain.hostname);
    if (state === 'failed') {
      await this.fail(domain, 'Commande refusée par le registrar.');
      this.logger.error(`Commande ${orderId} du domaine ${domain.hostname} refusée.`);
      return;
    }
    if (state === 'blocked' || state === 'unknown') {
      // Action humaine nécessaire (paiement du compte Weboria, documents, commande à retrouver) :
      // alerte une fois, affichée à l'artisan ; le balayage continue de suivre la commande.
      const issue =
        state === 'blocked'
          ? 'Commande en attente chez le registrar : nous nous en occupons.'
          : 'Commande en cours de vérification par notre équipe.';
      if (domain.lastIssue !== issue) {
        this.logger.error(
          `Commande du domaine ${domain.hostname} (site ${siteId}, ${orderId}) : ${state}, action requise.`,
        );
        await this.issue(domain, issue);
      }
      return;
    }
    if (state === 'pending') return; // Le balayage reprend la commande.

    await registrar.configureDns(domain.hostname, this.domains.ingress);
    await registrar.setAutoRenew(domain.hostname, true);
    const now = new Date();
    const expiresAt =
      (await registrar.expiration(domain.hostname)) ??
      new Date(Date.UTC(now.getUTCFullYear() + 1, now.getUTCMonth(), now.getUTCDate()));
    await this.prisma.$transaction(async (tx) => {
      await tx.domain.updateMany({
        where: { id: domain.id, siteId },
        data: {
          status: 'PENDING_VERIFICATION',
          registeredAt: now,
          expiresAt,
          autoRenew: true,
          lastIssue: null,
        },
      });
      // Droit au domaine inclus consommé pour 12 mois, même si le domaine part ailleurs.
      await tx.site.updateMany({
        where: { id: siteId },
        data: { includedDomainRegisteredAt: now },
      });
    });
    await this.enqueueCheck(siteId, domain.id);
  }

  /** Nouveau panier enregistré sur le domaine. `null` : commande abandonnée ou bloquée (motif posé). */
  private async createCart(domain: {
    id: string;
    siteId: string;
    hostname: string;
  }): Promise<string | null> {
    // Nom pris entre le choix et le paiement : le droit de la formule est libéré.
    const offer = await this.domains.registrar.check(domain.hostname);
    if (!offer.available) {
      await this.fail(domain, 'Ce nom a été pris entre-temps : choisissez-en un autre.');
      return null;
    }
    const owner = await this.registrant(domain.siteId);
    if (!owner) {
      await this.issue(domain, 'Mentions légales incomplètes : titulaire du domaine inconnu.');
      return null;
    }
    const { cartId } = await this.domains.registrar.createCart(domain.hostname, owner);
    await this.prisma.domain.updateMany({
      where: { id: domain.id, siteId: domain.siteId },
      data: { registrarCartId: cartId, lastIssue: null },
    });
    return cartId;
  }

  /**
   * État d'une commande. Paiement commencé sans identifiant reçu : jamais relancé ; livré si
   * le domaine est à nous, sinon « inconnu » (à retrouver à la main, alerte).
   */
  private async orderState(orderId: string, hostname: string): Promise<OrderState | 'unknown'> {
    if (orderId === OWNED) return 'delivered';
    if (orderId === CHECKOUT_STARTED) {
      return (await this.domains.registrar.owns(hostname)) ? 'delivered' : 'unknown';
    }
    return this.domains.registrar.orderState(orderId);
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
   * Vérifie un domaine (relié : preuve TXT et routage ; acheté : routage seul, et seulement
   * une fois réellement enregistré à notre nom). Activé, il devient l'adresse principale du
   * site (sauf si un domaine acheté l'est déjà). Un domaine actif qui ne pointe plus vers
   * Weboria depuis 3 jours est désactivé : son nouveau propriétaire peut alors le relier.
   */
  async check({ siteId, domainId }: DomainJob): Promise<void> {
    const domain = await this.prisma.domain.findFirst({
      where: { id: domainId, siteId, type: 'CUSTOM' },
      select: DOMAIN_SELECT,
    });
    if (!domain || !['PENDING_VERIFICATION', 'ACTIVE', 'FAILED'].includes(domain.status)) return;
    // Domaine inclus : sans preuve TXT, il n'est vérifiable que s'il est à nous. Jamais un nom
    // non acheté (commande refusée, prix au-dessus du plafond, jamais payé).
    if (domain.managedByWeboria && (!domain.registeredAt || domain.status === 'FAILED')) return;
    const result = await this.domains.dns.check({
      hostname: domain.hostname,
      apex: isApexHostname(domain.hostname),
      token: domain.managedByWeboria ? null : domain.verificationToken,
    });
    const now = new Date();

    if (result.ok) {
      if (domain.status === 'ACTIVE') {
        await this.prisma.domain.updateMany({
          where: { id: domain.id, siteId },
          data: { lastCheckedAt: now, lastIssue: null, failingSince: null },
        });
        return;
      }
      await this.activate(domain.id, siteId);
      return;
    }

    if (domain.status === 'ACTIVE') {
      const failingSince = domain.failingSince ?? now;
      if (now.getTime() - failingSince.getTime() > FAILING_EXPIRY_MS) {
        await this.deactivate(domain, result.issue);
        return;
      }
      if (domain.managedByWeboria && !domain.failingSince) {
        this.logger.error(`Domaine acheté ${domain.hostname} mal configuré : ${result.issue}`);
      }
      await this.prisma.domain.updateMany({
        where: { id: domain.id, siteId },
        data: { lastCheckedAt: now, lastIssue: result.issue, failingSince },
      });
      return;
    }
    const expired =
      domain.status === 'PENDING_VERIFICATION' &&
      !domain.managedByWeboria &&
      now.getTime() - domain.createdAt.getTime() > PENDING_EXPIRY_MS;
    await this.prisma.domain.updateMany({
      where: { id: domain.id, siteId },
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
   * un domaine relié (un domaine acheté reste principal). Statut revérifié sous verrou (retiré
   * ou expiré entre-temps : rien). Le cache du site est purgé (l'adresse canonique change).
   */
  private async activate(domainId: string, siteId: string): Promise<void> {
    const hostname = await this.prisma.$transaction(async (tx) => {
      await lockSiteDomains(tx, siteId);
      const domain = await tx.domain.findFirst({
        where: { id: domainId, siteId, status: { in: ['PENDING_VERIFICATION', 'FAILED'] } },
        select: { hostname: true, managedByWeboria: true },
      });
      if (!domain) return null;
      const primary = await tx.domain.findFirst({
        where: { siteId, isPrimary: true, status: 'ACTIVE' },
        select: { id: true, type: true, managedByWeboria: true },
      });
      const becomesPrimary =
        !primary ||
        primary.type === 'SUBDOMAIN' ||
        (domain.managedByWeboria && !primary.managedByWeboria);
      if (becomesPrimary) {
        await tx.domain.updateMany({
          where: { siteId, isPrimary: true },
          data: { isPrimary: false },
        });
      }
      const now = new Date();
      await tx.domain.updateMany({
        where: { id: domainId, siteId },
        data: {
          status: 'ACTIVE',
          verifiedAt: now,
          lastCheckedAt: now,
          lastIssue: null,
          failingSince: null,
          ...(becomesPrimary ? { isPrimary: true } : {}),
        },
      });
      await requestCachePurge(tx, siteId);
      return domain.hostname;
    });
    if (!hostname) return;
    this.logger.log(`Domaine ${hostname} actif pour le site ${siteId}.`);
    await this.purge(siteId, [hostname, `www.${hostname}`]);
  }

  /**
   * Domaine qui ne pointe plus vers Weboria : plus servi, l'adresse principale est recalculée.
   * Un domaine inclus qui n'est plus à nous (transféré par l'artisan) devient un domaine relié
   * échoué : le droit de la formule est libéré, et le nom le sera au bout de 30 jours.
   */
  private async deactivate(
    domain: { id: string; siteId: string; hostname: string; managedByWeboria: boolean },
    issue: string | null,
  ): Promise<void> {
    const { id, siteId, hostname } = domain;
    let transferred = false;
    if (domain.managedByWeboria) {
      transferred = !(await this.domains.registrar.owns(hostname));
      if (!transferred) {
        // Toujours à nous : problème de notre zone DNS, jamais désactivé automatiquement.
        this.logger.error(
          `Domaine acheté ${hostname} (site ${siteId}) injoignable depuis 3 jours.`,
        );
        return;
      }
    }
    await this.prisma.$transaction(async (tx) => {
      await lockSiteDomains(tx, siteId);
      await tx.domain.updateMany({
        where: { id, siteId },
        data: {
          status: 'FAILED',
          isPrimary: false,
          failingSince: null,
          lastCheckedAt: new Date(),
          lastIssue: transferred
            ? 'Domaine transféré chez un autre registrar : reliez-le pour le garder sur votre site.'
            : `Le domaine ne pointe plus vers Weboria : ${issue ?? 'configuration DNS modifiée'}`,
          ...(transferred ? { managedByWeboria: false, autoRenew: false } : {}),
        },
      });
      await restorePrimaryDomain(tx, siteId);
      await requestCachePurge(tx, siteId);
    });
    this.logger.warn(`Domaine ${hostname} désactivé pour le site ${siteId}.`);
    await this.purge(siteId, [hostname, `www.${hostname}`]);
  }

  // --- Balayage -------------------------------------------------------------------------------

  /**
   * Toutes les 15 minutes : vérifications en attente (toutes les 15 minutes le premier jour,
   * puis toutes les heures), domaines actifs revérifiés chaque jour (toutes les heures s'ils
   * échouent), commandes à reprendre, domaines abandonnés, renouvellement.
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

    // Commandes à reprendre, les plus anciennes d'abord (une commande non payée ne coûte
    // que deux lectures).
    const registering = await this.prisma.domain.findMany({
      where: { status: 'REGISTERING', managedByWeboria: true },
      orderBy: { updatedAt: 'asc' },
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

    // Noms libérés au bout de 30 jours : domaines reliés en échec, domaines inclus jamais
    // enregistrés (commande refusée, nom pris) et domaines expirés.
    const before = new Date(now - FAILED_RETENTION_MS);
    const { count } = await this.prisma.domain.deleteMany({
      where: {
        type: 'CUSTOM',
        updatedAt: { lt: before },
        OR: [
          { status: 'FAILED', managedByWeboria: false },
          { status: 'FAILED', managedByWeboria: true, registeredAt: null },
          { status: 'EXPIRED' },
        ],
      },
    });
    if (count) this.logger.log(`${count} domaine(s) abandonné(s) supprimé(s).`);

    await this.syncRenewals();
  }

  /**
   * Renouvellement automatique du domaine inclus tant que l'abonnement donne accès (actif, en
   * essai, en relance) ; arrêté sinon (le domaine reste à l'artisan, transférable). Seuls les
   * domaines qui demandent une action sont lus : renouvellement à changer, ou expiration dans
   * les 30 jours (relue chez le registrar ; un domaine expiré n'est plus servi).
   */
  private async syncRenewals(): Promise<void> {
    const now = Date.now();
    const renewing: Prisma.SiteWhereInput = { subscription: { status: { in: RENEWING } } };
    const renewalChanges: Prisma.DomainWhereInput[] = this.domains.billingEnabled
      ? [
          { autoRenew: true, site: { NOT: renewing } },
          { autoRenew: false, site: renewing },
        ]
      : [{ autoRenew: false }];
    const managed = await this.prisma.domain.findMany({
      where: {
        managedByWeboria: true,
        status: { in: ['PENDING_VERIFICATION', 'ACTIVE'] },
        registeredAt: { not: null },
        OR: [{ expiresAt: { lt: new Date(now + EXPIRY_REFRESH_MS) } }, ...renewalChanges],
      },
      orderBy: { expiresAt: 'asc' },
      take: 200,
      select: {
        ...DOMAIN_SELECT,
        site: { select: { subscription: { select: { status: true } } } },
      },
    });
    for (const domain of managed) {
      try {
        const status = domain.site.subscription?.status;
        const renew = this.domains.billingEnabled ? !!status && RENEWING.includes(status) : true;
        if (renew !== domain.autoRenew) {
          await this.domains.registrar.setAutoRenew(domain.hostname, renew);
          await this.prisma.domain.updateMany({
            where: { id: domain.id, siteId: domain.siteId },
            data: { autoRenew: renew },
          });
          this.logger.log(`Renouvellement de ${domain.hostname} ${renew ? 'repris' : 'arrêté'}.`);
        }
        if (!domain.expiresAt || domain.expiresAt.getTime() - now > EXPIRY_REFRESH_MS) continue;
        const expiresAt = await this.domains.registrar.expiration(domain.hostname);
        if (expiresAt && expiresAt.getTime() !== domain.expiresAt.getTime()) {
          await this.prisma.domain.updateMany({
            where: { id: domain.id, siteId: domain.siteId },
            data: { expiresAt },
          });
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
      await lockSiteDomains(tx, siteId);
      await tx.domain.updateMany({
        where: { id: domainId, siteId },
        data: { status: 'EXPIRED', isPrimary: false, lastIssue: 'Domaine expiré, non renouvelé.' },
      });
      await restorePrimaryDomain(tx, siteId);
      await requestCachePurge(tx, siteId);
    });
    this.logger.warn(`Domaine ${hostname} expiré (site ${siteId}).`);
    await this.purge(siteId, [hostname, `www.${hostname}`]);
  }

  // --- Outils ---------------------------------------------------------------------------------

  /** Premier paiement reçu : commandes en attente du site reprises tout de suite. */
  async resumeRegistrations(siteId: string): Promise<void> {
    const domains = await this.prisma.domain.findMany({
      where: { siteId, status: 'REGISTERING', managedByWeboria: true },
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

  private async fail(domain: { id: string; siteId: string }, issue: string): Promise<void> {
    await this.prisma.domain.updateMany({
      where: { id: domain.id, siteId: domain.siteId },
      data: { status: 'FAILED', lastIssue: issue },
    });
  }

  private async issue(domain: { id: string; siteId: string }, issue: string): Promise<void> {
    await this.prisma.domain.updateMany({
      where: { id: domain.id, siteId: domain.siteId },
      data: { lastIssue: issue },
    });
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
