import { forgetPendingModel, pendingModel, rememberModelFromUrl } from './pending-model';

describe('modèle de la landing en attente', () => {
  beforeEach(() => forgetPendingModel());

  it('garde un modèle connu lu dans l’adresse, ignore un identifiant inconnu', () => {
    rememberModelFromUrl('?modele=inconnu');
    expect(pendingModel()).toBeNull();
    rememberModelFromUrl('?modele=eclat&utm_source=x');
    expect(pendingModel()).toBe('eclat');
  });

  it('oublie le choix au bout de 7 jours', () => {
    const now = Date.now();
    rememberModelFromUrl('?modele=socle', now);
    expect(pendingModel(now + 6 * 24 * 3_600_000)).toBe('socle');
    expect(pendingModel(now + 8 * 24 * 3_600_000)).toBeNull();
    expect(pendingModel(now)).toBeNull();
  });

  it('ignore une valeur illisible laissée dans le stockage', () => {
    localStorage.setItem('weboria:modele', 'eclat');
    expect(pendingModel()).toBeNull();
  });
});
