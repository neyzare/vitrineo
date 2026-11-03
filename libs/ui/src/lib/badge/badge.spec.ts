import { TestBed } from '@angular/core/testing';
import { LEAD_STATUSES, type LeadStatus } from '@weboria/shared-types';
import { Badge, LEAD_STATUS_BADGES, StatusBadge } from './badge';

describe('StatusBadge', () => {
  function render(status: LeadStatus): HTMLElement {
    const fixture = TestBed.createComponent(StatusBadge);
    fixture.componentRef.setInput('status', status);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('vt-badge') as HTMLElement;
  }

  it.each([
    ['NEW', 'Nouveau', 'bg-badge-blue'],
    ['TO_CALL', 'À rappeler', 'bg-badge-amber'],
    ['QUOTE_SENT', 'Devis envoyé', 'bg-badge-violet'],
    ['WON', 'Gagné', 'bg-badge-green'],
    ['LOST', 'Perdu', 'bg-badge-neutral'],
  ] as const)('affiche %s avec le libellé « %s »', (status, label, background) => {
    const badge = render(status);

    expect(badge.textContent?.trim()).toBe(label);
    expect(badge.className).toContain(background);
  });

  it('couvre tous les statuts de prospect', () => {
    expect(Object.keys(LEAD_STATUS_BADGES).sort()).toEqual([...LEAD_STATUSES].sort());
  });
});

describe('Badge', () => {
  it('utilise la teinte neutre par défaut', () => {
    const fixture = TestBed.createComponent(Badge);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).className).toContain('bg-badge-neutral');
  });
});
