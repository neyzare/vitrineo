import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthStore } from '../core/auth/auth-store';
import { Home } from './home';

describe('Home', () => {
  it('salue l’utilisateur et affiche le site actif', () => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AuthStore,
          useValue: {
            user: signal({ firstName: 'Julien' }),
            activeSite: signal({ name: 'Plomberie Martin' }),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(Home);
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';

    expect(text).toContain('Bonjour Julien');
    expect(text).toContain('Plomberie Martin');
  });
});
