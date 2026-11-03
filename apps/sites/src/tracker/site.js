/*
 * Script des sites Weboria et de la landing (moins de 3 ko minifié), sans cookie.
 *
 * Toujours (mesure d'audience exemptée de consentement, recommandation CNIL) : statistiques
 * anonymes, réservées au site, jamais croisées avec une autre donnée.
 * - Retient, pour l'onglet en cours seulement, le référent de la première page (`r`) et la
 *   campagne de l'adresse d'arrivée (`c` : utm_source, utm_medium, utm_campaign).
 * - Envoie au domaine du site (/collect) : page vue (t: V, e: 1 pour la première page de la
 *   visite), clic sur « Appeler » (C) ou l'e-mail (M), début du formulaire (F), secondes
 *   passées au premier plan (E, s).
 * - Formulaire de demande : la page affichée et sa provenance (`document.referrer`).
 *
 * Avec le consentement du visiteur (bandeau `[data-consent]`, choix gardé 6 mois, modifiable
 * par `[data-consent-open]`) : mesure avancée.
 * - Identifiant aléatoire propre au site (`weboria-id`, 13 mois au plus, jamais prolongé),
 *   nombre de visites et date de la première ; identifiant de la visite et pages vues dans
 *   l'onglet. Envoyés avec chaque statistique (u, k, n : première visite).
 * - Formulaire de demande : parcours, campagne, nombre de visites et date de la première.
 * - Refus ou retrait : l'identifiant et le parcours sont effacés. Le choix lui-même est compté
 *   sans identifiant (A accepté, R refusé).
 *
 * Refus du suivi exprimé par le navigateur (Global Privacy Control, Do Not Track) : aucune
 * mesure, aucun stockage, pas de bandeau.
 */
(() => {
  const n = navigator;
  if (n.globalPrivacyControl || n.doNotTrack === '1') return;
  const d = document;
  const now = Date.now();
  const month = 2629746e3;
  const path = location.pathname;
  const read = (store, key) => {
    try {
      return JSON.parse(store.getItem(key));
    } catch {
      return null;
    }
  };
  const write = (store, key, value) => {
    try {
      store.setItem(key, JSON.stringify(value));
    } catch {
      // Stockage indisponible (navigation privée stricte) : sans conséquence.
    }
  };
  const remove = (key) => {
    try {
      localStorage.removeItem(key);
    } catch {
      // Idem.
    }
  };
  // 20 caractères aléatoires (format TRACKING_ID côté serveur), sans lien avec l'heure.
  const randomId = () =>
    [...crypto.getRandomValues(new Uint8Array(20))]
      .map((byte) => (byte % 36).toString(36))
      .join('');

  let consent = read(localStorage, 'weboria-consent');
  if (!consent || now - consent.t > 6 * month) consent = null;
  const accepted = () => consent?.a === 1;

  // Visite de l'onglet : provenance et campagne (exemptées) ; avec accord, identifiant et pages.
  let stored = null;
  try {
    stored = sessionStorage.getItem('weboria-visite') ?? '';
  } catch {
    // Stockage de l'onglet indisponible : la visite commence si l'on vient d'ailleurs.
  }
  let visit = stored ? JSON.parse(stored) : null;
  let entry = 0;
  if (!visit) {
    const query = new URLSearchParams(location.search);
    const utm = ['source', 'medium', 'campaign'].map((name) => query.get(`utm_${name}`) ?? '');
    if (!utm[0] && query.has('gclid')) utm[0] = 'google-ads';
    visit = { r: d.referrer, ...(utm.some(Boolean) ? { c: utm } : {}) };
    entry = stored === '' ? 1 : +!d.referrer.includes(location.host);
  }

  // Visiteur (avec accord) : créé à la première visite, expire 13 mois après, sans prolongation.
  let visitor = null;
  let newVisitor = 0;
  const track = () => {
    visitor = read(localStorage, 'weboria-id');
    if (!visitor || now - visitor.t > 13 * month) {
      visitor = { i: randomId(), t: now, v: 0 };
      newVisitor = 1;
    }
    if (!visit.k) {
      visit.k = randomId();
      visit.p = [];
      visitor.v += 1;
      write(localStorage, 'weboria-id', visitor);
    }
    if (visit.p.at(-1) !== path) visit.p = [...visit.p, path].slice(-10);
  };
  if (accepted()) track();
  write(sessionStorage, 'weboria-visite', visit);

  // Envoi sans réponse attendue : une statistique perdue est sans conséquence.
  const send = (t, extra) =>
    n.sendBeacon?.(
      '/collect',
      JSON.stringify({
        t,
        p: path,
        r: visit.r,
        ...(visitor && accepted() ? { u: visitor.i, k: visit.k } : {}),
        ...extra,
      }),
    );

  // Formulaire de demande : provenance de la page ; avec accord, la visite et l'historique.
  const fields = d.querySelector('[data-lead-form]')?.elements;
  const fillForm = () => {
    if (!fields) return;
    fields.landingPath.value = path;
    fields.referrer.value = d.referrer;
    for (const name of ['pagesViewed', 'campaign', 'visitCount', 'firstVisitAt']) {
      if (fields[name]) fields[name].value = '';
    }
    if (!visitor || !accepted()) return;
    fields.landingPath.value = visit.p[0] ?? path;
    fields.referrer.value = visit.r;
    if (fields.pagesViewed) fields.pagesViewed.value = visit.p.join(',');
    if (fields.campaign) fields.campaign.value = visit.c?.[2] || visit.c?.[0] || '';
    if (fields.visitCount) fields.visitCount.value = visitor.v;
    if (fields.firstVisitAt) fields.firstVisitAt.value = new Date(visitor.t).toISOString();
  };
  fillForm();
  d.querySelector('[data-lead-form]')?.addEventListener('input', () => send('F'), { once: true });

  // Bandeau : affiché tant qu'aucun choix valable n'existe, et sur demande (pied de page).
  const banner = d.querySelector('[data-consent]');
  const choose = (yes) => {
    consent = { a: +yes, t: Date.now() };
    write(localStorage, 'weboria-consent', consent);
    send(yes ? 'A' : 'R');
    if (yes) {
      track();
    } else {
      remove('weboria-id');
      visitor = null;
      delete visit.k;
      delete visit.p;
    }
    write(sessionStorage, 'weboria-visite', visit);
    fillForm();
    banner.hidden = true;
  };
  if (banner) {
    banner.hidden = !!consent;
    for (const button of banner.querySelectorAll('[data-choice]')) {
      button.addEventListener('click', () => choose(button.dataset.choice === '1'));
    }
    for (const link of d.querySelectorAll('[data-consent-open]')) {
      link.hidden = false;
      link.addEventListener('click', () => {
        banner.hidden = false;
        banner.querySelector('[data-choice]')?.focus();
      });
    }
  }

  // Temps passé au premier plan, envoyé à chaque passage de la page en arrière-plan.
  let shownAt = 0;
  const start = () => {
    // Une page rechargée n'est pas une nouvelle page vue.
    if (performance.getEntriesByType('navigation')[0]?.type !== 'reload') {
      send('V', {
        e: entry,
        ...(entry && visit.c ? { c: visit.c } : {}),
        ...(newVisitor ? { n: 1 } : {}),
      });
    }
    shownAt = d.hidden ? 0 : Date.now();
    d.addEventListener('visibilitychange', () => {
      if (!d.hidden) return void (shownAt = Date.now());
      const seconds = shownAt && Math.round((Date.now() - shownAt) / 1e3);
      if (seconds) send('E', { s: seconds });
      shownAt = 0;
    });
  };
  // Page préchargée par le navigateur : comptée seulement si elle est réellement affichée.
  if (d.prerendering) d.addEventListener('prerenderingchange', start, { once: true });
  else start();

  d.addEventListener('click', (event) => {
    const href = event.target.closest?.('a[href]')?.getAttribute('href') ?? '';
    if (/^(tel|mailto):/.test(href)) send(href[0] === 't' ? 'C' : 'M');
  });
})();
