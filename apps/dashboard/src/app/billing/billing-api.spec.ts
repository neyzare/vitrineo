import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  type ActivatedRouteSnapshot,
  provideRouter,
  Router,
  type RouterStateSnapshot,
  type UrlTree,
} from '@angular/router';
import { AuthStore } from '../core/auth/auth-store';
import { isStripeUrl } from './billing-api';
import { featureGuard } from './feature-guard';

describe('isStripeUrl', () => {
  it('n’accepte que les pages https de Stripe', () => {
    expect(isStripeUrl('https://checkout.stripe.com/c/pay/cs_test_1')).toBe(true);
    expect(isStripeUrl('https://billing.stripe.com/p/session/1')).toBe(true);
    expect(isStripeUrl('http://checkout.stripe.com/c/pay')).toBe(false);
    expect(isStripeUrl('https://stripe.com.pirate.example/pay')).toBe(false);
    expect(isStripeUrl('pas une url')).toBe(false);
  });
});

describe('featureGuard', () => {
  function run(plan: string | null) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthStore, useValue: { activeSite: signal({ id: 's1' }) } },
      ],
    });
    const result = TestBed.runInInjectionContext(() =>
      featureGuard('leads')({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    ) as Promise<boolean | UrlTree>;
    TestBed.inject(HttpTestingController)
      .expectOne('/api/sites/s1/layout')
      .flush({ newLeads: 0, adviceTodo: 0, plan, nextReportOn: '2026-10-01', billingAlert: null });
    return result;
  }

  it('ouvre la page quand la formule comprend la fonctionnalité', async () => {
    await expect(run('pro')).resolves.toBe(true);
  });

  it('renvoie vers l’offre qui la débloque sinon', async () => {
    const result = await run('essentiel');
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe(
      '/abonnement?fonction=leads',
    );
  });
});
