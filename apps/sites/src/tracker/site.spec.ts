import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Script des sites : mesure exemptée par défaut (provenance seule dans l'onglet), mesure
 * avancée seulement après « Accepter » dans le bandeau, rien si le navigateur refuse le suivi.
 */
const source = readFileSync(resolve(__dirname, 'site.js'), 'utf8');

type Beacon = Record<string, unknown>;

function run(privacy: { gpc?: boolean; dnt?: string } = {}) {
  document.body.innerHTML = `<form data-lead-form>
    <input name="landingPath" /><input name="referrer" /><input name="pagesViewed" />
    <input name="campaign" /><input name="visitCount" /><input name="firstVisitAt" /></form>
    <section data-consent hidden><button data-choice="0"></button>
    <button data-choice="1"></button></section>
    <button data-consent-open hidden></button>`;
  const beacons: Beacon[] = [];
  Object.defineProperty(navigator, 'globalPrivacyControl', {
    value: privacy.gpc ?? false,
    configurable: true,
  });
  Object.defineProperty(navigator, 'doNotTrack', {
    value: privacy.dnt ?? null,
    configurable: true,
  });
  Object.defineProperty(navigator, 'sendBeacon', {
    value: (_url: string, body: string) => beacons.push(JSON.parse(body) as Beacon),
    configurable: true,
  });
  new Function(source)();
  const form = document.querySelector('form')?.elements as unknown as Record<
    string,
    HTMLInputElement
  >;
  const banner = document.querySelector<HTMLElement>('[data-consent]') as HTMLElement;
  const click = (choice: '0' | '1') =>
    document.querySelector<HTMLButtonElement>(`[data-choice="${choice}"]`)?.click();
  return { beacons, form, banner, click };
}

describe('script des sites', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it('sans choix : bandeau affiché, mesure anonyme, seule la provenance dans l’onglet', () => {
    const { beacons, form, banner } = run();
    expect(banner.hidden).toBe(false);
    const stored = JSON.parse(sessionStorage.getItem('weboria-visite') ?? 'null') as object;
    expect(Object.keys(stored)).toEqual(['r']);
    expect(localStorage.getItem('weboria-id')).toBeNull();
    expect(beacons[0]).toMatchObject({ t: 'V', e: 1 });
    expect(beacons[0]).not.toHaveProperty('u');
    expect(form['landingPath']?.value).toBe(location.pathname);
    expect(form['pagesViewed']?.value).toBe('');
  });

  it('après « Accepter » : identifiant, visite et historique joints aux statistiques et au formulaire', () => {
    run().click('1');
    expect(JSON.parse(localStorage.getItem('weboria-consent') ?? '{}')).toMatchObject({ a: 1 });
    const { beacons, form, banner } = run();
    expect(banner.hidden).toBe(true);
    const view = beacons.find((beacon) => beacon['t'] === 'V');
    expect(view?.['u']).toMatch(/^[a-z0-9]{16,32}$/);
    expect(view?.['k']).toMatch(/^[a-z0-9]{16,32}$/);
    expect(form['pagesViewed']?.value).toBe(location.pathname);
    expect(form['visitCount']?.value).toBe('1');
    expect(Number.isNaN(Date.parse(form['firstVisitAt']?.value ?? ''))).toBe(false);
  });

  it('le choix est compté sans identifiant', () => {
    const { beacons, click } = run();
    click('1');
    expect(beacons.at(-1)).toEqual(expect.objectContaining({ t: 'A' }));
    expect(beacons.at(-1)).not.toHaveProperty('u');
  });

  it('« Refuser » efface l’identifiant et le parcours', () => {
    run().click('1');
    const { beacons, form, click } = run();
    click('0');
    expect(beacons.at(-1)).toMatchObject({ t: 'R' });
    expect(localStorage.getItem('weboria-id')).toBeNull();
    expect(Object.keys(JSON.parse(sessionStorage.getItem('weboria-visite') ?? '{}'))).toEqual([
      'r',
    ]);
    expect(form['pagesViewed']?.value).toBe('');
  });

  it('un choix de plus de 6 mois est redemandé', () => {
    localStorage.setItem(
      'weboria-consent',
      JSON.stringify({ a: 1, t: Date.now() - 200 * 86_400_000 }),
    );
    const { banner, beacons } = run();
    expect(banner.hidden).toBe(false);
    expect(beacons[0]).not.toHaveProperty('u');
  });

  it('ne mesure ni ne stocke rien si le navigateur refuse le suivi', () => {
    for (const privacy of [{ gpc: true }, { dnt: '1' }]) {
      const { beacons, form, banner } = run(privacy);
      expect(beacons).toEqual([]);
      expect(banner.hidden).toBe(true);
      expect(sessionStorage.getItem('weboria-visite')).toBeNull();
      expect(form['landingPath']?.value).toBe('');
    }
  });
});
