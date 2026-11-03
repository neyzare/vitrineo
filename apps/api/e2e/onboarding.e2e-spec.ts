import type { SiteContent } from '@weboria/site-schema';
import {
  type AiGenerationResponse,
  DEV_INTERNAL_API_TOKEN,
  INTERNAL_TOKEN_HEADER,
  type LaunchChecklistResponse,
  type OnboardingResponse,
  type SiteRenderResponse,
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

const PASSWORD = 'un-mot-de-passe';

const ACTIVITY = {
  businessName: 'Plomberie Durand',
  phone: '02 38 12 34 56',
  zone: 'Orléans et 20 km autour',
  services: ['Dépannage et fuites', 'Chauffe-eau'],
  highlight: 'Artisan depuis 10 ans.',
  emergency: true,
};

const LEGAL = {
  siret: '55208131766522',
  legalName: 'Paul Durand',
  legalForm: 'EI',
  director: 'Paul Durand',
  street: '3 rue Jeanne d’Arc',
  postalCode: '45000',
  city: 'Orléans',
};

/** Copie écrite par le worker (simulée : aucun appel à Claude dans les tests). */
const COPY = {
  seo: { title: 'Plombier à Orléans', description: 'Dépannage et chauffe-eau à Orléans.' },
  hero: {
    badge: 'Orléans et 20 km autour',
    title: 'Votre plombier à Orléans, même le week-end',
    subtitle: 'Artisan depuis 10 ans, prix annoncé avant chaque intervention.',
  },
  services: [
    { title: 'Dépannage et fuites', description: 'Recherche et réparation de fuites.' },
    { title: 'Chauffe-eau', description: 'Installation et entretien de votre chauffe-eau.' },
  ],
  emergency: { title: 'Urgences 7j/7', text: 'Nous intervenons aussi le week-end.' },
  area: { title: 'Zone d’intervention', text: 'Orléans et 20 km autour.' },
  contact: { title: 'Demander un devis', text: 'Décrivez votre besoin, nous vous rappelons.' },
};

describe('Inscription en 6 étapes (e2e)', () => {
  let e2e: E2eApp;

  const put = (cookie: string, siteId: string, step: string, body: object) =>
    e2e
      .http()
      .put(`/api/sites/${siteId}/onboarding/${step}`)
      .set('Cookie', cookie)
      .set('Origin', ORIGIN)
      .send(body);

  const post = (cookie: string, path: string, body: object = {}) =>
    e2e.http().post(path).set('Cookie', cookie).set('Origin', ORIGIN).send(body);

  const get = (cookie: string, path: string) => e2e.http().get(path).set('Cookie', cookie);

  async function newUser(label: string): Promise<string> {
    const email = uniqueEmail(label);
    await createUser(e2e.prisma, email, PASSWORD);
    return login(e2e, email, PASSWORD);
  }

  beforeAll(async () => {
    e2e = await createE2eApp();
  });

  afterAll(async () => {
    await e2e.app.close();
  });

  it('va du choix du métier à un site en ligne sur son sous-domaine', async () => {
    const cookie = await newUser('onb-parcours');
    const slug = `plomberie-durand-${Date.now()}`;

    // Étape 1 : un seul site en création par utilisateur, repris à chaque démarrage.
    const started = (await post(cookie, '/api/onboarding', { trade: 'plombier' }).expect(201))
      .body as OnboardingResponse;
    expect(started).toMatchObject({ status: 'ONBOARDING', step: 2, freeLaunch: true });
    const again = (await post(cookie, '/api/onboarding', { trade: 'electricien' }).expect(201))
      .body as OnboardingResponse;
    expect(again.siteId).toBe(started.siteId);
    await post(cookie, '/api/onboarding', { trade: 'plombier' }).expect(201);
    const siteId = started.siteId;

    // Étape 2 : réponses validées par le schéma partagé, mentions légales à part.
    const refused = await put(cookie, siteId, 'activity', { ...ACTIVITY, services: [] }).expect(
      400,
    );
    expect(refused.body.issues).toHaveProperty('services');
    await put(cookie, siteId, 'activity', ACTIVITY).expect(200);
    await put(cookie, siteId, 'legal', { ...LEGAL, siret: '55208131766523' }).expect(400);
    const afterLegal = (await put(cookie, siteId, 'legal', LEGAL).expect(200))
      .body as OnboardingResponse<{ legal: { siret: string } }>;
    expect(afterLegal.step).toBe(3);

    // Rédaction : un job `ai`, une seule génération en cours à la fois.
    const requested = (await post(cookie, `/api/sites/${siteId}/onboarding/generation`).expect(201))
      .body as AiGenerationResponse<SiteContent>;
    expect(requested.generation?.status).toBe('QUEUED');
    expect(requested.usedFallback).toBe(true);
    // Style du métier (plombier : Socle) tant que l'IA n'a rien proposé.
    expect(requested.recommendedStyle).toBe('SOCLE');
    const twice = (await post(cookie, `/api/sites/${siteId}/onboarding/generation`).expect(201))
      .body as AiGenerationResponse;
    expect(twice.generation?.id).toBe(requested.generation?.id);

    // Le worker écrit la copie ; l'aperçu la reprend, coordonnées toujours issues de la saisie.
    await e2e.prisma.aiGeneration.update({
      where: { id: requested.generation?.id ?? '' },
      data: {
        status: 'SUCCEEDED',
        // Composition de l'IA : style Clair, contact centré, services en liste.
        output: {
          ...COPY,
          composition: {
            style: 'CLAIR',
            hero: 'centered',
            sections: [
              { type: 'services', variant: 'list' },
              { type: 'contact', variant: 'centered' },
            ],
            pages: [],
          },
        },
        inputTokens: 900,
        outputTokens: 400,
      },
    });
    const written = (await get(cookie, `/api/sites/${siteId}/onboarding/generation`).expect(200))
      .body as AiGenerationResponse<SiteContent>;
    expect(written.usedFallback).toBe(false);
    expect(written.recommendedStyle).toBe('CLAIR');
    expect(
      written.content?.sections.map((section) => `${section.type}:${section.variant}`),
    ).toEqual(expect.arrayContaining(['hero:centered', 'services:list', 'contact:centered']));
    expect(written.content?.sections[0]).toMatchObject({ title: COPY.hero.title });
    expect(written.content?.business).toMatchObject({
      phone: ACTIVITY.phone,
      name: ACTIVITY.businessName,
    });

    // Étapes 3 à 5.
    await put(cookie, siteId, 'style', {
      style: 'NEON',
      primaryColor: '#1D4ED8',
      font: 'ELEGANT',
    }).expect(400);
    await put(cookie, siteId, 'style', {
      style: 'MODERN',
      primaryColor: '#1D4ED8',
      font: 'ELEGANT',
      logo: { url: 'https://tiers.example.com/logo.png', alt: '', width: 10, height: 10 },
    }).expect(400);
    await put(cookie, siteId, 'style', {
      style: 'MODERN',
      primaryColor: '#1D4ED8',
      font: 'ELEGANT',
    }).expect(200);
    await put(cookie, siteId, 'domain', { slug: 'apercu' }).expect(400);
    await put(cookie, siteId, 'domain', { slug }).expect(200);
    await put(cookie, siteId, 'plan', { plan: 'pro' }).expect(200);

    // Mise en ligne : publiée, sous-domaine actif, idempotente.
    const launched = (await post(cookie, `/api/sites/${siteId}/onboarding/launch`).expect(201))
      .body as OnboardingResponse;
    expect(launched).toMatchObject({ status: 'ACTIVE', step: 6 });
    await post(cookie, `/api/sites/${siteId}/onboarding/launch`).expect(201);
    expect(await e2e.prisma.siteContent.count({ where: { siteId, status: 'PUBLISHED' } })).toBe(1);

    const live = (
      await e2e
        .http()
        .get('/api/internal/sites/by-host')
        .query({ host: `${slug}.localhost` })
        .set(INTERNAL_TOKEN_HEADER, DEV_INTERNAL_API_TOKEN)
        .expect(200)
    ).body as SiteRenderResponse<SiteContent>;
    expect(live).toMatchObject({ siteId, font: 'ELEGANT', primaryColor: '#1D4ED8' });
    expect(live.content.sections[0]).toMatchObject({ title: COPY.hero.title });
    expect(live.content.business.legal.siret).toBe(LEGAL.siret);

    const checklist = (await get(cookie, `/api/sites/${siteId}/onboarding/checklist`).expect(200))
      .body as LaunchChecklistResponse;
    expect(checklist.host).toBe(`${slug}.localhost`);
    expect(Object.fromEntries(checklist.checks.map((check) => [check.key, check.done]))).toEqual({
      published: true,
      domain: true,
      // En local, sans HTTPS : jamais annoncé comme actif.
      ssl: false,
      legal: true,
      sitemap: true,
    });

    // Terminé : plus aucune écriture de l'onboarding.
    const closed = await put(cookie, siteId, 'plan', { plan: 'premium' }).expect(409);
    expect(closed.body.code).toBe('ALREADY_LAUNCHED');
    await post(cookie, `/api/sites/${siteId}/onboarding/generation`).expect(409);
  });

  it('garde le modèle de la landing jusqu’à la mise en ligne, depuis un autre appareil', async () => {
    const email = uniqueEmail('onb-modele');
    await createUser(e2e.prisma, email, PASSWORD);
    const first = await login(e2e, email, PASSWORD);
    const slug = `salon-modele-${Date.now()}`;

    // Premier appareil : métier, puis le modèle choisi sur la landing.
    const { siteId } = (await post(first, '/api/onboarding', { trade: 'coiffeur' }).expect(201))
      .body as OnboardingResponse;
    await put(first, siteId, 'model', { model: 'modele-inconnu' }).expect(400);
    await put(first, siteId, 'model', { model: 'socle' }).expect(200);

    // Second appareil (autre session) : le modèle est relu côté serveur.
    const second = await login(e2e, email, PASSWORD);
    const resumed = (await get(second, `/api/sites/${siteId}/onboarding`).expect(200))
      .body as OnboardingResponse<{ model?: { model: string | null } }>;
    expect(resumed.answers.model).toEqual({ model: 'socle' });
    await put(second, siteId, 'activity', { ...ACTIVITY, emergency: false }).expect(200);
    // Style du modèle conseillé à l'étape Style (Socle, alors qu'un coiffeur sans modèle aurait
    // Éclat).
    const generation = (await get(second, `/api/sites/${siteId}/onboarding/generation`).expect(200))
      .body as AiGenerationResponse;
    expect(generation.recommendedStyle).toBe('SOCLE');
    await put(second, siteId, 'legal', LEGAL).expect(200);
    // Style Premium avec la formule Pro : mise en ligne refusée (formule imposée par le style).
    await put(second, siteId, 'style', {
      style: 'PRESTIGE',
      primaryColor: '#BE123C',
      font: 'LUXE',
    }).expect(200);
    await put(second, siteId, 'domain', { slug }).expect(200);
    await put(second, siteId, 'plan', { plan: 'pro' }).expect(200);
    await post(second, `/api/sites/${siteId}/onboarding/launch`).expect(400);
    await put(second, siteId, 'style', {
      style: 'ECLAT',
      primaryColor: '#BE123C',
      font: 'EDITORIAL',
    }).expect(200);
    await post(second, `/api/sites/${siteId}/onboarding/launch`).expect(201);

    const live = (
      await e2e
        .http()
        .get('/api/internal/sites/by-host')
        .query({ host: `${slug}.localhost` })
        .set(INTERNAL_TOKEN_HEADER, DEV_INTERNAL_API_TOKEN)
        .expect(200)
    ).body as SiteRenderResponse<SiteContent>;
    // Site construit sur le modèle « Socle », adapté au coiffeur (ni urgences ni zone) : ordre
    // et dispositions du modèle, différents de la composition par défaut d'un coiffeur.
    expect(live.content.sections.map((section) => `${section.type}:${section.variant}`)).toEqual([
      'hero:split',
      'services:cards',
      'reviews:cards',
      'gallery:grid',
      'contact:split',
      'legal:default',
    ]);
  });

  it('sert le site d’exemple d’un modèle, jamais indexé, sans formulaire actif', async () => {
    const sample = (
      await e2e
        .http()
        .get('/api/internal/sites/by-host')
        .query({ host: 'modele-eclat.localhost' })
        .set(INTERNAL_TOKEN_HEADER, DEV_INTERNAL_API_TOKEN)
        .expect(200)
    ).body as SiteRenderResponse<SiteContent>;
    expect(sample).toMatchObject({ style: 'ECLAT', preview: true });
    // Aucun prospect possible pour un site d'exemple (aucun site en base).
    await e2e
      .http()
      .post('/api/internal/sites/leads')
      .set(INTERNAL_TOKEN_HEADER, DEV_INTERNAL_API_TOKEN)
      .send({
        host: 'modele-eclat.localhost',
        clientIp: '203.0.113.9',
        name: 'Visiteur',
        phone: '06 45 78 12 90',
        email: 'visiteur@example.fr',
        city: 'Nantes',
        subject: 'Coupe',
        message: 'Bonjour, un rendez-vous samedi ?',
        isUrgent: false,
        landingPath: '/',
        pagesViewed: ['/'],
      })
      .expect(404);
    await e2e
      .http()
      .get('/api/internal/sites/by-host')
      .query({ host: 'modele-inconnu.localhost' })
      .set(INTERNAL_TOKEN_HEADER, DEV_INTERNAL_API_TOKEN)
      .expect(404);
    // Hôtes piégés : seul `modele-<id>.<domaine des sites>` exact sert un site d'exemple.
    for (const host of [
      'modele-eclat.evil.com',
      'a.modele-eclat.localhost',
      'modele-eclat.localhost.evil.com',
    ]) {
      await e2e
        .http()
        .get('/api/internal/sites/by-host')
        .query({ host })
        .set(INTERNAL_TOKEN_HEADER, DEV_INTERNAL_API_TOKEN)
        .expect(404);
    }
    // Majuscules et port : normalisés, même site d'exemple.
    await e2e
      .http()
      .get('/api/internal/sites/by-host')
      .query({ host: 'Modele-Eclat.localhost:4300' })
      .set(INTERNAL_TOKEN_HEADER, DEV_INTERNAL_API_TOKEN)
      .expect(200);
  });

  it('isole les inscriptions : un autre utilisateur n’y accède pas (404)', async () => {
    const owner = await newUser('onb-owner');
    const other = await newUser('onb-other');
    const { siteId } = (await post(owner, '/api/onboarding', { trade: 'coiffeur' }).expect(201))
      .body as OnboardingResponse;

    await get(other, `/api/sites/${siteId}/onboarding`).expect(404);
    await put(other, siteId, 'activity', ACTIVITY).expect(404);
    await post(other, `/api/sites/${siteId}/onboarding/generation`).expect(404);
    await post(other, `/api/sites/${siteId}/onboarding/launch`).expect(404);
    await e2e
      .http()
      .post('/api/onboarding')
      .set('Origin', ORIGIN)
      .send({ trade: 'coiffeur' })
      .expect(401);
  });

  it('ne crée qu’une génération pour deux demandes simultanées', async () => {
    const cookie = await newUser('onb-double');
    const { siteId } = (await post(cookie, '/api/onboarding', { trade: 'plombier' }).expect(201))
      .body as OnboardingResponse;
    await put(cookie, siteId, 'activity', ACTIVITY).expect(200);
    const responses = await Promise.all([
      post(cookie, `/api/sites/${siteId}/onboarding/generation`),
      post(cookie, `/api/sites/${siteId}/onboarding/generation`),
    ]);
    expect(responses.map((response) => response.status)).toEqual([201, 201]);
    expect(await e2e.prisma.aiGeneration.count({ where: { siteId } })).toBe(1);
  });

  it('borne le nombre de rédactions par site', async () => {
    const cookie = await newUser('onb-limit');
    const { siteId } = (await post(cookie, '/api/onboarding', { trade: 'plombier' }).expect(201))
      .body as OnboardingResponse;
    await put(cookie, siteId, 'activity', ACTIVITY).expect(200);
    // Échecs sans appel au modèle (file indisponible, IA non configurée) : gratuits, non comptés.
    await e2e.prisma.aiGeneration.createMany({
      data: Array.from({ length: 5 }, () => ({ siteId, status: 'FAILED' as const, input: {} })),
    });
    const free = (await post(cookie, `/api/sites/${siteId}/onboarding/generation`).expect(201))
      .body as AiGenerationResponse;
    await e2e.prisma.aiGeneration.update({
      where: { id: free.generation?.id ?? '' },
      data: { status: 'FAILED', attempts: 1 },
    });
    await e2e.prisma.aiGeneration.createMany({
      data: Array.from({ length: 4 }, () => ({
        siteId,
        status: 'FAILED' as const,
        attempts: 3,
        input: {},
      })),
    });
    const refused = await post(cookie, `/api/sites/${siteId}/onboarding/generation`).expect(409);
    expect(refused.body.code).toBe('GENERATION_LIMIT');
  });

  it('vérifie les sous-domaines et refuse une adresse prise entre-temps', async () => {
    const owner = await newUser('onb-slug');
    const taken = await createSite(
      e2e.prisma,
      (await e2e.prisma.user.findFirstOrThrow({ select: { id: true } })).id,
      'Adresse prise',
    );
    const takenSlug = (await e2e.prisma.site.findUniqueOrThrow({ where: { id: taken.id } })).slug;

    const check = (slug: string) =>
      get(owner, `/api/onboarding/slug-availability?slug=${encodeURIComponent(slug)}`).expect(200);
    expect((await check('www')).body).toMatchObject({ available: false });
    expect((await check('ab')).body).toMatchObject({ available: false });
    expect((await check(takenSlug)).body).toMatchObject({ available: false });
    expect((await check(`libre-${Date.now()}`)).body).toMatchObject({ available: true });

    // Deux inscriptions choisissent la même adresse : la seconde mise en ligne est refusée.
    const first = await newUser('onb-race-1');
    const second = await newUser('onb-race-2');
    const slug = `meme-adresse-${Date.now()}`;
    const sites: string[] = [];
    for (const cookie of [first, second]) {
      const { siteId } = (await post(cookie, '/api/onboarding', { trade: 'peintre' }).expect(201))
        .body as OnboardingResponse;
      await put(cookie, siteId, 'activity', { ...ACTIVITY, emergency: false }).expect(200);
      await put(cookie, siteId, 'legal', LEGAL).expect(200);
      await put(cookie, siteId, 'style', {
        style: 'MODERN',
        primaryColor: '#0B3B33',
        font: 'MODERN',
      }).expect(200);
      await put(cookie, siteId, 'domain', { slug }).expect(200);
      await put(cookie, siteId, 'plan', { plan: 'essentiel' }).expect(200);
      sites.push(siteId);
    }
    await post(first, `/api/sites/${sites[0]}/onboarding/launch`).expect(201);
    const refused = await post(second, `/api/sites/${sites[1]}/onboarding/launch`).expect(409);
    expect(refused.body.code).toBe('SLUG_TAKEN');
    // Sans textes de l'IA : le site est publié avec les textes par défaut.
    const site = await e2e.prisma.site.findUniqueOrThrow({ where: { id: sites[0] } });
    expect(site).toMatchObject({ status: 'ACTIVE', slug });
  });

  it('renvoie vers la saisie manuelle quand l’annuaire est désactivé ou le SIRET invalide', async () => {
    const cookie = await newUser('onb-siret');
    for (const siret of ['55208131766522', '12345678901234', 'abc']) {
      const response = await get(cookie, `/api/onboarding/siret/${siret}`).expect(200);
      expect(response.body).toEqual({ found: false, legal: null });
    }
  });

  it('refuse le paiement et le webhook quand Stripe n’est pas configuré', async () => {
    const cookie = await newUser('onb-sans-stripe');
    const { siteId } = (await post(cookie, '/api/onboarding', { trade: 'plombier' }).expect(201))
      .body as OnboardingResponse;
    const refused = await post(cookie, `/api/sites/${siteId}/billing/checkout`, {
      plan: 'pro',
      interval: 'MONTH',
    }).expect(409);
    expect(refused.body.code).toBe('BILLING_DISABLED');
    await post(cookie, `/api/sites/${siteId}/onboarding/checkout`).expect(409);
    await e2e.http().post('/api/webhooks/stripe').send('{}').expect(404);
  });
});
