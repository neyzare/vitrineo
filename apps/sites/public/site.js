/*
 * Script des sites Vitrio (moins de 1 ko), sans cookie ni identifiant.
 * - Retient, pour l'onglet en cours seulement, la page d'arrivée, son référent et les pages
 *   vues, puis les joint au formulaire de demande (source de la demande pour l'artisan).
 * - Signale les clics sur « Appeler » et sur l'e-mail (statistiques anonymes).
 */
(() => {
  let visit = null;
  try {
    const key = 'vitrio-visite';
    visit = JSON.parse(sessionStorage.getItem(key) || 'null') || {
      l: location.pathname,
      r: document.referrer || '',
      p: [],
    };
    if (visit.p[visit.p.length - 1] !== location.pathname) visit.p.push(location.pathname);
    visit.p = visit.p.slice(-10);
    sessionStorage.setItem(key, JSON.stringify(visit));
    const form = document.querySelector('form[data-lead-form]');
    if (form) {
      form.elements.landingPath.value = visit.l;
      form.elements.referrer.value = visit.r;
      form.elements.pagesViewed.value = visit.p.join(',');
    }
  } catch {
    visit = null;
  }

  document.addEventListener('click', (event) => {
    const link = event.target?.closest?.('a[href^="tel:"], a[href^="mailto:"]');
    if (!link) return;
    const body = JSON.stringify({
      type: link.getAttribute('href').startsWith('tel:') ? 'CALL_CLICK' : 'EMAIL_CLICK',
      path: location.pathname,
      referrer: visit ? visit.r : '',
    });
    try {
      navigator.sendBeacon('/e', new Blob([body], { type: 'application/json' }));
    } catch {
      // Statistique perdue, sans conséquence.
    }
  });
})();
