import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { sectionsOfPage } from '@vitrio/site-schema';
import { Seo } from '../core/seo';
import { FORM_CONFIG, SITE } from '../core/site';
import { hasContent } from '../layout/site-header';
import { SectionList } from './section-list';

/**
 * Page d'accueil : les sections activées, dans l'ordre choisi par l'artisan ; sur un site
 * multipage, seulement celles qui ne sont sur aucune autre page.
 */
@Component({
  selector: 'vs-home-page',
  imports: [SectionList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<vs-section-list [sections]="sections" />`,
})
export class HomePage {
  private readonly site = inject(SITE);
  protected readonly sections = sectionsOfPage(
    this.site.content,
    null,
    this.site.multiPage === true,
  ).filter(hasContent);

  constructor() {
    // Envoi du formulaire refusé : le titre de la page l'annonce aussi.
    const error = inject(FORM_CONFIG).submission ? 'Erreur : ' : '';
    const seo = this.site.content.seo;
    inject(Seo).apply({ ...seo, title: `${error}${seo.title}`, path: '/' });
  }
}
