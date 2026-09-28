import { afterNextRender, Directive, ElementRef, inject, input } from '@angular/core';

/** Donne le focus au champ dès son affichage (champ ouvert à la demande : « Ajouter »). */
@Directive({ selector: '[vtAutofocus]' })
export class Autofocus {
  readonly enabled = input(true, { alias: 'vtAutofocus' });

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef);
    afterNextRender(() => {
      if (this.enabled()) element.nativeElement.focus();
    });
  }
}
