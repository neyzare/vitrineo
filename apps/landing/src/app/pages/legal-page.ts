import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import {
  LEGAL_DOCUMENTS_REVIEWED,
  LEGAL_NOTICE,
  type LegalDocument,
  PRIVACY_POLICY,
  TERMS_OF_SALE,
} from '@weboria/shared-types';
import { Seo } from '../core/seo';

export const LEGAL_PAGES: Readonly<
  Record<string, { document: LegalDocument; description: string }>
> = {
  'mentions-legales': {
    document: LEGAL_NOTICE,
    description: 'Mentions légales de Weboria : éditeur, hébergement et propriété intellectuelle.',
  },
  confidentialite: {
    document: PRIVACY_POLICY,
    description:
      'Comment Weboria traite les données de ses clients et des visiteurs de leurs sites.',
  },
  cgv: {
    document: TERMS_OF_SALE,
    description: 'Conditions générales de vente de l’abonnement Weboria.',
  },
};

/** Page légale d'un chemin de route ; chaque route légale a son entrée dans LEGAL_PAGES. */
function legalPage(path: string): { document: LegalDocument; description: string } {
  const page = LEGAL_PAGES[path];
  if (!page) throw new Error(`Page légale inconnue : ${path}`);
  return page;
}

const dateFormat = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Page légale (texte partagé avec le tableau de bord), avertissement tant qu'elle n'est pas validée. */
@Component({
  selector: 'vl-legal-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block bg-background px-6 py-12 lg:py-16' },
  template: `
    <article class="mx-auto flex max-w-[760px] flex-col gap-6">
      @if (!reviewed) {
        <p
          class="rounded-card border border-accent-border bg-accent-soft px-4 py-3 text-sm font-medium text-ink"
          role="note"
        >
          Document provisoire, en cours de relecture juridique.
        </p>
      }
      <header class="flex flex-col gap-2">
        <h1 class="font-display text-[32px] font-bold tracking-[-0.02em] text-ink lg:text-[40px]">
          {{ page.document.title }}
        </h1>
        <p class="text-sm text-muted">Dernière mise à jour : {{ updatedOn }}</p>
      </header>
      <div class="flex flex-col gap-7 rounded-card border border-line bg-surface p-6 sm:p-8">
        @for (section of page.document.sections; track section.title) {
          <section class="flex flex-col gap-2.5">
            <h2 class="text-lg font-semibold text-ink">{{ section.title }}</h2>
            @for (paragraph of section.paragraphs; track $index) {
              <p class="text-[15px] leading-[1.65] text-ink-2">{{ paragraph }}</p>
            }
            @if (section.items) {
              <ul class="flex list-disc flex-col gap-1.5 pl-5 text-[15px] leading-[1.6] text-ink-2">
                @for (item of section.items; track $index) {
                  <li>{{ item }}</li>
                }
              </ul>
            }
          </section>
        }
      </div>
    </article>
  `,
})
export class LegalPage {
  private readonly path = inject(ActivatedRoute).snapshot.routeConfig?.path ?? '';
  protected readonly reviewed = LEGAL_DOCUMENTS_REVIEWED;
  protected readonly page = legalPage(this.path);
  protected readonly updatedOn = dateFormat.format(
    new Date(`${this.page.document.updatedOn}T00:00:00Z`),
  );

  constructor() {
    const path = this.path;
    inject(Seo).apply({
      title: `${this.page.document.title} - Weboria`,
      description: this.page.description,
      path: `/${path}/`,
    });
  }
}
