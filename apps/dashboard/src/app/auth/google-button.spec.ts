import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { AuthApi } from '../core/auth/auth-api';
import { GoogleButton } from './google-button';

function render(config: () => unknown, redirect?: string): HTMLAnchorElement | null {
  TestBed.configureTestingModule({ providers: [{ provide: AuthApi, useValue: { config } }] });
  const fixture = TestBed.createComponent(GoogleButton);
  fixture.componentRef.setInput('redirect', redirect);
  fixture.detectChanges();
  return (fixture.nativeElement as HTMLElement).querySelector('a');
}

describe('GoogleButton', () => {
  it('reste masqué sans configuration Google ou si l’API ne répond pas', () => {
    expect(render(() => of({ googleEnabled: false }))).toBeNull();
    TestBed.resetTestingModule();
    expect(render(() => throwError(() => new Error('réseau')))).toBeNull();
  });

  it('transmet la page demandée à l’API', () => {
    const link = render(() => of({ googleEnabled: true }), '/invitation?token=a&b=c');
    expect(link?.getAttribute('href')).toBe(
      '/api/auth/google?redirect=%2Finvitation%3Ftoken%3Da%26b%3Dc',
    );
  });
});
