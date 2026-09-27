import { classifyTrafficSource } from './lead-form';

describe('classifyTrafficSource', () => {
  it.each([
    [undefined, 'DIRECT'],
    ['pas une url', 'DIRECT'],
    ['https://www.google.com/', 'GOOGLE_SEARCH'],
    ['https://www.google.fr/', 'GOOGLE_SEARCH'],
    ['https://www.google.com/maps/place/Plomberie', 'GOOGLE_MAPS'],
    ['https://maps.app.goo.gl/abc', 'GOOGLE_MAPS'],
    ['https://l.facebook.com/l.php', 'SOCIAL'],
    ['https://www.instagram.com/', 'SOCIAL'],
    ['https://www.bing.com/', 'OTHER'],
    ['https://google.evil.com/', 'OTHER'],
    ['https://www.google.co.uk/', 'GOOGLE_SEARCH'],
    ['android-app://com.google.android.googlequicksearchbox/', 'GOOGLE_SEARCH'],
  ] as const)('%s → %s', (referrer, source) => {
    expect(classifyTrafficSource(referrer)).toBe(source);
  });

  it('compte le site lui-même comme accès direct', () => {
    expect(
      classifyTrafficSource('https://plomberie-martin.fr/contact', 'plomberie-martin.fr'),
    ).toBe('DIRECT');
  });
});
