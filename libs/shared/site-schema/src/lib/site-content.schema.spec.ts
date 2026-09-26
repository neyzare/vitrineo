import { siteContentSchema } from './site-content.schema';

describe('siteContentSchema', () => {
  it('accepte la version courante', () => {
    expect(siteContentSchema.safeParse({ version: 1 }).success).toBe(true);
  });

  it('refuse une version inconnue', () => {
    expect(siteContentSchema.safeParse({ version: 2 }).success).toBe(false);
  });
});
