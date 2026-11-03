import { DOCUMENT } from '@angular/common';
import { inject, Injectable, RendererFactory2 } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { LANDING_ENV } from './landing-env';

export interface PageSeo {
  /** Titre complet de la page. */
  title: string;
  description: string;
  /** Chemin de la page (`/`, `/mentions-legales`). */
  path: string;
  /** `false` pour une page à ne pas indexer (404). */
  index?: boolean;
  /** Données structurées schema.org de la page. */
  jsonLd?: readonly object[];
}

/** Image de partage (1200 x 630), dans public/. */
export const OG_IMAGE_PATH = '/og-image.png';

/**
 * Balises SEO d'une page pré-rendue : title, description, robots, canonical, Open Graph,
 * Twitter et JSON-LD. Les URL absolues viennent de `LANDING_SITE_URL`.
 */
@Injectable({ providedIn: 'root' })
export class Seo {
  private readonly env = inject(LANDING_ENV);
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly document = inject(DOCUMENT);
  private readonly renderer = inject(RendererFactory2).createRenderer(null, null);

  apply(page: PageSeo): void {
    const url = `${this.env.siteUrl}${page.path === '/' ? '/' : page.path}`;
    const image = `${this.env.siteUrl}${OG_IMAGE_PATH}`;
    this.title.setTitle(page.title);
    const tags: Record<string, string>[] = [
      { name: 'description', content: page.description },
      { name: 'robots', content: page.index === false ? 'noindex' : 'index, follow' },
      { property: 'og:type', content: 'website' },
      { property: 'og:locale', content: 'fr_FR' },
      { property: 'og:site_name', content: 'Weboria' },
      { property: 'og:title', content: page.title },
      { property: 'og:description', content: page.description },
      { property: 'og:url', content: url },
      { property: 'og:image', content: image },
      { property: 'og:image:width', content: '1200' },
      { property: 'og:image:height', content: '630' },
      { property: 'og:image:alt', content: 'Weboria, votre site pro en ligne en 10 minutes' },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: page.title },
      { name: 'twitter:description', content: page.description },
      { name: 'twitter:image', content: image },
    ];
    for (const tag of tags) this.meta.updateTag(tag);
    this.setCanonical(page.index === false ? null : url);
    for (const data of page.jsonLd ?? []) this.addJsonLd(data);
  }

  private addJsonLd(data: object): void {
    const script = this.renderer.createElement('script') as HTMLScriptElement;
    this.renderer.setAttribute(script, 'type', 'application/ld+json');
    this.renderer.appendChild(script, this.renderer.createText(serializeJsonLd(data)));
    this.renderer.appendChild(this.document.head, script);
  }

  private setCanonical(url: string | null): void {
    if (!url) return;
    const link = this.renderer.createElement('link') as HTMLLinkElement;
    this.renderer.setAttribute(link, 'rel', 'canonical');
    this.renderer.setAttribute(link, 'href', url);
    this.renderer.appendChild(this.document.head, link);
  }
}

/** JSON sûr dans une balise `<script>` (pas de fermeture prématurée ni d'entité HTML). */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}
