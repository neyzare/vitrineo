import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { hasContent, sectionsOfPage } from '@weboria/site-schema';
import { Seo } from '../core/seo';
import { FORM_CONFIG, SITE } from '../core/site';
import { isSignature } from '../signature/signature';
import { SignatureIntro } from '../signature/signature-intro';
import { SignatureMarquee } from '../signature/signature-marquee';
import { SignatureProcess } from '../signature/signature-process';
import { SectionList } from './section-list';

/**
 * Page d'accueil : les sections activées, dans l'ordre choisi par l'artisan ; sur un site
 * multipage, seulement celles qui ne sont sur aucune autre page.
 */
@Component({
  selector: 'vs-home-page',
  imports: [SectionList, SignatureIntro, SignatureMarquee, SignatureProcess],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (signature) {
      <!-- Styles Premium : blocs signature entre l'en-tête, le contenu et le contact. -->
      <vs-section-list [sections]="head" />
      <vs-signature-marquee />
      <vs-signature-intro />
      <vs-section-list [sections]="body" />
      <vs-signature-process />
      <vs-section-list [sections]="tail" />
    } @else {
      <vs-section-list [sections]="sections" />
    }
  `,
})
export class HomePage {
  private readonly site = inject(SITE);
  protected readonly sections = sectionsOfPage(
    this.site.content,
    null,
    this.site.multiPage === true,
  ).filter(hasContent);
  protected readonly signature = isSignature(this.site.style);
  protected readonly head = this.sections.filter((section) => section.type === 'hero');
  protected readonly tail = this.sections.filter((section) => section.type === 'contact');
  protected readonly body = this.sections.filter(
    (section) => section.type !== 'hero' && section.type !== 'contact',
  );

  constructor() {
    // Envoi du formulaire refusé : le titre de la page l'annonce aussi.
    const error = inject(FORM_CONFIG).submission ? 'Erreur : ' : '';
    const seo = this.site.content.seo;
    inject(Seo).apply({ ...seo, title: `${error}${seo.title}`, path: '/' });
  }
}
