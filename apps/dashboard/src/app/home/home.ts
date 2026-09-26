import { ChangeDetectionStrategy, Component } from '@angular/core';

// Écran provisoire, remplacé par l'accueil (maquette AppAccueil) à l'étape 04.
@Component({
  selector: 'vt-home',
  template: `
    <main class="grid min-h-screen place-items-center bg-background font-sans text-ink">
      <h1 class="font-display text-3xl font-semibold text-primary">Vitrio</h1>
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {}
