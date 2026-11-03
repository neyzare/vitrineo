import { createHash } from 'node:crypto';
import {
  type AppointmentsResponse,
  DEV_INTERNAL_API_TOKEN,
  INTERNAL_TOKEN_HEADER,
  type InternalAvailabilityResponse,
} from '@weboria/shared-types';
import {
  type AppointmentSettings,
  DEFAULT_APPOINTMENT_SETTINGS,
  plumberModernContent,
  SITE_CONTENT_VERSION,
} from '@weboria/site-schema';
import {
  createE2eApp,
  createSite,
  createUser,
  type E2eApp,
  login,
  ORIGIN,
  uniqueEmail,
} from './support';

const PASSWORD = 'un-mot-de-passe';

/** Tous les jours de 8 h à 20 h, sans prévenance : des créneaux libres quel que soit le jour. */
const OPEN: AppointmentSettings = {
  ...DEFAULT_APPOINTMENT_SETTINGS,
  enabled: true,
  noticeHours: 0,
  horizonDays: 7,
  hours: [
    {
      days: ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'],
      opens: '08:00',
      closes: '20:00',
    },
  ],
};

describe('Prise de rendez-vous, Premium (e2e)', () => {
  let e2e: E2eApp;
  let ipCounter = 0;
  const nextIp = () => `198.51.100.${(ipCounter += 1)}`;

  beforeAll(async () => {
    e2e = await createE2eApp();
  });

  afterAll(async () => {
    await e2e.app.close();
  });

  /** Site publié sur son domaine, avec la formule donnée et, si fourni, ses réglages. */
  async function seedSite(plan: 'pro' | 'premium', settings?: AppointmentSettings) {
    const email = uniqueEmail(`rdv-${plan}`);
    const user = await createUser(e2e.prisma, email, PASSWORD);
    const { id } = await createSite(e2e.prisma, user.id, `Rdv ${plan}`);
    const host = `rdv-${plan}-${id.slice(-8)}.fr`;
    await e2e.prisma.site.update({ where: { id }, data: { onboarding: { plan: { plan } } } });
    await e2e.prisma.domain.create({
      data: { siteId: id, hostname: host, type: 'CUSTOM', status: 'ACTIVE', isPrimary: true },
    });
    const content = plumberModernContent({
      business: {
        name: 'Test',
        phone: '02 38 12 34 56',
        address: { street: '1 rue', postalCode: '45000', city: 'Orléans' },
        hours: [],
        legal: { legalName: 'Test', legalForm: 'EI', siret: '12345678900012', director: 'Test' },
      },
      cities: ['Orléans'],
    });
    const version = await e2e.prisma.siteContent.create({
      data: {
        siteId: id,
        version: 1,
        status: 'PUBLISHED',
        schemaVersion: SITE_CONTENT_VERSION,
        data: content as object,
        primaryColor: '#0b3b33',
        style: 'MODERN',
        publishedAt: new Date(),
      },
    });
    await e2e.prisma.site.update({ where: { id }, data: { publishedContentId: version.id } });
    if (settings) {
      await e2e.prisma.appointmentSettings.create({ data: { siteId: id, ...settings } });
    }
    return { siteId: id, host, cookie: await login(e2e, email, PASSWORD) };
  }

  const internal = () => ({
    get: (path: string) =>
      e2e
        .http()
        .get(`/api/internal/sites/${path}`)
        .set(INTERNAL_TOKEN_HEADER, DEV_INTERNAL_API_TOKEN),
    post: (path: string, body: object) =>
      e2e
        .http()
        .post(`/api/internal/sites/${path}`)
        .set(INTERNAL_TOKEN_HEADER, DEV_INTERNAL_API_TOKEN)
        .send(body),
  });

  const booking = (host: string, day: string, time: string, service = 'Dépannage et fuites') => ({
    host,
    clientIp: nextIp(),
    service,
    day,
    time,
    name: 'Sophie Lambert',
    phone: '06 45 78 12 90',
    email: 'sophie@example.fr',
  });

  it('réserve un créneau : prospect créé, créneau retiré, double réservation refusée', async () => {
    const { siteId, host, cookie } = await seedSite('premium', OPEN);
    const render = await internal().get(`by-host?host=${host}`).expect(200);
    expect(render.body).toMatchObject({ appointments: true });

    const availability = (
      await internal()
        .get(`appointments/availability?host=${host}&clientIp=${nextIp()}`)
        .expect(200)
    ).body as InternalAvailabilityResponse;
    expect(availability.services).toContain('Dépannage et fuites');
    const slot = availability.days[1];
    const time = slot?.times[0];
    if (!slot || !time) throw new Error('aucun créneau');

    await internal()
      .post('appointments', booking(host, slot.day, time))
      .expect(204);
    // Même créneau : refusé (verrou du site et contrôle des chevauchements).
    const again = await internal()
      .post('appointments', booking(host, slot.day, time))
      .expect(409);
    expect(again.body.message).toContain('créneau');
    // Prestation inconnue et créneau hors des plages : refusés.
    await internal()
      .post('appointments', booking(host, slot.day, time, 'Inconnue'))
      .expect(409);
    await internal()
      .post('appointments', booking(host, slot.day, '03:00'))
      .expect(409);

    const after = (
      await internal()
        .get(`appointments/availability?host=${host}&clientIp=${nextIp()}`)
        .expect(200)
    ).body as InternalAvailabilityResponse;
    expect(after.days.find((day) => day.day === slot.day)?.times).not.toContain(time);

    const appointment = await e2e.prisma.appointment.findFirstOrThrow({
      where: { siteId },
      select: { id: true, status: true, lead: { select: { channel: true, email: true } } },
    });
    expect(appointment).toMatchObject({
      status: 'CONFIRMED',
      lead: { channel: 'APPOINTMENT', email: 'sophie@example.fr' },
    });

    // Dashboard : le rendez-vous à venir, puis annulation par le professionnel.
    const overview = (
      await e2e.http().get(`/api/sites/${siteId}/appointments`).set('Cookie', cookie).expect(200)
    ).body as AppointmentsResponse<AppointmentSettings>;
    expect(overview.upcoming).toHaveLength(1);
    expect(overview.upcoming[0]?.customer.name).toBe('Sophie Lambert');
    await e2e
      .http()
      .post(`/api/sites/${siteId}/appointments/${appointment.id}/cancel`)
      .set('Cookie', cookie)
      .set('Origin', ORIGIN)
      .expect(204);
    const freed = (
      await internal()
        .get(`appointments/availability?host=${host}&clientIp=${nextIp()}`)
        .expect(200)
    ).body as InternalAvailabilityResponse;
    expect(freed.days.find((day) => day.day === slot.day)?.times).toContain(time);
  });

  it('limite les rendez-vous à venir par adresse e-mail (agenda impossible à remplir)', async () => {
    const { host } = await seedSite('premium', OPEN);
    const { days } = (
      await internal()
        .get(`appointments/availability?host=${host}&clientIp=${nextIp()}`)
        .expect(200)
    ).body as InternalAvailabilityResponse;
    const slots = days.flatMap((day) => day.times.map((time) => ({ day: day.day, time })));
    for (const slot of slots.slice(0, 3)) {
      await internal()
        .post('appointments', booking(host, slot.day, slot.time))
        .expect(204);
    }
    const fourth = slots[3];
    if (!fourth) throw new Error('créneaux insuffisants');
    const refused = await internal()
      .post('appointments', booking(host, fourth.day, fourth.time))
      .expect(409);
    expect(refused.body.message).toContain('plusieurs rendez-vous');
  });

  it('annule par le lien de l’e-mail, seulement sur le site qui l’a émis', async () => {
    const { siteId, host } = await seedSite('premium', OPEN);
    const other = await seedSite('premium', OPEN);
    const { days } = (
      await internal()
        .get(`appointments/availability?host=${host}&clientIp=${nextIp()}`)
        .expect(200)
    ).body as InternalAvailabilityResponse;
    const slot = days[2];
    if (!slot?.times[0]) throw new Error('aucun créneau');
    await internal()
      .post('appointments', booking(host, slot.day, slot.times[0]))
      .expect(204);
    // Jeton normalement tiré par le worker à l'envoi de la confirmation.
    const token = 'jeton-de-test-assez-long-pour-etre-valide';
    await e2e.prisma.appointment.updateMany({
      where: { siteId },
      data: { cancelTokenHash: createHash('sha256').update(token).digest('hex') },
    });
    await internal().get(`appointments/by-token?host=${other.host}&token=${token}`).expect(404);
    const found = await internal()
      .get(`appointments/by-token?host=${host}&token=${token}`)
      .expect(200);
    expect(found.body).toMatchObject({ day: slot.day, time: slot.times[0], status: 'CONFIRMED' });
    await internal().post('appointments/cancel', { host, token }).expect(204);
    const cancelled = await e2e.prisma.appointment.findFirstOrThrow({ where: { siteId } });
    expect(cancelled).toMatchObject({ status: 'CANCELLED', cancelledBy: 'CUSTOMER' });
  });

  it('Pro ou réservation fermée : ni réglages, ni page de réservation', async () => {
    const pro = await seedSite('pro', OPEN);
    const refused = await e2e
      .http()
      .get(`/api/sites/${pro.siteId}/appointments`)
      .set('Cookie', pro.cookie)
      .expect(403);
    expect(refused.body).toMatchObject({ code: 'PLAN_REQUIRED', plan: 'premium' });
    await internal()
      .get(`appointments/availability?host=${pro.host}&clientIp=${nextIp()}`)
      .expect(404);

    const closed = await seedSite('premium');
    await internal()
      .get(`appointments/availability?host=${closed.host}&clientIp=${nextIp()}`)
      .expect(404);
    // Réglages : une durée hors liste est refusée, une ouverture sans plage aussi.
    const put = (body: object) =>
      e2e
        .http()
        .put(`/api/sites/${closed.siteId}/appointments/settings`)
        .set('Cookie', closed.cookie)
        .set('Origin', ORIGIN)
        .send(body);
    await put({ ...OPEN, durationMinutes: 37 }).expect(400);
    await put({ ...OPEN, hours: [] }).expect(400);
    await put(OPEN).expect(200);
    // Ouverture : le cache du site est invalidé, la page de réservation répond.
    await internal()
      .get(`appointments/availability?host=${closed.host}&clientIp=${nextIp()}`)
      .expect(200);
  });
});
