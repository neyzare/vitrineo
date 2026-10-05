import { DOCUMENT } from '@angular/common';
import { inject, Injectable, RendererFactory2 } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { SITE } from './site';
import { breadcrumbJsonLd, localBusinessJsonLd, serializeJsonLd } from './structured-data';

export interface PageSeo {
  /** Titre complet de la page. */
  title: string;
  description: string;
  /** Chemin de la page (`/`, `/mentions-legales`). */
  path: string;
  /** `false` pour une page à ne pas indexer (404). */
  index?: boolean;
}

/**
 * Balises SEO d'une page : title, description, canonical, Open Graph, robots. Les URL absolues
 * viennent du domaine canonique du site, jamais du Host de la requête.
 */
@Injectable({ providedIn: 'root' })
export class Seo {
  private readonly site = inject(SITE);
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly document = inject(DOCUMENT);
  private readonly renderer = inject(RendererFactory2).createRenderer(null, null);

  apply(page: PageSeo): void {
    const url = `https://${this.site.canonicalHost}${page.path}`;
    // L'aperçu d'un brouillon n'est jamais indexé.
    if (this.site.preview) page = { ...page, index: false };
    this.title.setTitle(page.title);
    this.meta.updateTag({ name: 'description', content: page.description });
    this.meta.updateTag({
      name: 'robots',
      content: page.index === false ? 'noindex' : 'index, follow',
    });
    this.meta.updateTag({ property: 'og:type', content: 'website' });
    this.meta.updateTag({ property: 'og:locale', content: 'fr_FR' });
    this.meta.updateTag({ property: 'og:site_name', content: this.site.content.business.name });
    this.meta.updateTag({ property: 'og:title', content: page.title });
    this.meta.updateTag({ property: 'og:description', content: page.description });
    this.meta.updateTag({ property: 'og:url', content: url });
    this.meta.updateTag({ name: 'theme-color', content: this.site.primaryColor });
    this.setCanonical(page.index === false ? null : url);
  }

  /** JSON-LD de l'entreprise, ajouté une fois dans le `<head>` (via Renderer2 : textContent). */
  addStructuredData(): void {
    this.addJsonLd('entreprise', localBusinessJsonLd(this.site));
  }

  /** Fil d'Ariane d'une page d'un site multipage. */
  addBreadcrumb(page: { title: string; path: string }): void {
    this.addJsonLd('fil-ariane', breadcrumbJsonLd(this.site, page));
  }

  /** Bloc JSON-LD repéré par `data-ld` : chaque bloc est ajouté une fois, quel que soit l'ordre. */
  private addJsonLd(key: string, data: Record<string, unknown>): void {
    const head = this.document.head;
    if (head.querySelector(`script[data-ld="${key}"]`)) return;
    const script = this.renderer.createElement('script') as HTMLScriptElement;
    this.renderer.setAttribute(script, 'type', 'application/ld+json');
    this.renderer.setAttribute(script, 'data-ld', key);
    this.renderer.appendChild(script, this.renderer.createText(serializeJsonLd(data)));
    this.renderer.appendChild(head, script);
  }

  private setCanonical(url: string | null): void {
    const head = this.document.head;
    let link = head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!url) {
      if (link) this.renderer.removeChild(head, link);
      return;
    }
    if (!link) {
      link = this.renderer.createElement('link') as HTMLLinkElement;
      this.renderer.setAttribute(link, 'rel', 'canonical');
      this.renderer.appendChild(head, link);
    }
    this.renderer.setAttribute(link, 'href', url);
  }
}
