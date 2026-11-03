import { TestBed } from '@angular/core/testing';
import type { DomainSuggestion } from '@weboria/shared-types';
import { DomainSuggestions } from './domain-suggestions';

const SUGGESTIONS: DomainSuggestion[] = [
  { hostname: 'plomberie-martin.fr', available: true, included: true, reason: null },
  { hostname: 'plombier-orleans.fr', available: false, included: false, reason: 'Déjà pris' },
  {
    hostname: 'plomberie-martin.io',
    available: true,
    included: false,
    reason: 'Non inclus dans la formule',
  },
];

describe('DomainSuggestions', () => {
  function render() {
    const fixture = TestBed.createComponent(DomainSuggestions);
    fixture.componentRef.setInput('suggestions', SUGGESTIONS);
    fixture.detectChanges();
    return fixture;
  }

  it('ne rend sélectionnables que les noms inclus, sans répéter le badge', () => {
    const fixture = render();
    const rows = [...(fixture.nativeElement as HTMLElement).querySelectorAll('label')];
    const radios = rows.map((row) => row.querySelector('input') as HTMLInputElement);
    expect(radios.map((radio) => radio.disabled)).toEqual([false, true, true]);
    // Nom, badge, colonne de droite : chaque colonne est un élément à part.
    const columns = rows.map((row) =>
      [...row.children].slice(1).map((cell) => cell.textContent?.trim()),
    );
    expect(columns).toEqual([
      ['plomberie-martin.fr', 'Disponible', 'Inclus'],
      ['plombier-orleans.fr', 'Déjà pris', 'Indisponible'],
      ['plomberie-martin.io', 'Non inclus', 'Hors formule'],
    ]);
  });

  it('remonte le nom choisi', () => {
    const fixture = render();
    const radio = (fixture.nativeElement as HTMLElement).querySelector('input') as HTMLInputElement;
    radio.click();
    expect(fixture.componentInstance.selected()).toBe('plomberie-martin.fr');
  });
});
