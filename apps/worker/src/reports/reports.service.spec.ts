import type { PrismaService } from '@vitrio/server-prisma';
import type { Queue } from 'bullmq';
import { AiUnavailableError, type CopyReply, CopyWriter } from '../ai/copy-writer';
import { AdviceDetectionService } from './advice-detection.service';
import { MonthlyReportService } from './monthly-report.service';
import { ReviewReplyService, templateReply } from './review-reply.service';

vi.mock('./report-data', async (importActual) => ({
  ...(await importActual<typeof import('./report-data')>()),
  collectReportData: vi.fn(async () => ({
    monthLabel: 'septembre 2026',
    previousMonthLabel: 'août 2026',
    trade: 'Plombier',
    city: 'Orléans',
    sections: ['hero', 'services'],
    services: [],
    metrics: {
      leads: 14,
      leadsPrevious: 11,
      callClicks: 23,
      callClicksPrevious: 20,
      visits: 1284,
      visitsPrevious: 1190,
      averagePosition: 7.4,
      averagePositionPrevious: 8.6,
      wonLeads: 3,
      averageResponseMinutes: 120,
    },
    sources: {},
    mobileShare: 70,
    topPages: [],
    topQueries: [],
    newQueries: [],
    leads: { total: 14, byStatus: {}, urgent: 0, wonAmountEuros: 0 },
    responseByWeekday: {},
    reviews: { total: 0, averageRating: null, unanswered: 0 },
  })),
}));

const SITE_ID = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
const DAY = 86_400_000;

const VALID = {
  headline: 'Votre meilleur mois depuis l’ouverture',
  summary: '14 demandes et 23 appels depuis le site ce mois-ci.',
  highlights: ['La page Chauffe-eau attire des visites.'],
  advices: ['a', 'b', 'c'].map((letter) => ({
    key: `conseil-${letter}`,
    title: `Conseil ${letter} à suivre`,
    body: 'Une explication assez longue pour être valide.',
    expectedEffect: 'Plus de demandes',
    impact: 'MEDIUM',
    action: { type: 'OPEN_SCREEN', screen: 'prospects' },
  })),
};

class FakeWriter extends CopyWriter {
  modelFor(): string {
    return 'claude-test';
  }
  readonly calls: unknown[] = [];
  constructor(private readonly replies: (string | Error)[]) {
    super();
  }
  async write(request: unknown): Promise<CopyReply> {
    this.calls.push(request);
    const next = this.replies.shift() ?? new AiUnavailableError('fin');
    if (next instanceof Error) throw next;
    return {
      text: next,
      model: 'claude-test',
      inputTokens: 100,
      outputTokens: 50,
      costMicroUsd: 0,
    };
  }
}

function reportSetup(options: { existing?: object | null; plan?: string } = {}) {
  const db = {
    site: {
      findUnique: vi.fn().mockResolvedValue({
        status: 'ACTIVE',
        onboarding: {},
        subscription: { plan: options.plan ?? 'pro', status: 'ACTIVE' },
        publishedContent: { data: {} },
        notificationSettings: { monthlyReport: true },
      }),
    },
    monthlyReport: {
      findUnique: vi.fn().mockResolvedValue(options.existing ?? null),
      create: vi.fn().mockResolvedValue({ id: 'report-1' }),
      delete: vi.fn(),
    },
    advice: {
      findMany: vi.fn().mockResolvedValue([]),
      createMany: vi.fn(async ({ data }: { data: unknown[] }) => ({ count: data.length })),
      deleteMany: vi.fn(),
      updateMany: vi.fn(),
    },
    review: { findFirst: vi.fn().mockResolvedValue(null) },
    $queryRaw: vi.fn().mockResolvedValue([]),
  };
  const prisma = { ...db, $transaction: vi.fn(async (fn: (tx: typeof db) => unknown) => fn(db)) };
  const notifications = { add: vi.fn().mockResolvedValue({}) };
  return { db, prisma, notifications };
}

function service(writer: CopyWriter, setup: ReturnType<typeof reportSetup>) {
  return new MonthlyReportService(
    setup.prisma as unknown as PrismaService,
    writer,
    true,
    setup.notifications as unknown as Queue,
  );
}

const job = { siteId: SITE_ID, month: '2026-09-01' };

describe('MonthlyReportService', () => {
  it('enregistre le rapport rédigé par l’IA et ses 3 conseils, puis demande l’e-mail', async () => {
    const setup = reportSetup();
    await service(new FakeWriter([JSON.stringify(VALID)]), setup).generate(job);
    expect(setup.db.monthlyReport.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          headline: VALID.headline,
          model: 'claude-test',
          metrics: expect.objectContaining({ leads: 14 }),
        }),
      }),
    );
    expect(setup.db.advice.createMany.mock.calls[0]?.[0].data).toHaveLength(3);
    expect(setup.notifications.add).toHaveBeenCalledWith(
      'monthly-report',
      { siteId: SITE_ID, reportId: 'report-1' },
      { jobId: 'monthly-report-report-1' },
    );
  });

  it('renvoie les erreurs au modèle, qui corrige', async () => {
    const setup = reportSetup();
    const invalid = { ...VALID, summary: 'Appelez le 06 12 34 56 78 pour plus d’infos.' };
    const writer = new FakeWriter([JSON.stringify(invalid), JSON.stringify(VALID)]);
    await service(writer, setup).generate(job);
    expect(writer.calls).toHaveLength(2);
    const second = writer.calls[1] as { messages: { content: string }[] };
    expect(second.messages.at(-1)?.content).toContain('Aucune adresse e-mail');
    expect(setup.db.monthlyReport.create.mock.calls[0]?.[0].data.model).toBe('claude-test');
  });

  it('passe au rapport par règles sans IA, et après 3 réponses invalides', async () => {
    const setup = reportSetup();
    await service(new FakeWriter([new AiUnavailableError('clé absente')]), setup).generate(job);
    expect(setup.db.monthlyReport.create.mock.calls[0]?.[0].data).toMatchObject({
      model: null,
      headline: 'Plus de demandes qu’en août',
    });
    const invalid = reportSetup();
    await service(new FakeWriter(['{}', '{}', '{}']), invalid).generate(job);
    expect(invalid.db.monthlyReport.create.mock.calls[0]?.[0].data.model).toBeNull();
  });

  it('relance le job sur une panne passagère, sauf à la dernière tentative', async () => {
    const setup = reportSetup();
    await expect(
      service(new FakeWriter([new Error('réseau')]), setup).generate(job, false),
    ).rejects.toThrow('réseau');
    await service(new FakeWriter([new Error('réseau')]), setup).generate(job, true);
    expect(setup.db.monthlyReport.create).toHaveBeenCalledTimes(1);
  });

  it('un rapport par mois : rien sans lancement à la main, ni pour une formule sans conseils', async () => {
    const existing = reportSetup({ existing: { id: 'old', sentAt: new Date() } });
    await service(new FakeWriter([JSON.stringify(VALID)]), existing).generate(job);
    expect(existing.db.monthlyReport.create).not.toHaveBeenCalled();

    const essentiel = reportSetup({ plan: 'essentiel' });
    await service(new FakeWriter([JSON.stringify(VALID)]), essentiel).generate(job);
    expect(essentiel.db.monthlyReport.create).not.toHaveBeenCalled();
  });

  it('lancé à la main : remplace le rapport, sans renvoyer un e-mail déjà parti', async () => {
    const setup = reportSetup({ existing: { id: 'old', sentAt: new Date() } });
    setup.db.monthlyReport.findUnique.mockResolvedValue({ id: 'old', sentAt: new Date() });
    await service(new FakeWriter([JSON.stringify(VALID)]), setup).generate({ ...job, force: true });
    expect(setup.db.monthlyReport.delete).toHaveBeenCalledWith({ where: { id: 'old' } });
    expect(setup.db.monthlyReport.create).toHaveBeenCalled();
    expect(setup.notifications.add).not.toHaveBeenCalled();
  });

  it('lancé deux fois à la main : l’e-mail d’un rapport déjà envoyé ne repart jamais', async () => {
    const sentAt = new Date('2026-10-01T06:00:00Z');
    const setup = reportSetup({ existing: { id: 'old', sentAt } });
    await service(new FakeWriter([JSON.stringify(VALID)]), setup).generate({ ...job, force: true });
    expect(setup.db.monthlyReport.create.mock.calls[0]?.[0].data.sentAt).toBe(sentAt);
    expect(setup.notifications.add).not.toHaveBeenCalled();
  });

  it('ne transmet à l’IA aucune donnée nominative', async () => {
    const setup = reportSetup();
    const writer = new FakeWriter([JSON.stringify(VALID)]);
    await service(writer, setup).generate(job);
    const prompt = JSON.stringify(writer.calls[0]);
    expect(prompt).not.toMatch(/@|\+33|06 \d\d/);
  });
});

describe('AdviceDetectionService', () => {
  function detectionSetup(options: {
    reviews?: { id: string }[];
    leads?: { receivedAt: Date; firstContactAt: Date }[];
    pending?: object[];
  }) {
    const prisma = {
      site: {
        findUnique: vi.fn().mockResolvedValue({
          status: 'ACTIVE',
          onboarding: {},
          subscription: { plan: 'pro', status: 'ACTIVE' },
          publishedContent: { data: { business: { name: 'Plomberie' } } },
          notificationSettings: { adHocAdvice: true },
        }),
      },
      advice: {
        findMany: vi.fn().mockResolvedValue(options.pending ?? []),
        createMany: vi.fn(async ({ data }: { data: unknown[] }) => ({ count: data.length })),
      },
      searchQueryStat: { groupBy: vi.fn().mockResolvedValue([]) },
      review: { findMany: vi.fn().mockResolvedValue(options.reviews ?? []) },
      lead: { findMany: vi.fn().mockResolvedValue(options.leads ?? []) },
    };
    return {
      prisma,
      detection: new AdviceDetectionService(prisma as unknown as PrismaService, true),
    };
  }
  const now = new Date('2026-09-28T07:00:00Z');
  const lead = (daysAgo: number, delayMinutes: number) => {
    const receivedAt = new Date(now.getTime() - daysAgo * DAY);
    return { receivedAt, firstContactAt: new Date(receivedAt.getTime() + delayMinutes * 60_000) };
  };

  it('signale des avis sans réponse et un délai de rappel qui se dégrade', async () => {
    const { detection, prisma } = detectionSetup({
      reviews: [{ id: 'r2' }, { id: 'r1' }],
      leads: [lead(2, 300), lead(5, 280), lead(9, 320), lead(30, 60), lead(40, 90)],
    });
    await expect(detection.detect({ siteId: SITE_ID }, now)).resolves.toBe(2);
    const created = prisma.advice.createMany.mock.calls[0]?.[0].data as {
      key: string;
      title: string;
    }[];
    expect(created.map((advice) => advice.key)).toEqual([
      'reply-reviews-r2',
      'callback-delay-2026-09',
    ]);
    expect(created[0]?.title).toBe('Répondez à vos 2 derniers avis Google');
  });

  it('ne double pas un conseil du même genre encore à faire', async () => {
    const { detection, prisma } = detectionSetup({
      reviews: [{ id: 'r2' }],
      pending: [{ key: 'old', status: 'TODO', action: { type: 'REPLY_REVIEWS' } }],
    });
    await expect(detection.detect({ siteId: SITE_ID }, now)).resolves.toBe(0);
    expect(prisma.advice.createMany).not.toHaveBeenCalled();
  });
});

describe('ReviewReplyService', () => {
  function reviewSetup(writer: CopyWriter) {
    const prisma = {
      review: {
        findFirst: vi.fn().mockResolvedValue({
          rating: 4,
          comment: 'Bon travail, un peu de retard.',
          reply: null,
          site: { name: 'Plomberie Martin', trade: 'plombier' },
        }),
        updateMany: vi.fn(),
      },
    };
    return { prisma, service: new ReviewReplyService(prisma as unknown as PrismaService, writer) };
  }

  it('enregistre le brouillon de l’IA, sans le nom de l’auteur dans la demande', async () => {
    const reply =
      'Merci pour votre retour, nous sommes ravis du résultat et désolés pour le retard. Plomberie Martin';
    const writer = new FakeWriter([JSON.stringify({ reply })]);
    const { prisma, service: replies } = reviewSetup(writer);
    await replies.draft({ siteId: SITE_ID, reviewId: 'r1' });
    expect(prisma.review.updateMany).toHaveBeenCalledWith({
      where: { id: 'r1', siteId: SITE_ID, reply: null },
      data: { replyDraft: reply, replyDraftedAt: expect.any(Date) },
    });
    expect(prisma.review.findFirst.mock.calls[0]?.[0].select).not.toHaveProperty('authorName');
  });

  it('propose une réponse type sans IA, ou si le brouillon contient une coordonnée', async () => {
    const { prisma, service: replies } = reviewSetup(
      new FakeWriter([
        JSON.stringify({ reply: 'Merci ! Appelez-nous au 06 12 34 56 78 pour la suite.' }),
      ]),
    );
    await replies.draft({ siteId: SITE_ID, reviewId: 'r1' });
    expect(prisma.review.updateMany.mock.calls[0]?.[0].data.replyDraft).toBe(
      templateReply(4, 'Plomberie Martin'),
    );
  });
});
