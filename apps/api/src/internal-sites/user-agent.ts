/**
 * Lecture du User-Agent des visiteurs des sites : type d'appareil et robots. Le User-Agent
 * lui-même n'est jamais conservé.
 */

/** Type d'appareil déduit du User-Agent. */
export function deviceOf(userAgent: string | undefined): 'MOBILE' | 'TABLET' | 'DESKTOP' {
  if (!userAgent) return 'DESKTOP';
  if (/iPad|Tablet|(Android(?!.*Mobile))/i.test(userAgent)) return 'TABLET';
  if (/Mobi|iPhone|Android/i.test(userAgent)) return 'MOBILE';
  return 'DESKTOP';
}

/**
 * Robots d'indexation, aperçus de liens et navigateurs automatisés : exclus des statistiques.
 * Sans User-Agent, l'envoi ne vient pas d'un navigateur.
 */
export function isBot(userAgent: string | undefined): boolean {
  if (!userAgent) return true;
  return /bot|crawl|spider|slurp|preview|headless|lighthouse|pagespeed|facebookexternalhit|whatsapp|curl|wget|python|httpclient|axios|node-fetch|go-http/i.test(
    userAgent,
  );
}
