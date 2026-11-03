import {
  addDays,
  dateColumn,
  type DashboardResponse,
  parisDay,
  type SiteLayoutResponse,
  startOfParisDay,
} from '@weboria/shared-types';
import { createE2eApp, createSite, createUser, type E2eApp, login, uniqueEmail } from './support';

describe('Accueil du dashboard (e2e)', () => {
  let e2e: E2eApp;
  let siteId: string;
  let otherSiteId: string;
  let owner: string;
  let stranger: string;

  beforeAll(async () => {
    e2e = await createE2eApp();
    const password = 'un-mot-de-passe';
    const [ownerEmail, strangerEmail] = [uniqueEmail('dash'), uniqueEmail('intrus')];
    const user = await createUser(e2e.prisma, ownerEmail, password);
    const other = await createUser(e2e.prisma, strangerEmail, password);
    siteId = (await createSite(e2e.prisma, user.id, 'Accueil')).id;
    otherSiteId = (await createSite(e2e.prisma, other.id, 'Autre')).id;

    // Site A. 30 derniers jours : 10 visites, 1 appel et 1 formulaire par jour, une demande
    // les 3 derniers jours. 30 jours précédents : 5 visites par jour.
    await seedSite(siteId, 'A', 1);
    // Site B, rempli avec d'autres volumes : rien ne doit apparaître dans les chiffres de A.
    await seedSite(otherSiteId, 'B', 7);

    owner = await login(e2e, ownerEmail, password);
    stranger = await login(e2e, strangerEmail, password);
  });

  async function seedSite(id: string, label: string, scale: number): Promise<void> {
    const today = parisDay(new Date());
    await e2e.prisma.dailyStat.createMany({
      data: Array.from({ length: 60 }, (_, i) => {
        const current = i < 30;
        return {
          siteId: id,
          date: dateColumn(addDays(today, -i)),
          visits: (current ? 10 : 5) * scale,
          callClicks: current ? scale : 0,
          formSubmits: current ? scale : 0,
          leads: i < 3 ? scale : 0,
          visitsBySource: current ? { GOOGLE_SEARCH: 6, GOOGLE_MAPS: 3, OTHER: 1 } : {},
        };
      }),
    });
    await e2e.prisma.searchQueryStat.createMany({
      data: [
        {
          siteId: id,
          date: dateColumn(today),
          query: `plombier ${label}`,
          impressions: 100,
          clicks: 7 * scale,
          position: 4,
        },
        {
          siteId: id,
          date: dateColumn(addDays(today, -1)),
          query: `plombier ${label}`,
          impressions: 300,
          clicks: 1,
          position: 8,
        },
        {
          siteId: id,
          date: dateColumn(today),
          query: `fuite ${label}`,
          impressions: 50,
          clicks: 2,
          position: 9,
        },
      ],
    });
    const receivedAt = startOfParisDay(addDays(today, -1));
    await e2e.prisma.lead.create({
      data: {
        siteId: id,
        name: `Nouvelle ${label}`,
        subject: 'Fuite',
        channel: 'QUOTE_FORM',
        phone: '06 39 98 00 09',
        receivedAt,
      },
    });
    // Gagné sans date de premier contact : compte quand même comme rappelé et en devis.
    const won = await e2e.prisma.lead.create({
      data: {
        siteId: id,
        name: `Gagnée ${label}`,
        subject: 'Chauffe-eau',
        channel: 'PHONE_CALL',
        status: 'WON',
        statusChangedAt: receivedAt,
        receivedAt,
      },
    });
    await e2e.prisma.leadEvent.create({
      data: { siteId: id, leadId: won.id, type: 'QUOTE_SENT', occurredAt: receivedAt },
    });
    await e2e.prisma.advice.create({
      data: {
        siteId: id,
        title: `Conseil ${label}`,
        body: 'Texte',
        expectedEffect: 'Effet',
        impact: 'HIGH',
      },
    });
  }

  afterAll(async () => {
    await e2e.app.close();
  });

  it('calcule les chiffres clés et leur variation sur la période', async () => {
    const response = await e2e
      .http()
      .get(`/api/sites/${siteId}/dashboard?period=30d`)
      .set('Cookie', owner)
      .expect(200);
    const body = response.body as DashboardResponse;

    expect(body.kpis.visits).toMatchObject({ value: 300, previous: 150 });
    expect(body.kpis.callClicks.value).toBe(30);
    expect(body.kpis.leads.value).toBe(3);
    // (30 formulaires + 30 appels) / 300 visites.
    expect(body.kpis.contactRate.value).toBe(20);
    expect(body.kpis.wonLeads.value).toBe(1);
    expect(body.kpis.visits.series).toHaveLength(8);
    expect(body.daily).toHaveLength(30);
  });

  it('renvoie les demandes à traiter, les sources, les recherches, l’entonnoir et le conseil', async () => {
    const response = await e2e
      .http()
      .get(`/api/sites/${siteId}/dashboard`)
      .set('Cookie', owner)
      .expect(200);
    const body = response.body as DashboardResponse;

    expect(body.period).toBe('30d');
    expect(body.pending.total).toBe(1);
    expect(body.pending.items[0]).toMatchObject({ name: 'Nouvelle A', phone: '06 39 98 00 09' });
    expect(body.sources.map((source) => [source.source, source.share])).toEqual([
      ['GOOGLE_SEARCH', 60],
      ['GOOGLE_MAPS', 30],
      ['OTHER', 10],
    ]);
    // Position pondérée par les impressions : (4 × 100 + 8 × 300) / 400 = 7.
    expect(body.searches[0]).toEqual({ query: 'plombier A', clicks: 8, position: 7 });
    expect(body.funnel).toMatchObject({ leads: 2, contacted: 1, quoted: 1, won: 1 });
    expect(body.advice?.title).toBe('Conseil A');
  });

  it('renvoie les badges de la coquille', async () => {
    const response = await e2e
      .http()
      .get(`/api/sites/${siteId}/layout`)
      .set('Cookie', owner)
      .expect(200);
    expect(response.body as SiteLayoutResponse).toMatchObject({
      newLeads: 1,
      adviceTodo: 1,
      // Site sans abonnement : formule choisie à l'inscription (Premium dans les tests).
      plan: 'premium',
      billingAlert: null,
    });
  });

  it('ne mélange jamais les données de deux sites', async () => {
    const mine = (
      await e2e.http().get(`/api/sites/${siteId}/dashboard`).set('Cookie', owner).expect(200)
    ).body as DashboardResponse;
    const theirs = (
      await e2e
        .http()
        .get(`/api/sites/${otherSiteId}/dashboard`)
        .set('Cookie', stranger)
        .expect(200)
    ).body as DashboardResponse;

    expect(mine.kpis.visits.value).toBe(300);
    expect(theirs.kpis.visits.value).toBe(2100);
    expect(mine.pending.items.map((lead) => lead.name)).toEqual(['Nouvelle A']);
    expect(mine.searches.every((search) => search.query.endsWith(' A'))).toBe(true);
    expect(mine.advice?.title).toBe('Conseil A');
    expect(theirs.advice?.title).toBe('Conseil B');
  });

  it('couvre les périodes de 7 jours et de 12 mois', async () => {
    const week = (
      await e2e
        .http()
        .get(`/api/sites/${siteId}/dashboard?period=7d`)
        .set('Cookie', owner)
        .expect(200)
    ).body as DashboardResponse;
    const year = (
      await e2e
        .http()
        .get(`/api/sites/${siteId}/dashboard?period=12m`)
        .set('Cookie', owner)
        .expect(200)
    ).body as DashboardResponse;

    expect(week.daily).toHaveLength(7);
    expect(week.kpis.visits.series).toHaveLength(7);
    expect(week.kpis.visits.value).toBe(70);
    expect(year.daily).toHaveLength(365);
    expect(year.kpis.visits.value).toBe(450);
  });

  it('refuse une période inconnue et masque le site aux autres utilisateurs', async () => {
    await e2e
      .http()
      .get(`/api/sites/${siteId}/dashboard?period=2y`)
      .set('Cookie', owner)
      .expect(400);
    await e2e.http().get(`/api/sites/${siteId}/dashboard`).set('Cookie', stranger).expect(404);
    await e2e.http().get(`/api/sites/${siteId}/layout`).set('Cookie', stranger).expect(404);
  });

  it('renvoie des zéros pour un site sans données', async () => {
    const email = uniqueEmail('vide');
    const user = await createUser(e2e.prisma, email, 'un-mot-de-passe');
    const empty = (await createSite(e2e.prisma, user.id, 'Vide')).id;
    const cookie = await login(e2e, email, 'un-mot-de-passe');

    const body = (
      await e2e.http().get(`/api/sites/${empty}/dashboard`).set('Cookie', cookie).expect(200)
    ).body as DashboardResponse;

    expect(body.kpis.visits.value).toBe(0);
    expect(body.kpis.contactRate.value).toBe(0);
    expect(body.sources).toEqual([]);
    expect(body.pending.items).toEqual([]);
    expect(body.advice).toBeNull();
  });
});
