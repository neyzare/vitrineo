import { TRADE_IDS, TRADES } from '@weboria/site-schema';
import { WEBORIA_ICONS } from '@weboria/ui';

describe('icônes des métiers', () => {
  it('chaque métier a une icône enregistrée dans libs/ui', () => {
    const missing = TRADE_IDS.filter((id) => !Object.hasOwn(WEBORIA_ICONS, TRADES[id].icon));
    expect(missing).toEqual([]);
  });
});
