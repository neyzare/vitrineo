import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, PrismaService } from '@weboria/server-prisma';
import { AI_JOBS, type GenerateCopyJob, generateCopyOptions, QUEUES } from '@weboria/server-queues';
import {
  type AiCopy,
  aiCopyInput,
  aiCopySchema,
  buildOnboardingContent,
  siteComposition,
  type CompleteOnboarding,
  completeOnboardingSchema,
  deepEqual,
  mediaHostMatcher,
  ONBOARDING_STEP_SCHEMAS,
  type OnboardingAnswerKey,
  type OnboardingAnswers,
  onboardingAnswersSchema,
  reachedStep,
  type SiteContent,
  schemaIssues,
  slugify,
  slugIssue,
  tradeDefinition,
} from '@weboria/site-schema';
import {
  type AiGenerationResponse,
  BILLING_ERRORS,
  type CheckoutResponse,
  type SubscriptionStatus,
  type LaunchCheck,
  type LaunchChecklistResponse,
  ONBOARDING_ERRORS,
  type OnboardingResponse,
  PLAN_DETAILS,
  SITE_STYLE_LABELS,
  type SiteRenderResponse,
  styleAllowed,
  stylePlan,
  type SlugAvailabilityResponse,
  type StartOnboardingRequest,
} from '@weboria/shared-types';
import type { Queue } from 'bullmq';
import type Redis from 'ioredis';
import { type z, ZodError } from 'zod';
import { isUniqueViolation } from '../common/prisma-errors';
import type { ApiEnv } from '../config/env';
import { REDIS } from '../common/redis.module';
import { lockSite, SitePublisher } from '../content/site-publisher.service';
import { BillingService } from '../billing/billing.service';
import { DomainsService } from '../domains/domains.service';
import { InternalSitesService } from '../internal-sites/internal-sites.service';
import { MediaService } from '../media/media.service';

/** Mentions légales d'attente de l'aperçu, tant que l'artisan ne les a pas saisies. */
const PREVIEW_LEGAL = {
  siret: '00000000000000',
  legalName: 'À compléter',
  legalForm: 'À compléter',
  director: 'À compléter',
  street: 'À compléter',
  postalCode: '00000',
  city: 'votre ville',
};

/**
 * Une génération sans nouvelles au-delà de ce délai est considérée perdue (job disparu). Plus
 * long que le pire cas d'un job (3 appels, 2 tentatives BullMQ) : jamais deux en parallèle.
 */
const GENERATION_TIMEOUT_MS = 15 * 60_000;

/** Rédactions par utilisateur et par jour, tous sites confondus (comptes jetables). */
const USER_DAILY_GENERATIONS = 10;

/**
 * Générations qui comptent dans les quotas : celles qui ont appelé le modèle, ou peuvent
 * encore le faire. Un échec sans appel (file indisponible, IA non configurée) ne coûte rien.
 */
const BILLABLE: Prisma.AiGenerationWhereInput = { NOT: { status: 'FAILED', attempts: 0 } };

const SITE_SELECT = {
  id: true,
  status: true,
  slug: true,
  onboardingStep: true,
  onboarding: true,
} as const;

type OnboardingSite = Prisma.SiteGetPayload<{ select: typeof SITE_SELECT }>;

/**
 * Inscription en 6 étapes : réponses enregistrées étape par étape (`Site.onboarding`),
 * rédaction des textes par l'IA (worker), puis mise en ligne sur le sous-domaine gratuit.
 * `siteId` vient toujours du SiteAccessGuard ; toute écriture exige un site en ONBOARDING.
 *
 * Le worker n'écrit que la copie IA (`AiGeneration.output`) : le contenu du site est construit
 * ici, de façon déterministe, et publié par `SitePublisher` (mêmes règles que l'éditeur).
 */
@Injectable()
export class OnboardingService {
  private readonly logger = new Logger(OnboardingService.name);
  private readonly baseDomain: string;
  private readonly publicPort: number | undefined;
  private readonly freeLaunch: boolean;
  private readonly generationsPerSite: number;
  private readonly dailyGenerationLimit: number;
  private readonly mediaPublicUrl: string | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly publisher: SitePublisher,
    private readonly media: MediaService,
    private readonly sites: InternalSitesService,
    private readonly billing: BillingService,
    private readonly domains: DomainsService,
    @InjectQueue(QUEUES.ai) private readonly queue: Queue<GenerateCopyJob>,
    @Inject(REDIS) private readonly redis: Redis,
    config: ConfigService<ApiEnv, true>,
  ) {
    this.baseDomain = config.get('SITES_BASE_DOMAIN', { infer: true });
    // En local, les sites répondent sur <slug>.localhost:4300 (serveur de dev de apps/sites).
    this.publicPort =
      config.get('SITES_PUBLIC_PORT', { infer: true }) ??
      (this.baseDomain === 'localhost' ? 4300 : undefined);
    this.freeLaunch = config.get('ONBOARDING_FREE_LAUNCH', { infer: true });
    this.generationsPerSite = config.get('AI_GENERATIONS_PER_SITE', { infer: true });
    this.dailyGenerationLimit = config.get('AI_DAILY_GENERATION_LIMIT', { infer: true });
    this.mediaPublicUrl = config.get('S3_PUBLIC_URL', { infer: true });
  }

  /**
   * Étape Métier : crée le site en ONBOARDING, ou reprend celui en cours (un seul par
   * utilisateur : pas de sites à volonté, chacun avec son quota de générations).
   */
  async start(userId: string, request: StartOnboardingRequest): Promise<OnboardingResponse> {
    const trade = parseStep('trade', request);
    const siteId = await this.prisma.$transaction(async (tx) => {
      // Deux onglets qui démarrent en même temps ne créent pas deux sites.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`onboarding:${userId}`}))`;
      const member = await tx.siteMember.findFirst({
        where: { userId, role: 'OWNER', site: { status: 'ONBOARDING' } },
        select: { siteId: true },
      });
      // Même verrou que les étapes : une réponse enregistrée en parallèle n'est pas perdue.
      if (member) await lockSite(tx, member.siteId);
      const existing = member
        ? {
            site: await tx.site.findUniqueOrThrow({
              where: { id: member.siteId },
              select: SITE_SELECT,
            }),
          }
        : null;
      if (existing) {
        const answers = { ...readAnswers(existing.site), trade };
        await tx.site.update({
          where: { id: existing.site.id },
          data: {
            trade: trade.trade,
            onboarding: answers as Prisma.InputJsonValue,
            onboardingStep: Math.max(existing.site.onboardingStep, reachedStep(answers)),
          },
        });
        return existing.site.id;
      }
      const site = await tx.site.create({
        data: {
          name: tradeDefinition(trade.trade).label,
          // Provisoire, jamais relié à un domaine : le sous-domaine est choisi à l'étape Domaine.
          slug: `tmp-${crypto.randomUUID()}`,
          trade: trade.trade,
          status: 'ONBOARDING',
          onboardingStep: reachedStep({ trade }),
          onboarding: { trade } as Prisma.InputJsonValue,
          members: { create: { userId, role: 'OWNER' } },
        },
        select: { id: true },
      });
      return site.id;
    });
    return this.get(siteId);
  }

  async get(siteId: string): Promise<OnboardingResponse> {
    const site = await this.load(siteId);
    const answers = readAnswers(site);
    const businessName = answers.activity?.businessName;
    return {
      siteId: site.id,
      status: site.status,
      step: site.status === 'ONBOARDING' ? site.onboardingStep : 6,
      answers,
      suggestedSlug:
        answers.domain?.slug ??
        (businessName ? await this.freeSlug(businessName, answers.legal?.city) : null),
      baseDomain: this.baseDomain,
      freeLaunch: this.freeLaunch,
      billingEnabled: this.billing.enabled,
      uploadsEnabled: this.media.enabled,
    };
  }

  /** Enregistre la réponse d'une étape (validée), et avance l'étape atteinte. */
  async saveStep(
    siteId: string,
    key: OnboardingAnswerKey,
    body: unknown,
  ): Promise<OnboardingResponse> {
    const value = parseStep(key, body);
    if (key === 'style') {
      const logo = (value as NonNullable<OnboardingAnswers['style']>).logo;
      if (logo && !mediaHostMatcher(this.mediaPublicUrl, siteId)(logo.url)) {
        throw new BadRequestException(
          'Le logo ne vient pas de votre espace : envoyez-le de nouveau.',
        );
      }
    }
    if (key === 'domain') {
      const { slug, choice } = value as NonNullable<OnboardingAnswers['domain']>;
      if (!(await this.slugAvailable(slug, siteId))) throw slugTaken();
      if (choice) await this.domains.validateChoice(siteId, choice);
      // Paiement déjà ouvert : l'adresse réservée suit la nouvelle réponse (réservée à son tour).
      const reserved = await this.prisma.domain.count({
        where: { siteId, type: 'SUBDOMAIN', status: 'PENDING_VERIFICATION' },
      });
      if (reserved) await this.reserveSubdomain(siteId, slug);
    }

    await this.prisma.$transaction(async (tx) => {
      await lockSite(tx, siteId);
      const site = await tx.site.findUniqueOrThrow({ where: { id: siteId }, select: SITE_SELECT });
      assertOnboarding(site);
      const answers = { ...readAnswers(site), [key]: value };
      await tx.site.update({
        where: { id: siteId },
        data: {
          onboarding: answers as Prisma.InputJsonValue,
          onboardingStep: Math.max(site.onboardingStep, reachedStep(answers)),
          ...(key === 'trade' ? { trade: answers.trade?.trade } : {}),
          ...(key === 'activity' ? { name: answers.activity?.businessName } : {}),
        },
      });
    });
    return this.get(siteId);
  }

  async slugAvailability(slug: string): Promise<SlugAvailabilityResponse> {
    const normalized = slug.trim().toLowerCase();
    const reason = slugIssue(normalized);
    if (reason) return { slug: normalized, available: false, reason };
    const available = await this.slugAvailable(normalized);
    return {
      slug: normalized,
      available,
      reason: available ? null : 'Cette adresse est déjà prise.',
    };
  }

  // --- Génération des textes -----------------------------------------------------

  /** Demande la rédaction des textes (job `ai`) ; renvoie l'état courant si elle est en cours. */
  async requestGeneration(
    siteId: string,
    userId: string,
  ): Promise<AiGenerationResponse<SiteContent>> {
    const site = await this.load(siteId);
    assertOnboarding(site);
    const answers = readAnswers(site);
    if (!answers.trade || !answers.activity) {
      throw new BadRequestException('Complétez votre activité avant de lancer la rédaction.');
    }
    await this.expireLostGenerations(siteId);
    const active = await this.prisma.aiGeneration.findFirst({
      where: { siteId, status: { in: ['QUEUED', 'RUNNING'] } },
      select: { id: true },
    });
    if (active) return this.generation(siteId);

    const [forSite, today] = await Promise.all([
      this.prisma.aiGeneration.count({ where: { siteId, ...BILLABLE } }),
      // Exception assumée à la règle du filtre `siteId` : un simple compteur global (coupe-circuit
      // de coût), qui ne renvoie aucune donnée d'un autre site.
      this.prisma.aiGeneration.count({
        where: { createdAt: { gte: startOfUtcDay() }, ...BILLABLE },
      }),
    ]);
    if (
      forSite >= this.generationsPerSite ||
      today >= this.dailyGenerationLimit ||
      !(await this.withinUserQuota(userId))
    ) {
      throw new ConflictException({
        message:
          forSite >= this.generationsPerSite
            ? 'Vous avez utilisé toutes les rédactions automatiques. Vous pourrez modifier vos textes dans l’éditeur.'
            : 'La rédaction automatique est très demandée aujourd’hui. Continuez avec les textes proposés, vous pourrez les modifier ensuite.',
        code: ONBOARDING_ERRORS.generationLimit,
      });
    }

    let generationId: string;
    try {
      ({ id: generationId } = await this.prisma.aiGeneration.create({
        data: {
          siteId,
          input: aiCopyInput({
            trade: answers.trade,
            activity: answers.activity,
          }) as Prisma.InputJsonValue,
        },
        select: { id: true },
      }));
    } catch (error) {
      // Double clic : une génération vient d'être créée (index unique partiel).
      if (isUniqueViolation(error)) return this.generation(siteId);
      throw error;
    }
    try {
      await this.queue.add(
        AI_JOBS.generateCopy,
        { siteId, generationId },
        generateCopyOptions(generationId),
      );
    } catch (error) {
      this.logger.error(`Rédaction du site ${siteId} non planifiée : ${String(error)}`);
      await this.prisma.aiGeneration.updateMany({
        where: { id: generationId, siteId, status: 'QUEUED' },
        data: { status: 'FAILED', error: 'Mise en file impossible.', finishedAt: new Date() },
      });
    }
    return this.generation(siteId);
  }

  /** État de la dernière génération et aperçu du site (suivi par polling). */
  async generation(siteId: string): Promise<AiGenerationResponse<SiteContent>> {
    await this.expireLostGenerations(siteId);
    const [site, latest, count] = await Promise.all([
      this.load(siteId),
      this.prisma.aiGeneration.findFirst({
        where: { siteId },
        orderBy: { createdAt: 'desc' },
        select: { id: true, status: true, createdAt: true, input: true },
      }),
      this.prisma.aiGeneration.count({ where: { siteId, ...BILLABLE } }),
    ]);
    const answers = readAnswers(site);
    const copy = await this.currentCopy(siteId, answers);
    let content: SiteContent | null = null;
    if (answers.trade && answers.activity) {
      // Mentions légales pas encore saisies : aperçu avec des valeurs d'attente (jamais publié).
      content = buildContent(
        {
          trade: answers.trade,
          activity: answers.activity,
          legal: answers.legal ?? {
            ...PREVIEW_LEGAL,
            city: zoneCity(answers.activity.zone),
          },
          style: answers.style,
          model: answers.model,
        },
        copy,
        { stockBaseUrl: this.mediaPublicUrl },
      );
    }
    return {
      generation: latest
        ? {
            id: latest.id,
            status: latest.status,
            createdAt: latest.createdAt.toISOString(),
            stale: !isCurrentInput(latest.input, answers),
          }
        : null,
      content,
      usedFallback: !copy,
      recommendedStyle:
        answers.trade && answers.activity
          ? siteComposition(
              answers.trade.trade,
              answers.activity.emergency,
              copy?.composition,
              answers.model?.model,
            ).style
          : null,
      remaining: Math.max(0, this.generationsPerSite - count),
    };
  }

  // --- Mise en ligne ---------------------------------------------------------------

  /**
   * Publie le site sur son sous-domaine gratuit. Idempotente : un double clic, ou un rejeu
   * après la mise en ligne, renvoie l'état sans rien refaire.
   */
  async launch(siteId: string): Promise<OnboardingResponse> {
    const site = await this.load(siteId);
    if (site.status === 'ACTIVE') return this.get(siteId);
    assertOnboarding(site);
    // Paiement : un abonnement actif (webhook Stripe traité), sauf développement sans Stripe.
    if (!this.freeLaunch) {
      const subscription = await this.prisma.subscription.findUnique({
        where: { siteId },
        select: { status: true },
      });
      if (!subscription || !PAID_STATUSES.includes(subscription.status)) {
        throw new ConflictException({
          message: 'Le paiement de votre abonnement n’est pas encore confirmé.',
          code: ONBOARDING_ERRORS.paymentRequired,
        });
      }
    }
    const answers = completeAnswers(site);

    const copy = await this.currentCopy(siteId, answers);
    const built = buildContent(answers, copy, { stockBaseUrl: this.mediaPublicUrl });
    const { style, primaryColor, font } = answers.style;
    const content = this.publisher.validate(siteId, { content: built, primaryColor, style });
    // Adresse réservée au paiement (et non la réponse, modifiable ensuite) : c'est celle que
    // l'artisan a payée, garantie libre.
    const reserved = await this.prisma.domain.findFirst({
      where: { siteId, type: 'SUBDOMAIN', status: 'PENDING_VERIFICATION' },
      select: { hostname: true },
    });
    const hostname = reserved?.hostname ?? `${answers.domain.slug}.${this.baseDomain}`;
    const slug = hostname.slice(0, -(this.baseDomain.length + 1));

    let launched = false;
    try {
      await this.prisma.$transaction(async (tx) => {
        await lockSite(tx, siteId);
        const current = await tx.site.findUniqueOrThrow({
          where: { id: siteId },
          select: { status: true },
        });
        if (current.status === 'ACTIVE') return;
        launched = true;
        assertOnboarding(current);
        await tx.siteContent.deleteMany({ where: { siteId, status: 'DRAFT' } });
        await tx.site.update({
          where: { id: siteId },
          data: { slug, status: 'ACTIVE', onboardingStep: 6 },
        });
        await this.publisher.publishNew(tx, siteId, content, { primaryColor, style, font });
        // Sous-domaine réservé avant le paiement : il devient actif (sinon il est créé).
        await tx.domain.deleteMany({
          where: {
            siteId,
            type: 'SUBDOMAIN',
            status: 'PENDING_VERIFICATION',
            hostname: { not: hostname },
          },
        });
        const domain = await tx.domain.findUnique({
          where: { hostname },
          select: { id: true, siteId: true },
        });
        if (domain && domain.siteId !== siteId) throw slugTaken();
        if (domain) {
          await tx.domain.update({
            where: { id: domain.id },
            data: { status: 'ACTIVE', isPrimary: true, verifiedAt: new Date() },
          });
        } else {
          await tx.domain.create({
            data: {
              siteId,
              hostname,
              type: 'SUBDOMAIN',
              status: 'ACTIVE',
              isPrimary: true,
              verifiedAt: new Date(),
            },
          });
        }
      });
    } catch (error) {
      // Sous-domaine pris entre la vérification et la mise en ligne (rien n'est réservé avant).
      if (isUniqueViolation(error)) throw slugTaken();
      throw error;
    }
    // Le cache négatif de l'hôte (« inconnu ») est effacé avec les domaines du site.
    await this.publisher.invalidateCache(siteId, [hostname]);
    // Domaine choisi à l'étape Domaine : commandé après le paiement, ou relié (DNS vérifiés).
    if (launched && answers.domain.choice) {
      await this.domains.applyChoice(siteId, answers.domain.choice);
    }
    return this.get(siteId);
  }

  /**
   * Paiement de l'abonnement à la fin de l'inscription : réponses et adresse vérifiées, puis
   * adresse réservée (domaine en attente et slug du site) avant de partir chez Stripe. Un
   * paiement ne peut donc pas aboutir à un site impossible à mettre en ligne.
   */
  async checkout(siteId: string, email: string): Promise<CheckoutResponse> {
    const site = await this.load(siteId);
    assertOnboarding(site);
    if (!this.billing.enabled) {
      throw new ConflictException({
        message: 'Le paiement en ligne n’est pas encore disponible.',
        code: BILLING_ERRORS.disabled,
      });
    }
    const answers = completeAnswers(site);
    // Domaine choisi revérifié avant de payer (pris entre-temps, prix changé).
    if (answers.domain.choice) await this.domains.validateChoice(siteId, answers.domain.choice);
    await this.reserveSubdomain(siteId, answers.domain.slug);
    return this.billing.checkout(
      siteId,
      email,
      { plan: answers.plan.plan, interval: 'MONTH' },
      'onboarding',
    );
  }

  /** Réserve le sous-domaine du site (domaine en attente, slug), ou 409 s'il est pris. */
  private async reserveSubdomain(siteId: string, slug: string): Promise<void> {
    const hostname = `${slug}.${this.baseDomain}`;
    try {
      await this.prisma.$transaction(async (tx) => {
        await lockSite(tx, siteId);
        await releaseStaleReservation(tx, hostname, siteId);
        const taken = await tx.domain.findUnique({ where: { hostname }, select: { siteId: true } });
        if (taken && taken.siteId !== siteId) throw slugTaken();
        await tx.domain.deleteMany({
          where: {
            siteId,
            type: 'SUBDOMAIN',
            status: 'PENDING_VERIFICATION',
            hostname: { not: hostname },
          },
        });
        if (!taken) {
          await tx.domain.create({
            data: { siteId, hostname, type: 'SUBDOMAIN', status: 'PENDING_VERIFICATION' },
          });
        }
        await tx.site.update({ where: { id: siteId }, data: { slug } });
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw slugTaken();
      throw error;
    }
  }

  /**
   * Écran Succès : état réel. Le domaine est vérifié par la même résolution que celle des
   * sites (Host → site publié), le plan du site (`sitemap.xml`) en découle.
   */
  async checklist(siteId: string): Promise<LaunchChecklistResponse> {
    const site = await this.prisma.site.findUniqueOrThrow({
      where: { id: siteId },
      select: {
        status: true,
        publishedContentId: true,
        domains: { where: { type: 'SUBDOMAIN' }, select: { hostname: true, status: true } },
      },
    });
    if (site.status !== 'ACTIVE')
      throw new NotFoundException('Votre site n’est pas encore en ligne.');
    const domain = site.domains[0];
    const host = domain?.hostname ?? '';
    const https = this.baseDomain !== 'localhost';

    let served = false;
    let legal = false;
    let mediator = false;
    if (host) {
      try {
        const rendered = (await this.sites.byHost(host)) as SiteRenderResponse<SiteContent>;
        served = rendered.siteId === siteId;
        legal = rendered.content.sections.some((section) => section.type === 'legal');
        mediator = !!rendered.content.business.legal.mediator;
      } catch {
        served = false;
      }
    }
    const url = `${https ? 'https' : 'http'}://${host}${this.publicPort ? `:${this.publicPort}` : ''}`;
    const checks: LaunchCheck[] = [
      { key: 'published', done: !!site.publishedContentId, detail: null },
      { key: 'domain', done: served, detail: host },
      {
        key: 'ssl',
        // Sous-domaine couvert par le certificat générique du domaine Weboria (infrastructure).
        done: served && https,
        detail: https ? null : 'En local, sans HTTPS',
      },
      {
        key: 'legal',
        done: legal,
        // Médiateur de la consommation : obligatoire pour les particuliers, à ajouter ensuite.
        detail: legal && !mediator ? 'Médiateur à ajouter dans Mon site' : null,
      },
      { key: 'sitemap', done: served, detail: served ? `${url}/sitemap.xml` : null },
    ];
    return { url, host, checks };
  }

  // --- Interne -----------------------------------------------------------------------

  private async load(siteId: string): Promise<OnboardingSite> {
    return this.prisma.site.findUniqueOrThrow({ where: { id: siteId }, select: SITE_SELECT });
  }

  /** Copie de la dernière génération réussie, si elle correspond encore aux réponses. */
  private async currentCopy(siteId: string, answers: OnboardingAnswers): Promise<AiCopy | null> {
    const latest = await this.prisma.aiGeneration.findFirst({
      where: { siteId, status: 'SUCCEEDED' },
      orderBy: { createdAt: 'desc' },
      select: { input: true, output: true },
    });
    if (!latest || !isCurrentInput(latest.input, answers)) return null;
    const parsed = aiCopySchema.safeParse(latest.output);
    return parsed.success ? parsed.data : null;
  }

  /** Générations restées en file sans nouvelles (job perdu) : échouées, le front peut relancer. */
  private async expireLostGenerations(siteId: string): Promise<void> {
    await this.prisma.aiGeneration.updateMany({
      where: {
        siteId,
        status: { in: ['QUEUED', 'RUNNING'] },
        OR: [
          { startedAt: null, createdAt: { lt: new Date(Date.now() - GENERATION_TIMEOUT_MS) } },
          { startedAt: { lt: new Date(Date.now() - GENERATION_TIMEOUT_MS) } },
        ],
      },
      data: { status: 'FAILED', error: 'Délai dépassé.', finishedAt: new Date() },
    });
  }

  /**
   * Première adresse libre parmi le nom, le nom et la ville, puis le nom numéroté : l'étape
   * Domaine arrive toujours avec une proposition disponible.
   */
  private async freeSlug(businessName: string, city?: string): Promise<string | null> {
    const base = slugify(businessName).slice(0, 50).replace(/-+$/, '');
    if (!base) return null;
    const candidates = [
      base,
      ...(city ? [`${base}-${slugify(city)}`.slice(0, 63).replace(/-+$/, '')] : []),
      ...[2, 3, 4, 5].map((n) => `${base}-${n}`),
    ];
    for (const candidate of candidates) {
      if (!slugIssue(candidate) && (await this.slugAvailable(candidate))) return candidate;
    }
    return base;
  }

  /** Au plus USER_DAILY_GENERATIONS rédactions par utilisateur et par jour (compteur Redis). */
  private async withinUserQuota(userId: string): Promise<boolean> {
    const key = `ai-user:${userId}:${startOfUtcDay().toISOString().slice(0, 10)}`;
    const [[, count]] = (await this.redis
      .multi()
      .incr(key)
      .expire(key, 24 * 60 * 60, 'NX')
      .exec()) as [[Error | null, number], [Error | null, number]];
    return count <= USER_DAILY_GENERATIONS;
  }

  /** Sous-domaine libre : ni slug d'un autre site, ni domaine déjà enregistré. */
  private async slugAvailable(slug: string, siteId?: string): Promise<boolean> {
    const hostname = `${slug}.${this.baseDomain}`;
    const [site, domain] = await Promise.all([
      this.prisma.site.findUnique({ where: { slug }, select: { id: true } }),
      this.prisma.domain.findUnique({
        where: { hostname },
        select: { siteId: true, ...STALE_RESERVATION_SELECT },
      }),
    ]);
    // Réservation abandonnée (paiement jamais fait) : l'adresse est libre.
    if (domain && domain.siteId !== siteId && isStaleReservation(domain)) return true;
    return (!site || site.id === siteId) && (!domain || domain.siteId === siteId);
  }
}

/**
 * Contenu du site depuis les réponses : une réponse hors des bornes du contenu (valeur saisie
 * avant un changement de règle) donne une 400 lisible, jamais une 500.
 */
function buildContent(...args: Parameters<typeof buildOnboardingContent>): SiteContent {
  try {
    return buildOnboardingContent(...args);
  } catch (error) {
    if (error instanceof ZodError) {
      throw new BadRequestException(
        'Certaines réponses sont trop longues pour votre site. Vérifiez votre activité et vos mentions légales.',
      );
    }
    throw error;
  }
}

/** Ville d'une zone saisie en clair : « Orléans et 20 km autour » → « Orléans ». */
function zoneCity(zone: string): string {
  return (zone.split(/,| et | - |\(/)[0] ?? zone).trim().slice(0, 60) || 'votre ville';
}

/** Réservation d'adresse (paiement ouvert à l'inscription) libérée au bout de ce délai. */
const RESERVATION_TTL_MS = 24 * 60 * 60_000;

const STALE_RESERVATION_SELECT = {
  type: true,
  status: true,
  createdAt: true,
  site: { select: { status: true, subscription: { select: { status: true } } } },
} as const;

/**
 * Réservation abandonnée : sous-domaine en attente d'une inscription jamais payée, depuis
 * plus de 24 h. Évite qu'un paiement annulé bloque une adresse pour toujours.
 */
function isStaleReservation(domain: {
  type: string;
  status: string;
  createdAt: Date;
  site: { status: string; subscription: { status: SubscriptionStatus } | null };
}): boolean {
  return (
    domain.type === 'SUBDOMAIN' &&
    domain.status === 'PENDING_VERIFICATION' &&
    domain.site.status === 'ONBOARDING' &&
    !domain.site.subscription &&
    domain.createdAt.getTime() < Date.now() - RESERVATION_TTL_MS
  );
}

/** Libère la réservation abandonnée d'un autre site sur cet hôte (transaction en cours). */
async function releaseStaleReservation(
  tx: Prisma.TransactionClient,
  hostname: string,
  siteId: string,
): Promise<void> {
  const domain = await tx.domain.findUnique({
    where: { hostname },
    select: { id: true, siteId: true, ...STALE_RESERVATION_SELECT },
  });
  if (!domain || domain.siteId === siteId || !isStaleReservation(domain)) return;
  await tx.domain.delete({ where: { id: domain.id } });
  await tx.site.update({
    where: { id: domain.siteId },
    data: { slug: `tmp-${crypto.randomUUID()}` },
  });
}

/** Abonnement payé : la mise en ligne peut se faire. */
const PAID_STATUSES: readonly SubscriptionStatus[] = ['ACTIVE', 'TRIALING'];

/** Toutes les réponses de l'inscription, ou 400 avec les étapes à compléter. */
function completeAnswers(site: { onboarding: Prisma.JsonValue }): CompleteOnboarding {
  const answers = readAnswers(site);
  const parsed = completeOnboardingSchema.safeParse(answers);
  if (!parsed.success) {
    throw new BadRequestException({
      message: 'Des étapes sont incomplètes. Vérifiez vos réponses avant la mise en ligne.',
      issues: schemaIssues(completeOnboardingSchema, answers),
    });
  }
  const issue = slugIssue(parsed.data.domain.slug);
  if (issue) throw new BadRequestException(issue);
  // Modèle ou style Pro et Premium : la formule choisie doit le comprendre.
  const { style } = parsed.data.style;
  if (!styleAllowed(style, parsed.data.plan.plan)) {
    throw new BadRequestException(
      `Le style ${SITE_STYLE_LABELS[style]} demande la formule ${PLAN_DETAILS[stylePlan(style)].label}.`,
    );
  }
  return parsed.data;
}

/** Réponses enregistrées ; une valeur illisible (format changé) repart de zéro. */
function readAnswers(site: { onboarding: Prisma.JsonValue }): OnboardingAnswers {
  const parsed = onboardingAnswersSchema.safeParse(site.onboarding ?? {});
  return parsed.success ? parsed.data : {};
}

function parseStep<K extends OnboardingAnswerKey>(
  key: K,
  body: unknown,
): z.infer<(typeof ONBOARDING_STEP_SCHEMAS)[K]> {
  const schema: z.ZodType = ONBOARDING_STEP_SCHEMAS[key];
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new BadRequestException({
      message: 'Certaines réponses sont à corriger.',
      issues: schemaIssues(schema, body),
    });
  }
  return parsed.data as z.infer<(typeof ONBOARDING_STEP_SCHEMAS)[K]>;
}

function isCurrentInput(input: Prisma.JsonValue, answers: OnboardingAnswers): boolean {
  if (!answers.trade || !answers.activity) return false;
  return deepEqual(input, aiCopyInput({ trade: answers.trade, activity: answers.activity }));
}

function assertOnboarding(site: { status: string }): void {
  if (site.status !== 'ONBOARDING') {
    throw new ConflictException({
      message: 'Votre site est déjà en ligne.',
      code: ONBOARDING_ERRORS.alreadyLaunched,
    });
  }
}

function slugTaken(): ConflictException {
  return new ConflictException({
    message: 'Cette adresse vient d’être prise. Choisissez-en une autre.',
    code: ONBOARDING_ERRORS.slugTaken,
  });
}

function startOfUtcDay(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}
