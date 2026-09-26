import { ChangeDetectionStrategy, Component } from '@angular/core';

// Page provisoire : le rendu par domaine (Host) et les templates arrivent à l'étape 06.
@Component({
  selector: 'vs-home',
  template: `
    <main class="grid min-h-screen place-items-center font-sans text-ink">
      <h1 class="font-display text-3xl font-semibold">Site Vitrio</h1>
    </main>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {}
