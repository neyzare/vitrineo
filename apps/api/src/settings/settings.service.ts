import { Injectable } from '@nestjs/common';
import { PrismaService } from '@weboria/server-prisma';
import {
  type AuthUser,
  type DataExportItem,
  DEFAULT_NOTIFICATION_PREFERENCES,
  type NotificationPreferences,
  type SiteSettingsResponse,
} from '@weboria/shared-types';
import type { UpdateProfileDto, UpdateSiteSettingsDto } from './settings.dto';

const PREFERENCES_SELECT = {
  emailOnLead: true,
  smsOnUrgentLead: true,
  pushOnLead: true,
  followUpReminder: true,
  followUpDelayMinutes: true,
  weeklyDigest: true,
  monthlyReport: true,
  adHocAdvice: true,
} as const;

/** Onglets Notifications et Données (préférences, conservation) et profil du compte. */
@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  /** `siteId` vient du SiteAccessGuard. */
  async get(siteId: string): Promise<SiteSettingsResponse> {
    const site = await this.prisma.site.findUniqueOrThrow({
      where: { id: siteId },
      select: {
        name: true,
        leadRetentionMonths: true,
        notificationSettings: { select: PREFERENCES_SELECT },
        dataExports: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { id: true, status: true, size: true, createdAt: true, expiresAt: true },
        },
      },
    });
    const lastExport = site.dataExports[0];
    return {
      notifications: { ...DEFAULT_NOTIFICATION_PREFERENCES, ...site.notificationSettings },
      leadRetentionMonths: site.leadRetentionMonths,
      siteName: site.name,
      lastExport: lastExport ? toExportItem(lastExport) : null,
    };
  }

  /** Enregistrement partiel : seuls les champs envoyés changent. */
  async update(siteId: string, dto: UpdateSiteSettingsDto): Promise<SiteSettingsResponse> {
    const preferences: Partial<NotificationPreferences> = { ...dto.notifications };
    await this.prisma.$transaction(async (tx) => {
      if (Object.keys(preferences).length) {
        await tx.notificationSettings.upsert({
          where: { siteId },
          create: { siteId, ...preferences },
          update: preferences,
        });
      }
      if (dto.leadRetentionMonths !== undefined) {
        await tx.site.update({
          where: { id: siteId },
          data: { leadRetentionMonths: dto.leadRetentionMonths },
        });
      }
    });
    return this.get(siteId);
  }

  async updateProfile(userId: string, dto: UpdateProfileDto): Promise<AuthUser> {
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { firstName: dto.firstName, lastName: dto.lastName, phone: dto.phone },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        passwordHash: true,
        emailVerifiedAt: true,
      },
    });
    const { passwordHash, emailVerifiedAt, ...profile } = user;
    return {
      ...profile,
      hasPassword: passwordHash !== null,
      emailVerified: emailVerifiedAt !== null,
    };
  }
}

export function toExportItem(row: {
  id: string;
  status: DataExportItem['status'];
  size: number | null;
  createdAt: Date;
  expiresAt: Date | null;
}): DataExportItem {
  return {
    id: row.id,
    status: row.status,
    size: row.size,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt?.toISOString() ?? null,
  };
}
