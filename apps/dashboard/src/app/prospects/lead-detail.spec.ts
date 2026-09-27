import { pageName } from './lead-detail';

describe('pageName', () => {
  it('rend lisibles les chemins des pages vues', () => {
    expect(pageName('/')).toBe('Accueil');
    expect(pageName('/chauffe-eau')).toBe('Chauffe eau');
    expect(pageName('/services/depannage-fuite?utm=x')).toBe('Depannage fuite');
    expect(pageName('/%E0%A4%A')).toBe('%E0%A4%A');
  });
});
