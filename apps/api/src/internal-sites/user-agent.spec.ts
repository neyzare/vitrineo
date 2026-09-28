import { deviceOf, isBot } from './user-agent';

describe('user-agent', () => {
  it('déduit le type d’appareil', () => {
    expect(deviceOf('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148')).toBe(
      'MOBILE',
    );
    expect(deviceOf('Mozilla/5.0 (Linux; Android 14; SM-X200) Safari/537.36')).toBe('TABLET');
    expect(deviceOf('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)')).toBe('TABLET');
    expect(deviceOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Safari/605.1.15')).toBe(
      'DESKTOP',
    );
  });

  it('écarte les robots et les clients sans navigateur', () => {
    expect(isBot('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)')).toBe(
      true,
    );
    expect(isBot('Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/120.0')).toBe(true);
    expect(isBot('curl/8.4.0')).toBe(true);
    expect(isBot(undefined)).toBe(true);
    expect(isBot('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148')).toBe(
      false,
    );
  });
});
