import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '@weboria/server-prisma';
import type { InternalLeadRequest } from '@weboria/shared-types';
import type { ApiEnv } from '../config/env';
import type { InternalSitesService } from './internal-sites.service';
import type { SiteRateLimiter } from './rate-limiter';
import type { SiteAnalyticsService } from './site-analytics.service';
import { SiteLeadsService } from './site-leads.service';
import type { TurnstileService } from './turnstile.service';

const REQUEST = {
  host: 'plomberie-martin.fr',
  clientIp: '203.0.113.7',
  turnstileToken: 't',
  name: 'Marie Lefèvre',
  phone: '06 12 34 56 78',
  subject: 'Fuite',
  message: 'Fuite sous l’évier',
  isUrgent: false,
} as InternalLeadRequest;

function setup(notifyAllowed: boolean) {
  const tx = {
    lead: { create: vi.fn().mockResolvedValue({ id: 'lead-1' }) },
    leadEvent: { create: vi.fn().mockResolvedValue({}) },
  };
  const prisma = { $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)) };
  const limiter = {
    hit: vi.fn().mockResolvedValue(undefined),
    allow: vi.fn().mockResolvedValue(notifyAllowed),
    ipKey: () => 'ip',
  };
  const notifications = { add: vi.fn().mockResolvedValue({}) };
  const service = new SiteLeadsService(
    prisma as unknown as PrismaService,
    {
      byHost: vi.fn().mockResolvedValue({ siteId: 's1', canonicalHost: REQUEST.host }),
    } as unknown as InternalSitesService,
    limiter as unknown as SiteRateLimiter,
    { verify: vi.fn().mockResolvedValue(undefined) } as unknown as TurnstileService,
    { formSubmitted: vi.fn() } as unknown as SiteAnalyticsService,
    notifications as never,
    { get: () => 5 } as unknown as ConfigService<ApiEnv, true>,
  );
  return { service, tx, notifications };
}

describe('SiteLeadsService', () => {
  it('notifie une demande dans le quota du site', async () => {
    const { service, tx, notifications } = setup(true);
    await service.createLead(REQUEST);
    expect(tx.lead.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ notifiedAt: null }) }),
    );
    expect(notifications.add).toHaveBeenCalledOnce();
  });

  it('enregistre sans e-mail une demande au-delà du quota, sans couper le formulaire', async () => {
    const { service, tx, notifications } = setup(false);
    await service.createLead(REQUEST);
    expect(tx.lead.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ notifiedAt: expect.any(Date) }) }),
    );
    expect(notifications.add).not.toHaveBeenCalled();
  });
});
