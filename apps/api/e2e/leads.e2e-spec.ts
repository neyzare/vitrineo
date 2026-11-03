import type {
  LeadBoardResponse,
  LeadDetail,
  LeadListResponse,
  LeadSummaryResponse,
} from '@weboria/shared-types';
import {
  createE2eApp,
  createSite,
  createUser,
  type E2eApp,
  login,
  ORIGIN,
  uniqueEmail,
} from './support';

describe('Prospects (e2e)', () => {
  let e2e: E2eApp;
  let siteA: string;
  let siteB: string;
  let ownerA: string;
  let ownerB: string;
  /** Prospect de B : ne doit jamais être visible ni modifiable depuis A. */
  let leadB: string;

  beforeAll(async () => {
    e2e = await createE2eApp();
    const password = 'un-mot-de-passe';
    const [emailA, emailB] = [uniqueEmail('crm-a'), uniqueEmail('crm-b')];
    const userA = await createUser(e2e.prisma, emailA, password);
    const userB = await createUser(e2e.prisma, emailB, password);
    siteA = (await createSite(e2e.prisma, userA.id, 'Prospects A')).id;
    siteB = (await createSite(e2e.prisma, userB.id, 'Prospects B')).id;

    const now = Date.now();
    const hours = (h: number) => new Date(now - h * 3_600_000);
    await e2e.prisma.lead.createMany({
      data: [
        {
          siteId: siteA,
          name: 'Sophie Lambert',
          subject: 'Fuite sous l’évier',
          phone: '06 11 22 33 44',
          channel: 'QUOTE_FORM',
          trafficSource: 'GOOGLE_SEARCH',
          status: 'NEW',
          receivedAt: hours(2),
        },
        {
          siteId: siteA,
          name: 'Karim Benali',
          subject: 'Chauffe-eau 200 L',
          channel: 'CONTACT_FORM',
          trafficSource: 'GOOGLE_MAPS',
          status: 'NEW',
          receivedAt: hours(5),
        },
        {
          siteId: siteA,
          name: 'Nathalie Roy',
          subject: 'Rénovation salle d’eau',
          channel: 'QUOTE_FORM',
          trafficSource: 'GOOGLE_SEARCH',
          status: 'QUOTE_SENT',
          amountCents: 480_000,
          receivedAt: hours(50),
          firstContactAt: hours(48),
        },
        {
          siteId: siteA,
          name: 'Hugo Bernard',
          subject: '=HYPERLINK("http://pirate")',
          channel: 'PHONE_CALL',
          trafficSource: 'DIRECT',
          status: 'WON',
          amountCents: 18_000,
          receivedAt: hours(100),
          firstContactAt: hours(99),
        },
      ],
    });
    leadB = (
      await e2e.prisma.lead.create({
        data: {
          siteId: siteB,
          name: 'Client de B',
          subject: 'Coupe et couleur',
          channel: 'CONTACT_FORM',
          status: 'NEW',
        },
        select: { id: true },
      })
    ).id;

    ownerA = await login(e2e, emailA, password);
    ownerB = await login(e2e, emailB, password);
  });

  afterAll(async () => {
    await e2e.app.close();
  });

  const url = (site: string, path = '') => `/api/sites/${site}/leads${path}`;

  async function firstLeadId(name: string): Promise<string> {
    const lead = await e2e.prisma.lead.findFirstOrThrow({
      where: { siteId: siteA, name },
      select: { id: true },
    });
    return lead.id;
  }

  describe('lecture', () => {
    it('liste les prospects du site, du plus récent au plus ancien', async () => {
      const response = await e2e.http().get(url(siteA)).set('Cookie', ownerA).expect(200);
      const body = response.body as LeadListResponse;
      expect(body.total).toBe(4);
      expect(body.items.map((lead) => lead.name)).toEqual([
        'Sophie Lambert',
        'Karim Benali',
        'Nathalie Roy',
        'Hugo Bernard',
      ]);
    });

    it('filtre par statut, source et recherche, et pagine', async () => {
      const byStatus = await e2e
        .http()
        .get(url(siteA))
        .query({ status: 'NEW' })
        .set('Cookie', ownerA)
        .expect(200);
      expect((byStatus.body as LeadListResponse).total).toBe(2);

      const bySource = await e2e
        .http()
        .get(url(siteA))
        .query({ source: 'GOOGLE_MAPS' })
        .set('Cookie', ownerA)
        .expect(200);
      expect((bySource.body as LeadListResponse).items.map((lead) => lead.name)).toEqual([
        'Karim Benali',
      ]);

      const bySearch = await e2e
        .http()
        .get(url(siteA))
        .query({ q: 'salle d’eau' })
        .set('Cookie', ownerA)
        .expect(200);
      expect((bySearch.body as LeadListResponse).items.map((lead) => lead.name)).toEqual([
        'Nathalie Roy',
      ]);

      const page2 = await e2e
        .http()
        .get(url(siteA))
        .query({ page: 2, pageSize: 3 })
        .set('Cookie', ownerA)
        .expect(200);
      expect((page2.body as LeadListResponse).items.map((lead) => lead.name)).toEqual([
        'Hugo Bernard',
      ]);
    });

    it('refuse des filtres invalides', async () => {
      await e2e.http().get(url(siteA)).query({ status: 'DROP' }).set('Cookie', ownerA).expect(400);
      await e2e.http().get(url(siteA)).query({ pageSize: 1000 }).set('Cookie', ownerA).expect(400);
    });

    it('range le kanban par statut, avec les totaux', async () => {
      const response = await e2e.http().get(url(siteA, '/board')).set('Cookie', ownerA).expect(200);
      const columns = (response.body as LeadBoardResponse).columns;
      expect(columns.map((column) => [column.status, column.total])).toEqual([
        ['NEW', 2],
        ['TO_CALL', 0],
        ['QUOTE_SENT', 1],
        ['WON', 1],
        ['LOST', 0],
      ]);
    });

    it('donne les compteurs et les indicateurs', async () => {
      const response = await e2e
        .http()
        .get(url(siteA, '/summary'))
        .set('Cookie', ownerA)
        .expect(200);
      const { counts, stats } = response.body as LeadSummaryResponse;
      expect(counts).toEqual({ ALL: 4, NEW: 2, TO_CALL: 0, QUOTE_SENT: 1, WON: 1, LOST: 0 });
      expect(stats.openQuotesCents).toBe(480_000);
      expect(stats.conversionRate).toBe(25);
      // (2 h + 1 h) / 2 = 90 minutes
      expect(stats.averageCallbackMinutes).toBe(90);
    });

    it('exporte en CSV, formules neutralisées', async () => {
      const response = await e2e
        .http()
        .get(url(siteA, '/export.csv'))
        .query({ status: 'WON' })
        .set('Cookie', ownerA)
        .expect(200);
      expect(response.headers['content-type']).toContain('text/csv');
      expect(response.headers['content-disposition']).toMatch(
        /^attachment; filename="prospects-\d{4}-\d{2}-\d{2}\.csv"$/,
      );
      const lines = response.text.split('\r\n');
      expect(lines).toHaveLength(3);
      expect(lines[1]).toContain('"\'=HYPERLINK(""http://pirate"")"');
    });
  });

  describe('écriture', () => {
    it('crée un prospect manuel avec son événement de réception', async () => {
      const response = await e2e
        .http()
        .post(url(siteA))
        .set('Origin', ORIGIN)
        .set('Cookie', ownerA)
        .send({ name: '  Léa Fontaine ', subject: 'WC qui fuit', phone: '06 00 00 00 00' })
        .expect(201);
      const lead = response.body as LeadDetail;
      expect(lead).toMatchObject({ name: 'Léa Fontaine', channel: 'MANUAL', status: 'NEW' });
      expect(lead.events.map((event) => event.type)).toEqual(['LEAD_RECEIVED']);
      expect(lead.events[0]?.authorName).toBe('Test E2E');
      expect(lead).not.toHaveProperty('siteId');
    });

    it('refuse une création incomplète ou avec des champs inconnus', async () => {
      await e2e
        .http()
        .post(url(siteA))
        .set('Origin', ORIGIN)
        .set('Cookie', ownerA)
        .send({ name: 'Sans demande' })
        .expect(400);
      await e2e
        .http()
        .post(url(siteA))
        .set('Origin', ORIGIN)
        .set('Cookie', ownerA)
        .send({ name: 'X', subject: 'Y', siteId: siteB })
        .expect(400);
    });

    it('change le statut, trace l’événement et marque le premier contact', async () => {
      const id = await firstLeadId('Sophie Lambert');
      const response = await e2e
        .http()
        .patch(url(siteA, `/${id}`))
        .set('Origin', ORIGIN)
        .set('Cookie', ownerA)
        .send({ status: 'QUOTE_SENT', amountCents: 145_000 })
        .expect(200);
      const lead = response.body as LeadDetail;
      expect(lead.status).toBe('QUOTE_SENT');
      expect(lead.amountCents).toBe(145_000);
      expect(lead.firstContactAt).not.toBeNull();
      expect(lead.events[0]).toMatchObject({
        type: 'STATUS_CHANGED',
        data: { from: 'NEW', to: 'QUOTE_SENT' },
      });
    });

    it('enregistre la note et la relance, et les efface avec null', async () => {
      const id = await firstLeadId('Karim Benali');
      const followUp = '2026-10-01T08:00:00.000Z';
      const saved = await e2e
        .http()
        .patch(url(siteA, `/${id}`))
        .set('Origin', ORIGIN)
        .set('Cookie', ownerA)
        .send({ note: 'Rappeler après 18h', nextFollowUpAt: followUp })
        .expect(200);
      expect(saved.body).toMatchObject({ note: 'Rappeler après 18h', nextFollowUpAt: followUp });
      // Pas d'événement pour une note : seul le statut en crée.
      expect((saved.body as LeadDetail).events).toHaveLength(0);

      const cleared = await e2e
        .http()
        .patch(url(siteA, `/${id}`))
        .set('Origin', ORIGIN)
        .set('Cookie', ownerA)
        .send({ note: null, nextFollowUpAt: null })
        .expect(200);
      expect(cleared.body).toMatchObject({ note: null, nextFollowUpAt: null });
    });

    it('refuse un statut nul ou un montant négatif', async () => {
      const id = await firstLeadId('Karim Benali');
      for (const body of [{ status: null }, { amountCents: -1 }, { amountCents: 1.5 }]) {
        await e2e
          .http()
          .patch(url(siteA, `/${id}`))
          .set('Origin', ORIGIN)
          .set('Cookie', ownerA)
          .send(body)
          .expect(400);
      }
    });

    it('refuse une mise à jour vide', async () => {
      const id = await firstLeadId('Karim Benali');
      await e2e
        .http()
        .patch(url(siteA, `/${id}`))
        .set('Origin', ORIGIN)
        .set('Cookie', ownerA)
        .send({})
        .expect(400);
    });

    it('ne prolonge la conservation que sur un changement de statut', async () => {
      const id = await firstLeadId('Nathalie Roy');
      const before = await e2e.prisma.lead.findUniqueOrThrow({ where: { id } });
      await e2e
        .http()
        .patch(url(siteA, `/${id}`))
        .set('Origin', ORIGIN)
        .set('Cookie', ownerA)
        .send({ note: 'Retouche' })
        .expect(200);
      const after = await e2e.prisma.lead.findUniqueOrThrow({ where: { id } });
      expect(after.lastActivityAt).toEqual(before.lastActivityAt);
    });

    it('refuse un changement de statut concurrent (409)', async () => {
      const id = await firstLeadId('Nathalie Roy');
      const responses = await Promise.all(
        (['WON', 'LOST'] as const).map((status) =>
          e2e
            .http()
            .patch(url(siteA, `/${id}`))
            .set('Origin', ORIGIN)
            .set('Cookie', ownerA)
            .send({ status }),
        ),
      );
      const codes = responses.map((response) => response.status).sort();
      // Selon l'ordre d'arrivée : les deux passent l'un après l'autre, ou le second reçoit 409.
      expect([
        [200, 200],
        [200, 409],
      ]).toContainEqual(codes);
      const events = await e2e.prisma.leadEvent.findMany({
        where: { leadId: id, type: 'STATUS_CHANGED' },
        orderBy: { occurredAt: 'asc' },
      });
      // Chaque événement part du statut réellement en place : l'historique reste cohérent.
      const transitions = events.map((event) => event.data as { from: string; to: string });
      transitions.slice(1).forEach((transition, index) => {
        expect(transition.from).toBe(transitions[index]?.to);
      });
    });

    it('trace une prise de contact depuis la fiche', async () => {
      const id = await firstLeadId('Karim Benali');
      await e2e
        .http()
        .post(url(siteA, `/${id}/contacts`))
        .set('Origin', ORIGIN)
        .set('Cookie', ownerA)
        .send({ channel: 'SMS' })
        .expect(204);
      const detail = await e2e
        .http()
        .get(url(siteA, `/${id}`))
        .set('Cookie', ownerA)
        .expect(200);
      expect((detail.body as LeadDetail).events[0]).toMatchObject({
        type: 'SMS_SENT',
        data: { via: 'dashboard' },
      });
      expect((detail.body as LeadDetail).firstContactAt).not.toBeNull();
    });

    it('supprime un prospect et son historique', async () => {
      const id = await firstLeadId('Léa Fontaine');
      await e2e
        .http()
        .delete(url(siteA, `/${id}`))
        .set('Origin', ORIGIN)
        .set('Cookie', ownerA)
        .expect(204);
      await e2e
        .http()
        .get(url(siteA, `/${id}`))
        .set('Cookie', ownerA)
        .expect(404);
      expect(await e2e.prisma.leadEvent.count({ where: { leadId: id } })).toBe(0);
    });

    it('exige l’origine du dashboard pour modifier (CSRF)', async () => {
      const id = await firstLeadId('Karim Benali');
      await e2e
        .http()
        .patch(url(siteA, `/${id}`))
        .set('Cookie', ownerA)
        .send({ status: 'LOST' })
        .expect(403);
    });
  });

  describe('isolation entre sites', () => {
    it('ne montre jamais les prospects d’un autre site', async () => {
      const list = await e2e.http().get(url(siteA)).set('Cookie', ownerA).expect(200);
      expect((list.body as LeadListResponse).items.map((lead) => lead.id)).not.toContain(leadB);
      const exported = await e2e
        .http()
        .get(url(siteA, '/export.csv'))
        .set('Cookie', ownerA)
        .expect(200);
      expect(exported.text).not.toContain('Client de B');
    });

    it('répond 404 aux routes du site d’un autre utilisateur', async () => {
      for (const path of ['', '/board', '/summary', '/export.csv', `/${leadB}`]) {
        await e2e.http().get(url(siteB, path)).set('Cookie', ownerA).expect(404);
      }
      await e2e
        .http()
        .post(url(siteB))
        .set('Origin', ORIGIN)
        .set('Cookie', ownerA)
        .send({ name: 'Intrus', subject: 'Test' })
        .expect(404);
    });

    it('répond 404 au prospect d’un autre site passé par son propre site', async () => {
      await e2e
        .http()
        .get(url(siteA, `/${leadB}`))
        .set('Cookie', ownerA)
        .expect(404);
      await e2e
        .http()
        .patch(url(siteA, `/${leadB}`))
        .set('Origin', ORIGIN)
        .set('Cookie', ownerA)
        .send({ status: 'LOST', note: 'modifié par A' })
        .expect(404);
      await e2e
        .http()
        .post(url(siteA, `/${leadB}/contacts`))
        .set('Origin', ORIGIN)
        .set('Cookie', ownerA)
        .send({ channel: 'CALL' })
        .expect(404);
      await e2e
        .http()
        .delete(url(siteA, `/${leadB}`))
        .set('Origin', ORIGIN)
        .set('Cookie', ownerA)
        .expect(404);

      const untouched = await e2e.prisma.lead.findUniqueOrThrow({ where: { id: leadB } });
      expect(untouched).toMatchObject({ status: 'NEW', note: null });
      expect(await e2e.prisma.leadEvent.count({ where: { leadId: leadB } })).toBe(0);

      // Le propriétaire de B, lui, le voit.
      await e2e
        .http()
        .get(url(siteB, `/${leadB}`))
        .set('Cookie', ownerB)
        .expect(200);
    });

    it('répond 404 à un identifiant de prospect mal formé', async () => {
      await e2e.http().get(url(siteA, '/pas-un-uuid')).set('Cookie', ownerA).expect(404);
    });

    it('exige une session', async () => {
      await e2e.http().get(url(siteA)).expect(401);
    });

    it('réserve l’export et la suppression au propriétaire (collaborateur : 403)', async () => {
      const email = uniqueEmail('crm-editeur');
      const editor = await createUser(e2e.prisma, email, 'un-mot-de-passe');
      await e2e.prisma.siteMember.create({
        data: { siteId: siteA, userId: editor.id, role: 'EDITOR' },
      });
      const cookie = await login(e2e, email, 'un-mot-de-passe');
      // Le collaborateur suit les prospects…
      await e2e.http().get(url(siteA)).set('Cookie', cookie).expect(200);
      // … sans pouvoir les emporter ni les effacer.
      await e2e.http().get(url(siteA, '/export.csv')).set('Cookie', cookie).expect(403);
      const lead = await e2e.prisma.lead.findFirstOrThrow({ where: { siteId: siteA } });
      await e2e
        .http()
        .delete(url(siteA, `/${lead.id}`))
        .set('Cookie', cookie)
        .set('Origin', ORIGIN)
        .expect(403);
      expect(await e2e.prisma.lead.count({ where: { id: lead.id } })).toBe(1);
    });
  });
});
