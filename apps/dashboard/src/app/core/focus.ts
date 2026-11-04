import { afterNextRender, ElementRef, inject, Injector } from '@angular/core';

/**
 * Focus donné après le prochain rendu à un élément du composant (`selector`), quand celui qui
 * l'avait disparaît ou qu'un contenu s'ouvre ailleurs : clavier et lecteur d'écran suivent.
 */
export function injectFocusLater(): (selector: string) => void {
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const injector = inject(Injector);
  return (selector) =>
    afterNextRender(() => host.querySelector<HTMLElement>(selector)?.focus(), { injector });
}
