import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Toggle } from './toggle';

@Component({
  imports: [Toggle, ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <vt-toggle aria-label="E-mail à chaque demande" [(checked)]="email" />
    <vt-toggle aria-label="SMS urgents" [formControl]="sms" />
  `,
})
class Host {
  readonly email = signal(true);
  readonly sms = new FormControl(false, { nonNullable: true });
}

describe('Toggle', () => {
  function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const switches = fixture.nativeElement.querySelectorAll('button[role="switch"]');
    const email = switches.item(0) as HTMLButtonElement;
    const sms = switches.item(1) as HTMLButtonElement;
    return { fixture, email, sms };
  }

  it('expose un interrupteur accessible avec son libellé et son état', () => {
    const { email } = setup();

    expect(email.getAttribute('aria-label')).toBe('E-mail à chaque demande');
    expect(email.getAttribute('aria-checked')).toBe('true');
  });

  it('ne pose ses classes que sur le bouton, jamais sur l’hôte en display: contents', () => {
    const { email } = setup();
    const host = email.closest('brn-switch') as HTMLElement;
    expect(host.className).toBe('');
    expect(email.className).toContain('rounded-full');
  });

  it('bascule au clic et met à jour la liaison [(checked)]', () => {
    const { fixture, email } = setup();

    email.click();
    fixture.detectChanges();

    expect(email.getAttribute('aria-checked')).toBe('false');
    expect(fixture.componentInstance.email()).toBe(false);
  });

  it('fonctionne avec un formulaire réactif', () => {
    const { fixture, sms } = setup();

    sms.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.sms.value).toBe(true);

    fixture.componentInstance.sms.setValue(false);
    fixture.detectChanges();
    expect(sms.getAttribute('aria-checked')).toBe('false');

    fixture.componentInstance.sms.disable();
    fixture.detectChanges();
    expect(sms.disabled).toBe(true);
  });
});
