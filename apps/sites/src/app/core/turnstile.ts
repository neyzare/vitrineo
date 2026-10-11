import { DOCUMENT } from '@angular/common';
import { inject, RendererFactory2 } from '@angular/core';

/**
 * Script Turnstile (Cloudflare), ajouté une fois dans le <head> quand il est configuré
 * (formulaire de devis, réservation). À appeler dans un contexte d'injection.
 */
export function addTurnstileScript(): void {
  const document = inject(DOCUMENT);
  if (document.head.querySelector('script[data-turnstile]')) return;
  const renderer = inject(RendererFactory2).createRenderer(null, null);
  const script = renderer.createElement('script') as HTMLScriptElement;
  renderer.setAttribute(script, 'src', 'https://challenges.cloudflare.com/turnstile/v0/api.js');
  renderer.setAttribute(script, 'async', '');
  renderer.setAttribute(script, 'defer', '');
  renderer.setAttribute(script, 'data-turnstile', '');
  renderer.appendChild(document.head, script);
}
