import { Injectable, signal } from '@angular/core';

/**
 * Éléments de la coquille qu'un écran peut masquer. La fiche prospect sur mobile remplace la
 * barre d'onglets par sa propre barre d'actions (maquette MobileFiche) : la barre d'onglets
 * est alors retirée, pas seulement recouverte, pour sortir du parcours clavier.
 */
@Injectable({ providedIn: 'root' })
export class ShellChrome {
  readonly bottomNavHidden = signal(false);
}
