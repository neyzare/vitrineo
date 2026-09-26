import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Card, EmptyState, PageHeader } from '@vitrio/ui';
import { AuthStore } from '../core/auth/auth-store';

// Accueil provisoire : remplacé par l'accueil complet (maquette AppAccueil) à l'étape 04.
@Component({
  selector: 'vt-home',
  imports: [Card, EmptyState, PageHeader],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-[22px]' },
  template: `
    <vt-page-header [title]="greeting()" [subtitle]="subtitle()" />
    <vt-card flush>
      <vt-empty-state
        icon="lucideChartLine"
        title="Votre tableau de bord arrive bientôt"
        description="Vos demandes, vos visites et vos conseils apparaîtront ici."
      />
    </vt-card>
  `,
})
export class Home {
  private readonly store = inject(AuthStore);

  protected readonly greeting = computed(() =>
    `Bonjour ${this.store.user()?.firstName ?? ''}`.trim(),
  );
  protected readonly subtitle = computed(() => this.store.activeSite()?.name ?? '');
}
