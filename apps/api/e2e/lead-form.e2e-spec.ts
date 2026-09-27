import { getQueueToken } from '@nestjs/bullmq';
import { QUEUES } from '@vitrio/server-queues';
import { DEV_INTERNAL_API_TOKEN, INTERNAL_TOKEN_HEADER } from '@vitrio/shared-types';
import { plumberModernContent, SITE_CONTENT_VERSION } from '@vitrio/site-schema';
import type { Queue } from 'bullmq';
import { createE2eApp, createSite, createUser, type E2eApp, uniqueEmail } from './support';

describe('Formulaire des sites et clics (e2e)', () => {
  let e2e: E2eApp;
  let siteId: string;
  let otherSiteId: string;
  const suffix = `${Date.now()}`;
  const hostA = `form-a-${suffix}.fr`;
  const hostB = `form-b-${suffix}.fr`;
  let ipCounter = 0;
  const nextIp = () => `203.0.113.${(ipCounter += 1)}`;

  async function publishedSite(host: string): Promise<string> {
    const owner = await createUser(e2e.prisma, uniqueEmail('form'), 'un-mot-de-passe');
    const { id } = await createSite(e2e.prisma, owner.id, `Formulaire ${host}`);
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
        publishedAt: new Date(),
      },
    });
    await e2e.prisma.site.update({ where: { id }, data: { publishedContentId: version.id } });
    return id;
  }

  const form = (overrides: Record<string, unknown> = {}) => ({
    host: hostA,
    clientIp: nextIp(),
    name: 'Sophie Lambert',
    phone: '06 45 78 12 90',
    email: 'sophie@example.fr',
    city: 'Orléans',
    subject: 'Dépannage et fuites',
    message: 'Fuite sous l’évier, besoin rapide.',
    isUrgent: true,
    landingPath: '/',
    referrer: 'https://www.google.com/maps/place/x',
    pagesViewed: ['/', '/mentions-legales'],
    ...overrides,
  });

  const post = (path: string, body: object, token: string | null = DEV_INTERNAL_API_TOKEN) => {
    const request = e2e.http().post(`/api/internal/sites/${path}`).send(body);
    return token === null ? request : request.set(INTERNAL_TOKEN_HEADER, token);
  };

  beforeAll(async () => {
    e2e = await createE2eApp();
    siteId = await publishedSite(hostA);
    otherSiteId = await publishedSite(hostB);
  });

  afterAll(async () => {
    await e2e.app.close();
  });

  it('crée le prospect du site du Host, avec sa source, et met en file la notification', async () => {
    // Pas d'en-tête Origin : appel de service à service, protégé par le jeton.
    await post('leads', form()).expect(204);

    const lead = await e2e.prisma.lead.findFirstOrThrow({
      where: { siteId, name: 'Sophie Lambert' },
      include: { events: true },
    });
    expect(lead).toMatchObject({
      channel: 'QUOTE_FORM',
      status: 'NEW',
      isUrgent: true,
      trafficSource: 'GOOGLE_MAPS',
      landingPath: '/',
      pagesViewed: ['/', '/mentions-legales'],
      email: 'sophie@example.fr',
    });
    expect(lead.events.map((event) => event.type)).toEqual(['LEAD_RECEIVED']);
    expect(await e2e.prisma.lead.count({ where: { siteId: otherSiteId } })).toBe(0);

    const queue = e2e.app.get<Queue>(getQueueToken(QUEUES.notifications));
    const job = await queue.getJob(`lead-received-${lead.id}`);
    expect(job?.data).toEqual({ siteId, leadId: lead.id });
  });

  it('ignore un siteId glissé dans le corps et refuse les champs inconnus', async () => {
    await post('leads', form({ siteId: otherSiteId })).expect(400);
  });

  it('exige le jeton interne', async () => {
    await post('leads', form(), null).expect(401);
    await post(
      'events',
      { host: hostA, clientIp: nextIp(), type: 'CALL_CLICK', path: '/' },
      null,
    ).expect(401);
  });

  it('refuse un hôte inconnu et des champs invalides', async () => {
    await post('leads', form({ host: `inconnu-${suffix}.fr` })).expect(404);
    await post('leads', form({ phone: 'abc' })).expect(400);
    await post('leads', form({ message: '' })).expect(400);
    await post('leads', form({ message: 'x'.repeat(2001) })).expect(400);
    await post('leads', form({ pagesViewed: ['https://ailleurs.fr/'] })).expect(400);
  });

  it('limite le nombre de demandes par IP', async () => {
    const clientIp = nextIp();
    for (let i = 0; i < 5; i++) {
      await post('leads', form({ clientIp, name: `Rafale ${i}` })).expect(204);
    }
    await post('leads', form({ clientIp, name: 'Rafale 6' })).expect(429);
    // Une autre IP n'est pas bloquée.
    await post('leads', form({ name: 'Autre visiteur' })).expect(204);
  });

  it('enregistre un clic sur « Appeler » sur le bon site', async () => {
    await post('events', {
      host: hostB,
      clientIp: nextIp(),
      type: 'CALL_CLICK',
      path: '/',
      referrer: 'https://www.google.fr/',
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148',
    }).expect(204);
    const event = await e2e.prisma.analyticsEvent.findFirstOrThrow({
      where: { siteId: otherSiteId },
    });
    expect(event).toMatchObject({
      type: 'CALL_CLICK',
      path: '/',
      trafficSource: 'GOOGLE_SEARCH',
      device: 'MOBILE',
    });
  });
});
