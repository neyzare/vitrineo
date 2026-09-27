import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Button, type ButtonSize, type ButtonVariant } from './button';

@Component({
  imports: [Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button
      vtButton
      [variant]="variant()"
      [size]="size()"
      class="w-full"
      type="button"
      [disabled]="disabled()"
    >
      Appeler
    </button>
    <a vtButton variant="secondary" href="/prospects">Voir</a>
  `,
})
class Host {
  readonly variant = signal<ButtonVariant>('primary');
  readonly size = signal<ButtonSize>('md');
  readonly disabled = signal(false);
}

describe('Button', () => {
  function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    const link = fixture.nativeElement.querySelector('a') as HTMLAnchorElement;
    return { fixture, button, link };
  }

  it('garde l’élément natif et applique la variante principale par défaut', () => {
    const { button, link } = setup();

    expect(button.tagName).toBe('BUTTON');
    expect(button.dataset['variant']).toBe('primary');
    expect(button.className).toContain('bg-primary');
    expect(link.getAttribute('href')).toBe('/prospects');
    expect(link.className).toContain('border-field-border');
  });

  it('change de variante et de taille', () => {
    const { fixture, button } = setup();

    fixture.componentInstance.variant.set('danger');
    fixture.componentInstance.size.set('lg');
    fixture.detectChanges();

    expect(button.className).toContain('bg-danger-soft');
    expect(button.className).not.toContain('bg-primary ');
    expect(button.className).toContain('h-[54px]');
  });

  it('conserve les classes passées par l’appelant', () => {
    const { button } = setup();

    expect(button.className).toContain('w-full');
  });

  it('peut être désactivé', () => {
    const { fixture, button } = setup();

    fixture.componentInstance.disabled.set(true);
    fixture.detectChanges();

    expect(button.disabled).toBe(true);
  });
});
