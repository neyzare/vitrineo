import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, PrismaService } from '@vitrio/server-prisma';
import {
  type CreateLeadRequest,
  LEAD_STATUSES,
  type LeadBoardResponse,
  type LeadContactChannel,
  type LeadDetail,
  type LeadEventType,
  type LeadEventView,
  type LeadFilters,
  type LeadListItem,
  type LeadListResponse,
  type LeadStats,
  type LeadStatus,
  type LeadStatusCounts,
  type LeadSummaryResponse,
  LEADS_BOARD_COLUMN_LIMIT,
  type UpdateLeadRequest,
} from '@vitrio/shared-types';
import { parisDay, startOfParisDay } from '../common/time/paris-time';
import { type CsvLead, leadsToCsv } from './leads-csv';

/** Période du délai moyen de rappel. */
const CALLBACK_WINDOW_DAYS = 90;
/** Événements affichés au plus dans la fiche, les plus récents. */
const HISTORY_LIMIT = 100;
/** Garde-fou de l'export : au-delà, le fichier n'est plus exploitable dans un tableur. */
const EXPORT_LIMIT = 10_000;
/** Un statut atteint seulement après avoir parlé au prospect : marque le premier contact. */
const CONTACTED_STATUSES: readonly LeadStatus[] = ['QUOTE_SENT', 'WON'];

const CONTACT_EVENTS: Readonly<Record<LeadContactChannel, LeadEventType>> = {
  CALL: 'CALL_OUTBOUND',
  EMAIL: 'EMAIL_SENT',
  SMS: 'SMS_SENT',
};

const LIST_SELECT = {
  id: true,
  name: true,
  subject: true,
  phone: true,
  city: true,
  isUrgent: true,
  channel: true,
  trafficSource: true,
  status: true,
  amountCents: true,
  nextFollowUpAt: true,
  lostReason: true,
  receivedAt: true,
  statusChangedAt: true,
  _count: { select: { events: { where: { type: 'QUOTE_VIEWED' } } } },
} satisfies Prisma.LeadSelect;

type ListRow = Prisma.LeadGetPayload<{ select: typeof LIST_SELECT }>;

/** Ordre des cartes dans chaque colonne du kanban. */
const BOARD_ORDER: Readonly<Record<LeadStatus, Prisma.LeadOrderByWithRelationInput[]>> = {
  NEW: [{ receivedAt: 'desc' }],
  // Les relances les plus proches d'abord.
  TO_CALL: [{ nextFollowUpAt: { sort: 'asc', nulls: 'last' } }, { receivedAt: 'desc' }],
  QUOTE_SENT: [{ statusChangedAt: 'desc' }],
  WON: [{ statusChangedAt: 'desc' }],
  LOST: [{ statusChangedAt: 'desc' }],
};

/**
 * Prospects d'un site (mini-CRM). Chaque méthode reçoit le `siteId` vérifié par le
 * SiteAccessGuard et l'applique à toutes les requêtes, lectures comme écritures : un
 * identifiant de prospect d'un autre site donne 404.
 */
@Injectable()
export class LeadsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    siteId: string,
    filters: LeadFilters,
    page: number,
    pageSize: number,
  ): Promise<LeadListResponse> {
    const where = leadWhere(siteId, filters);
    const [rows, total] = await Promise.all([
      this.prisma.lead.findMany({
        where,
        orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: LIST_SELECT,
      }),
      this.prisma.lead.count({ where }),
    ]);
    return { items: rows.map(toListItem), total, page, pageSize };
  }

  /** Colonnes du kanban (le filtre de statut ne s'applique pas : chaque colonne en est un). */
  async board(siteId: string, filters: Omit<LeadFilters, 'status'>): Promise<LeadBoardResponse> {
    const [columns, counts] = await Promise.all([
      Promise.all(
        LEAD_STATUSES.map((status) =>
          this.prisma.lead.findMany({
            where: leadWhere(siteId, { ...filters, status }),
            orderBy: [...BOARD_ORDER[status], { id: 'desc' }],
            take: LEADS_BOARD_COLUMN_LIMIT,
            select: LIST_SELECT,
          }),
        ),
      ),
      this.statusCounts(siteId, filters),
    ]);
    return {
      columns: LEAD_STATUSES.map((status, index) => ({
        status,
        total: counts[status],
        items: (columns[index] ?? []).map(toListItem),
      })),
    };
  }

  async summary(
    siteId: string,
    filters: Omit<LeadFilters, 'status'>,
    now = new Date(),
  ): Promise<LeadSummaryResponse> {
    const [counts, stats] = await Promise.all([
      this.statusCounts(siteId, filters),
      this.stats(siteId, now),
    ]);
    return { counts, stats };
  }

  async detail(siteId: string, leadId: string): Promise<LeadDetail> {
    const lead = await this.prisma.lead.findUnique({
      where: { id_siteId: { id: leadId, siteId } },
      omit: { siteId: true, createdAt: true, updatedAt: true },
      include: {
        site: { select: { leadRetentionMonths: true } },
        events: {
          orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
          take: HISTORY_LIMIT,
          select: {
            id: true,
            type: true,
            data: true,
            occurredAt: true,
            author: { select: { firstName: true, lastName: true } },
          },
        },
      },
    });
    if (!lead) throw new NotFoundException();

    // Compté à part : l'historique affiché est tronqué, les ouvertures du devis ne le sont pas.
    const [viewCount, lastView] = await Promise.all([
      this.prisma.leadEvent.count({ where: { siteId, leadId, type: 'QUOTE_VIEWED' } }),
      this.prisma.leadEvent.findFirst({
        where: { siteId, leadId, type: 'QUOTE_VIEWED' },
        orderBy: { occurredAt: 'desc' },
        select: { occurredAt: true },
      }),
    ]);
    const { site, events, ...rest } = lead;
    return {
      ...rest,
      nextFollowUpAt: rest.nextFollowUpAt?.toISOString() ?? null,
      receivedAt: rest.receivedAt.toISOString(),
      firstContactAt: rest.firstContactAt?.toISOString() ?? null,
      statusChangedAt: rest.statusChangedAt.toISOString(),
      lastActivityAt: rest.lastActivityAt.toISOString(),
      events: events.map(
        (event) =>
          ({
            id: event.id,
            type: event.type,
            data: (event.data ?? null) as LeadEventView['data'],
            occurredAt: event.occurredAt.toISOString(),
            authorName: event.author ? `${event.author.firstName} ${event.author.lastName}` : null,
          }) as LeadEventView,
      ),
      quoteViews: {
        count: viewCount,
        lastAt: lastView?.occurredAt.toISOString() ?? null,
      },
      retentionMonths: site.leadRetentionMonths,
    };
  }

  /** Ajout manuel (appel reçu, bouche-à-oreille) : canal MANUAL, sans source de trafic. */
  async create(
    siteId: string,
    authorId: string,
    input: CreateLeadRequest,
    now = new Date(),
  ): Promise<LeadDetail> {
    const status = input.status ?? 'NEW';
    const lead = await this.prisma.$transaction(async (tx) => {
      const created = await tx.lead.create({
        data: {
          siteId,
          name: input.name,
          subject: input.subject,
          customerType: input.customerType ?? 'INDIVIDUAL',
          phone: input.phone || null,
          email: input.email || null,
          city: input.city || null,
          postalCode: input.postalCode || null,
          message: input.message || null,
          isUrgent: input.isUrgent ?? false,
          channel: 'MANUAL',
          status,
          receivedAt: now,
          statusChangedAt: now,
          lastActivityAt: now,
          firstContactAt: CONTACTED_STATUSES.includes(status) ? now : null,
        },
        select: { id: true },
      });
      await tx.leadEvent.create({
        data: { siteId, leadId: created.id, type: 'LEAD_RECEIVED', authorId, occurredAt: now },
      });
      return created;
    });
    return this.detail(siteId, lead.id);
  }

  /**
   * Mise à jour partielle. Un changement de statut ajoute un événement STATUS_CHANGED dans la
   * même transaction ; passer à « Devis envoyé » ou « Gagné » marque le premier contact. Seul
   * un changement de statut compte comme activité (point de départ de la purge RGPD) : une
   * retouche de note ou de montant ne prolonge pas la conservation.
   *
   * Deux changements de statut simultanés : l'écriture est conditionnée au statut lu, le second
   * reçoit 409 au lieu d'écrire un historique incohérent.
   */
  async update(
    siteId: string,
    authorId: string,
    leadId: string,
    input: UpdateLeadRequest,
    now = new Date(),
  ): Promise<LeadDetail> {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.lead.findUnique({
        where: { id_siteId: { id: leadId, siteId } },
        select: { status: true, firstContactAt: true },
      });
      if (!current) throw new NotFoundException();

      const data: Prisma.LeadUpdateManyMutationInput = {};
      if (input.amountCents !== undefined) data.amountCents = input.amountCents;
      if (input.nextFollowUpAt !== undefined) {
        data.nextFollowUpAt = input.nextFollowUpAt ? new Date(input.nextFollowUpAt) : null;
      }
      if (input.note !== undefined) data.note = input.note || null;
      if (input.lostReason !== undefined) data.lostReason = input.lostReason || null;

      const to =
        input.status !== undefined && input.status !== current.status ? input.status : null;
      if (to) {
        data.status = to;
        data.statusChangedAt = now;
        data.lastActivityAt = now;
        if (!current.firstContactAt && CONTACTED_STATUSES.includes(to)) data.firstContactAt = now;
        // Le motif de perte n'a plus de sens une fois le prospect repris.
        if (current.status === 'LOST' && input.lostReason === undefined) data.lostReason = null;
      }
      if (Object.keys(data).length === 0) return;

      const { count } = await tx.lead.updateMany({
        where: { id: leadId, siteId, status: current.status },
        data,
      });
      if (count === 0) {
        throw new ConflictException('Ce prospect vient d’être modifié. Rechargez la fiche.');
      }
      if (to) {
        await tx.leadEvent.create({
          data: {
            siteId,
            leadId,
            type: 'STATUS_CHANGED',
            data: { from: current.status, to },
            authorId,
            occurredAt: now,
          },
        });
      }
    });
    return this.detail(siteId, leadId);
  }

  /**
   * Trace une prise de contact lancée depuis la fiche (lien tel:, mailto:, sms:) : elle
   * alimente l'historique et le délai moyen de rappel.
   */
  async logContact(
    siteId: string,
    authorId: string,
    leadId: string,
    channel: LeadContactChannel,
    now = new Date(),
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const lead = await tx.lead.findUnique({
        where: { id_siteId: { id: leadId, siteId } },
        select: { firstContactAt: true },
      });
      if (!lead) throw new NotFoundException();
      await tx.lead.update({
        where: { id_siteId: { id: leadId, siteId } },
        data: { lastActivityAt: now, firstContactAt: lead.firstContactAt ?? now },
      });
      await tx.leadEvent.create({
        data: {
          siteId,
          leadId,
          type: CONTACT_EVENTS[channel],
          data: { via: 'dashboard' },
          authorId,
          occurredAt: now,
        },
      });
    });
  }

  /** Suppression définitive (RGPD) : l'historique part avec le prospect (cascade). */
  async remove(siteId: string, leadId: string): Promise<void> {
    const { count } = await this.prisma.lead.deleteMany({ where: { id: leadId, siteId } });
    if (count === 0) throw new NotFoundException();
  }

  async exportCsv(siteId: string, filters: LeadFilters): Promise<string> {
    const leads: CsvLead[] = await this.prisma.lead.findMany({
      where: leadWhere(siteId, filters),
      orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }],
      take: EXPORT_LIMIT,
      select: {
        receivedAt: true,
        name: true,
        customerType: true,
        phone: true,
        email: true,
        city: true,
        postalCode: true,
        subject: true,
        message: true,
        isUrgent: true,
        channel: true,
        trafficSource: true,
        searchQuery: true,
        status: true,
        amountCents: true,
        nextFollowUpAt: true,
        lostReason: true,
        note: true,
      },
    });
    return leadsToCsv(leads);
  }

  private async statusCounts(
    siteId: string,
    filters: Omit<LeadFilters, 'status'>,
  ): Promise<LeadStatusCounts> {
    const groups = await this.prisma.lead.groupBy({
      by: ['status'],
      where: leadWhere(siteId, filters),
      _count: { _all: true },
    });
    const counts = Object.fromEntries(
      LEAD_STATUSES.map((status) => [status, 0]),
    ) as LeadStatusCounts;
    counts.ALL = 0;
    for (const group of groups) {
      counts[group.status] = group._count._all;
      counts.ALL += group._count._all;
    }
    return counts;
  }

  private async stats(siteId: string, now: Date): Promise<LeadStats> {
    const monthStart = startOfParisDay(`${parisDay(now).slice(0, 8)}01`);
    const callbackFrom = new Date(now.getTime() - CALLBACK_WINDOW_DAYS * 86_400_000);

    const [openQuotes, won, total, wonThisMonth, callback] = await Promise.all([
      this.prisma.lead.aggregate({
        where: { siteId, status: 'QUOTE_SENT' },
        _sum: { amountCents: true },
      }),
      this.prisma.lead.count({ where: { siteId, status: 'WON' } }),
      this.prisma.lead.count({ where: { siteId } }),
      this.prisma.lead.aggregate({
        where: { siteId, status: 'WON', statusChangedAt: { gte: monthStart } },
        _sum: { amountCents: true },
      }),
      // Les ajouts manuels sont exclus : saisis après coup, leur délai ne veut rien dire.
      this.prisma.$queryRaw<{ minutes: number | null }[]>(Prisma.sql`
        SELECT (AVG(EXTRACT(EPOCH FROM ("firstContactAt" - "receivedAt"))) / 60)::float8 AS "minutes"
        FROM "Lead"
        WHERE "siteId" = ${siteId}::uuid
          AND "channel" <> 'MANUAL'
          AND "firstContactAt" IS NOT NULL
          AND "receivedAt" >= ${callbackFrom}
      `),
    ]);

    const minutes = callback[0]?.minutes;
    return {
      openQuotesCents: openQuotes._sum.amountCents ?? 0,
      conversionRate: total === 0 ? 0 : Math.round((won / total) * 100),
      averageCallbackMinutes:
        minutes === null || minutes === undefined ? null : Math.round(minutes),
      wonThisMonthCents: wonThisMonth._sum.amountCents ?? 0,
    };
  }
}

/** Filtre Prisma d'une liste de prospects, toujours restreint au site. */
export function leadWhere(siteId: string, filters: LeadFilters): Prisma.LeadWhereInput {
  const q = filters.q?.trim();
  return {
    siteId,
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.source ? { trafficSource: filters.source } : {}),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { subject: { contains: q, mode: 'insensitive' } },
            { phone: { contains: q } },
            { email: { contains: q, mode: 'insensitive' } },
            { city: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
}

function toListItem(row: ListRow): LeadListItem {
  const { _count, ...lead } = row;
  return {
    ...lead,
    nextFollowUpAt: lead.nextFollowUpAt?.toISOString() ?? null,
    receivedAt: lead.receivedAt.toISOString(),
    statusChangedAt: lead.statusChangedAt.toISOString(),
    quoteViews: _count.events,
  };
}
