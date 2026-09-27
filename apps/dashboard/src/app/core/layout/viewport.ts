import { BreakpointObserver } from '@angular/cdk/layout';
import { inject, type Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';

/** Grand écran (breakpoint `lg` de Tailwind) : sidebar, tiroirs, kanban. */
export const DESKTOP_QUERY = '(min-width: 1024px)';

/** Vrai sur grand écran, mis à jour au redimensionnement. À appeler dans un contexte d'injection. */
export function injectIsDesktop(): Signal<boolean> {
  const observer = inject(BreakpointObserver);
  return toSignal(observer.observe(DESKTOP_QUERY).pipe(map((state) => state.matches)), {
    initialValue: observer.isMatched(DESKTOP_QUERY),
  });
}
