/*
 * Script des sites Vitrio (moins de 1 ko minifié), sans cookie ni identifiant. Mesure
 * d'audience exemptée de consentement (recommandation CNIL) : statistiques anonymes,
 * réservées au site, jamais croisées avec une autre donnée.
 * - Retient, pour l'onglet en cours seulement, le référent de la première page : la source de
 *   la visite pour les statistiques. Rien de ce stockage n'est joint au formulaire.
 * - Formulaire de demande : la page affichée et sa provenance (`document.referrer`, sans
 *   stockage), pour que le professionnel sache d'où vient la demande.
 * - Statistiques envoyées au domaine du site (/collect) : page vue (t: V, e: 1 pour la
 *   première page de la visite), clic sur « Appeler » (C) ou l'e-mail (M), secondes passées
 *   au premier plan (E, s). `r` : référent de la première page de la visite.
 * - Refus du suivi exprimé par le navigateur (Global Privacy Control, Do Not Track) : aucune
 *   mesure, aucun stockage.
 */
(() => {
  const n = navigator;
  if (n.globalPrivacyControl || n.doNotTrack === '1') return;
  const d = document;
  const key = 'vitrio-visite';
  const path = location.pathname;
  const form = d.querySelector('[data-lead-form]')?.elements;
  if (form) {
    form.landingPath.value = path;
    form.referrer.value = d.referrer;
  }
  let visit;
  let entry = 0;
  try {
    visit = JSON.parse(sessionStorage.getItem(key));
    if (!visit) {
      visit = { r: d.referrer };
      entry = 1;
      sessionStorage.setItem(key, JSON.stringify(visit));
    }
  } catch {
    // Stockage de l'onglet indisponible : la visite commence si l'on vient d'ailleurs.
    visit = { r: d.referrer };
    entry = +!d.referrer.includes(location.host);
  }

  // Envoi sans réponse attendue : une statistique perdue est sans conséquence.
  const send = (t, extra) =>
    n.sendBeacon?.('/collect', JSON.stringify({ t, p: path, r: visit.r, ...extra }));

  // Temps passé au premier plan, envoyé à chaque passage de la page en arrière-plan.
  let shownAt = 0;
  const start = () => {
    // Une page rechargée n'est pas une nouvelle page vue.
    if (performance.getEntriesByType('navigation')[0]?.type !== 'reload') send('V', { e: entry });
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
