import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Button } from '@weboria/ui';
import { AuthLayout } from '../auth/auth-layout';

/** Après la demande de suppression : le site est hors ligne, l'effacement suit. */
@Component({
  selector: 'vt-account-deleted',
  imports: [RouterLink, AuthLayout, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <vt-auth-layout
      heading="Suppression en cours"
      subheading="Votre site est hors ligne et votre abonnement est résilié."
    >
      <p class="text-sm leading-[1.55] text-ink-2">
        Vos données (prospects, statistiques, contenus et photos) sont en cours d’effacement. Vous
        recevrez un e-mail de confirmation dès que c’est terminé.
      </p>
      <a vtButton variant="secondary" routerLink="/">Retour à l’accueil</a>
    </vt-auth-layout>
  `,
})
export class AccountDeleted {}
