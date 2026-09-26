import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Card, EmptyState, PageHeader } from '@vitrio/ui';
import { AuthStore } from '../core/auth/auth-store';

/** Compte sans site (inscrit, onboarding pas encore fait). La création du site arrive à l'étape 10. */
@Component({
  selector: 'vt-no-site',
  imports: [Card, EmptyState, PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-[22px]' },
  template: `
    <vt-page-header
      [title]="'Bienvenue ' + (store.user()?.firstName ?? '')"
      subtitle="Votre compte est prêt."
    />
    <vt-card flush>
      <vt-empty-state
        icon="lucideSparkles"
        title="Créons votre site"
        description="Choisissez votre métier et l’IA rédige votre site en quelques minutes. Cette étape arrive très bientôt."
      />
    </vt-card>
  `,
})
export class NoSite {
  protected readonly store = inject(AuthStore);
}
