import { TRADE_IDS, TRADES } from '@vitrio/site-schema';
import { VITRIO_ICONS } from '@vitrio/ui';

describe('icônes des métiers', () => {
  it('chaque métier a une icône enregistrée dans libs/ui', () => {
    const missing = TRADE_IDS.filter((id) => !Object.hasOwn(VITRIO_ICONS, TRADES[id].icon));
    expect(missing).toEqual([]);
  });
});
