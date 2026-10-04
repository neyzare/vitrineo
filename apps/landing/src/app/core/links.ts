import { inject, Injectable } from '@angular/core';
import { LANDING_CONTENT } from '../../landing.config';
import { LANDING_ENV } from './landing-env';

/** Liens vers le tableau de bord et libellés d'appel à l'action, communs aux sections. */
@Injectable({ providedIn: 'root' })
export class LandingLinks {
  private readonly env = inject(LANDING_ENV);
  readonly content = LANDING_CONTENT;

  readonly signup = `${this.env.appUrl}/creer-mon-site`;
  readonly login = `${this.env.appUrl}/connexion`;
  /** « gratuitement » seulement s'il existe un essai gratuit. */
  readonly ctaLabel = this.content.trialDays ? 'Créer mon site gratuitement' : 'Créer mon site';
}
