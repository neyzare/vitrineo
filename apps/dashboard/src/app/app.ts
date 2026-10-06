import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { rememberModelFromUrl } from './onboarding/pending-model';

@Component({
  selector: 'vt-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  constructor() {
    // Modèle choisi sur la landing : gardé jusqu'à la création du site (inscription).
    rememberModelFromUrl(window.location.search);
  }
}
