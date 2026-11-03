import { NOTIFICATION_SENT_KEYS } from '@weboria/server-queues';
import { LeadNotificationsService } from './lead-notifications.service';

function setup(options: {
  isUrgent?: boolean;
  settings?: Record<string, unknown> | null;
  status?: string;
  firstContactAt?: Date | null;
  sent?: string[];
  smsError?: Error;
  ownerPhone?: string | null;
  plan?: 'essentiel' | 'pro';
}) {
  const lead = {
    id: 'lead-1',
    name: 'Sophie Lambert',
    phone: '06 45 78 12 90',
    email: null,
    city: 'Orléans',
    subject: 'Fuite',
    message: 'Fuite sous l’évier',
    isUrgent: options.isUrgent ?? false,
    trafficSource: 'DIRECT',
    searchQuery: null,
    receivedAt: new Date(),
    status: options.status ?? 'NEW',
    firstContactAt: options.firstContactAt ?? null,
    site: {
      status: 'ACTIVE',
      onboarding: null,
      subscription: { plan: options.plan ?? 'pro', status: 'ACTIVE' },
      notificationSettings: options.settings ?? null,
      domains: [{ hostname: 'plomberie-martin.fr', isPrimary: true, type: 'CUSTOM' }],
      members: [
        {
          user: {
            email: 'julien@plomberie-martin.fr',
            phone: options.ownerPhone === undefined ? '06 39 98 00 00' : options.ownerPhone,
          },
        },
      ],
    },
  };
  const sent = new Set(options.sent ?? []);
  const prisma = {
    lead: {
      findUnique: vi.fn().mockResolvedValue(lead),
      findMany: vi.fn().mockResolvedValue([{ id: 'lead-9', siteId: 'site-1' }]),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const mailer = { send: vi.fn().mockResolvedValue(undefined) };
  const sms = {
    send: options.smsError
      ? vi.fn().mockRejectedValue(options.smsError)
      : vi.fn().mockResolvedValue(undefined),
  };
  const redis = {
    exists: vi.fn(async (key: string) => (sent.has(key) ? 1 : 0)),
    set: vi.fn(async (key: string) => {
      sent.add(key);
      return 'OK';
    }),
  };
  const queue = { add: vi.fn().mockResolvedValue(undefined) };
  const config = { get: () => 'http://localhost:4200' };
  const service = new LeadNotificationsService(
    prisma as never,
    mailer as never,
    sms,
    redis as never,
    queue as never,
    config as never,
  );
  return { service, mailer, sms, queue, sent, prisma };
}

const job = { siteId: 'site-1', leadId: 'lead-1' };

describe('LeadNotificationsService', () => {
  it('envoie l’e-mail et programme la relance avec les réglages par défaut', async () => {
    const { service, mailer, sms, queue } = setup({});
    await service.leadReceived(job);
    expect(mailer.send).toHaveBeenCalledTimes(1);
    expect(mailer.send.mock.calls[0]?.[0]).toMatchObject({ to: 'julien@plomberie-martin.fr' });
    expect(sms.send).not.toHaveBeenCalled();
    expect(queue.add).toHaveBeenCalledWith(
      'lead-follow-up',
      job,
      expect.objectContaining({
        jobId: 'lead-follow-up-lead-1',
        delay: 120 * 60_000,
        attempts: 5,
        removeOnComplete: true,
      }),
    );
  });

  it('n’écrit qu’aux propriétaires dont l’adresse est confirmée', async () => {
    const { service, prisma } = setup({});
    await service.leadReceived(job);
    expect(JSON.stringify(prisma.lead.findUnique.mock.calls[0]?.[0])).toContain(
      '"where":{"role":"OWNER","user":{"emailVerifiedAt":{"not":null}}}',
    );
  });

  it('marque la demande notifiée une fois les envois faits', async () => {
    const { service, prisma } = setup({});
    await service.leadReceived(job);
    expect(prisma.lead.updateMany).toHaveBeenCalledWith({
      where: { id: 'lead-1', siteId: expect.any(String), notifiedAt: null },
      data: { notifiedAt: expect.any(Date) },
    });
  });

  it('remet en file les demandes restées sans notification (devis et rendez-vous)', async () => {
    const { service, prisma, queue } = setup({});
    const now = new Date('2026-10-11T12:00:00Z');
    expect(await service.recoverMissed(now)).toBe(1);
    const where = prisma.lead.findMany.mock.calls[0]?.[0]?.where;
    expect(where).toMatchObject({
      notifiedAt: null,
      channel: { in: ['QUOTE_FORM', 'APPOINTMENT'] },
      receivedAt: { lt: new Date('2026-10-11T11:55:00Z'), gt: new Date('2026-10-10T12:00:00Z') },
    });
    expect(queue.add).toHaveBeenCalledWith(
      'lead-received',
      { siteId: 'site-1', leadId: 'lead-9' },
      expect.objectContaining({ jobId: 'lead-received-lead-9' }),
    );
  });

  it('respecte les réglages : pas d’e-mail, SMS si urgent, délai choisi, pas de relance', async () => {
    const urgent = setup({
      isUrgent: true,
      settings: {
        emailOnLead: false,
        smsOnUrgentLead: true,
        smsPhone: '07 11 22 33 44',
        followUpReminder: false,
      },
    });
    await urgent.service.leadReceived(job);
    expect(urgent.mailer.send).not.toHaveBeenCalled();
    expect(urgent.sms.send).toHaveBeenCalledWith(
      '07 11 22 33 44',
      expect.stringContaining('Sophie Lambert'),
    );
    expect(urgent.queue.add).not.toHaveBeenCalled();

    const notUrgent = setup({ settings: { smsOnUrgentLead: true } });
    await notUrgent.service.leadReceived(job);
    expect(notUrgent.sms.send).not.toHaveBeenCalled();
  });

  it('n’envoie pas de SMS avec la formule Essentiel (alertes SMS réservées à Pro)', async () => {
    const essentiel = setup({
      isUrgent: true,
      plan: 'essentiel',
      settings: { smsOnUrgentLead: true, smsPhone: '07 11 22 33 44' },
    });
    await essentiel.service.leadReceived(job);
    expect(essentiel.sms.send).not.toHaveBeenCalled();
    expect(essentiel.mailer.send).toHaveBeenCalled();
  });

  it('ne renvoie pas un e-mail déjà parti quand le job est rejoué', async () => {
    const { service, mailer } = setup({
      sent: [NOTIFICATION_SENT_KEYS.leadEmail('lead-1:julien@plomberie-martin.fr')],
    });
    await service.leadReceived(job);
    expect(mailer.send).not.toHaveBeenCalled();
  });

  it('un SMS en panne n’empêche ni l’e-mail ni la relance, puis le job est rejoué', async () => {
    const { service, mailer, queue, sent } = setup({
      isUrgent: true,
      settings: { smsOnUrgentLead: true },
      smsError: new Error('Brevo indisponible'),
    });
    await expect(service.leadReceived(job)).rejects.toThrow(/Notification incomplète/);
    expect(queue.add).toHaveBeenCalled();
    expect(mailer.send).toHaveBeenCalledTimes(1);
    // L'e-mail est marqué envoyé : la nouvelle tentative ne renverra que le SMS.
    expect(sent.has(NOTIFICATION_SENT_KEYS.leadEmail('lead-1:julien@plomberie-martin.fr'))).toBe(
      true,
    );
    expect(sent.has(NOTIFICATION_SENT_KEYS.leadSms('lead-1'))).toBe(false);
  });

  it('ignore sans erreur un SMS sans numéro exploitable', async () => {
    const { service, sms } = setup({
      isUrgent: true,
      settings: { smsOnUrgentLead: true },
      ownerPhone: null,
    });
    await expect(service.leadReceived(job)).resolves.toBeUndefined();
    expect(sms.send).not.toHaveBeenCalled();
  });

  it('relance seulement une demande toujours sans réponse', async () => {
    const pending = setup({});
    await pending.service.followUp(job);
    expect(pending.mailer.send.mock.calls[0]?.[0].subject).toContain(
      'attend votre réponse depuis 2 heures',
    );

    for (const handled of [setup({ status: 'TO_CALL' }), setup({ firstContactAt: new Date() })]) {
      await handled.service.followUp(job);
      expect(handled.mailer.send).not.toHaveBeenCalled();
    }
  });
});
