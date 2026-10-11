import type { Request, Response } from 'express';
import { securityHeaders } from './security-headers';

describe('en-têtes de sécurité des sites', () => {
  it('interdit l’affichage dans un cadre tiers et le reniflage de type, impose HTTPS', () => {
    const headers: Record<string, string> = {};
    const res = { setHeader: (name: string, value: string) => (headers[name] = value) };
    const next = vi.fn();
    securityHeaders({} as Request, res as unknown as Response, next);
    expect(headers).toMatchObject({
      'x-content-type-options': 'nosniff',
      'strict-transport-security': 'max-age=31536000',
    });
    expect(headers['content-security-policy']).toContain("frame-ancestors 'self'");
    expect(next).toHaveBeenCalled();
  });
});
