import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Field, TextInput } from './form';

@Component({
  imports: [Field, TextInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <vt-field label="SIRET" controlId="siret" hint="14 chiffres" [error]="error()">
      <input vtInput id="siret" />
    </vt-field>
    <input vtInput aria-describedby="hors-champ" />
  `,
})
class Host {
  readonly error = signal<string | undefined>(undefined);
}

describe('Field', () => {
  it('relie le champ à son aide, puis à son erreur, sans attribut dans l’écran', async () => {
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const [input, outside] = fixture.nativeElement.querySelectorAll('input') as HTMLInputElement[];
    const describedText = () =>
      document.getElementById(input.getAttribute('aria-describedby') ?? '')?.textContent;

    expect(describedText()).toBe('14 chiffres');
    expect(input.hasAttribute('aria-invalid')).toBe(false);

    fixture.componentInstance.error.set('SIRET invalide.');
    await fixture.whenStable();
    expect(describedText()).toBe('SIRET invalide.');
    expect(input.getAttribute('aria-invalid')).toBe('true');

    fixture.componentInstance.error.set(undefined);
    await fixture.whenStable();
    expect(describedText()).toBe('14 chiffres');
    expect(input.hasAttribute('aria-invalid')).toBe(false);
    // Hors d'un vt-field : l'attribut de l'écran est laissé tel quel.
    expect(outside.getAttribute('aria-describedby')).toBe('hors-champ');
  });
});
