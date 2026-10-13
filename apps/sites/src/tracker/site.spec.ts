import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Script des sites : mesure d'audience exemptée de consentement (aucun bandeau). Le stockage de
 * l'onglet ne garde que la provenance ; rien n'est mesuré si le navigateur refuse le suivi.
 */
const source = readFileSync(resolve(__dirname, 'site.js'), 'utf8');

function run(privacy: { gpc?: boolean; dnt?: string } = {}) {
  sessionStorage.clear();
  document.body.innerHTML = `<form data-lead-form>
    <input name="landingPath" /><input name="referrer" /></form>`;
  const beacons: unknown[] = [];
  Object.defineProperty(navigator, 'globalPrivacyControl', {
    value: privacy.gpc ?? false,
    configurable: true,
  });
  Object.defineProperty(navigator, 'doNotTrack', {
    value: privacy.dnt ?? null,
    configurable: true,
  });
  Object.defineProperty(navigator, 'sendBeacon', {
    value: (_url: string, body: string) => beacons.push(JSON.parse(body)),
    configurable: true,
  });
  new Function(source)();
  const form = document.querySelector('form')?.elements as unknown as Record<
    string,
    HTMLInputElement
  >;
  return { beacons, form };
}

describe('script des sites', () => {
  it('ne garde dans l’onglet que la provenance de la visite, sans le parcours', () => {
    const { form } = run();
    const stored = JSON.parse(sessionStorage.getItem('vitrio-visite') ?? 'null') as object;
    expect(Object.keys(stored)).toEqual(['r']);
    expect(form['landingPath']?.value).toBe(location.pathname);
  });

  it('ne mesure ni ne stocke rien si le navigateur refuse le suivi', () => {
    for (const privacy of [{ gpc: true }, { dnt: '1' }]) {
      const { beacons, form } = run(privacy);
      expect(beacons).toEqual([]);
      expect(sessionStorage.getItem('vitrio-visite')).toBeNull();
      expect(form['landingPath']?.value).toBe('');
    }
  });
});
