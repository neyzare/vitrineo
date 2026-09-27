import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { enabledSections } from '@vitrio/site-schema';
import { Seo } from '../core/seo';
import { FORM_CONFIG, SITE } from '../core/site';
import { hasContent } from '../layout/site-header';
import { AreaSection } from '../sections/area-section';
import { ContactSection } from '../sections/contact-section';
import { EmergencySection } from '../sections/emergency-section';
import { GallerySection } from '../sections/gallery-section';
import { HeroSection } from '../sections/hero-section';
import { ReviewsSection } from '../sections/reviews-section';
import { ServicesSection } from '../sections/services-section';

/** Page d'accueil : les sections activées, dans l'ordre choisi par l'artisan. */
@Component({
  selector: 'vs-home-page',
  imports: [
    AreaSection,
    ContactSection,
    EmergencySection,
    GallerySection,
    HeroSection,
    ReviewsSection,
    ServicesSection,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (section of sections; track section.id) {
      @switch (section.type) {
        @case ('hero') {
          <vs-hero-section
            class="scroll-mt-20"
            role="region"
            [id]="section.id"
            [attr.aria-labelledby]="section.id + '-titre'"
            [section]="section"
          />
        }
        @case ('services') {
          <vs-services-section
            class="scroll-mt-20"
            role="region"
            [id]="section.id"
            [attr.aria-labelledby]="section.id + '-titre'"
            [section]="section"
          />
        }
        @case ('emergency') {
          <vs-emergency-section
            class="scroll-mt-20"
            role="region"
            [id]="section.id"
            [attr.aria-labelledby]="section.id + '-titre'"
            [section]="section"
          />
        }
        @case ('gallery') {
          <vs-gallery-section
            class="scroll-mt-20"
            role="region"
            [id]="section.id"
            [attr.aria-labelledby]="section.id + '-titre'"
            [section]="section"
          />
        }
        @case ('reviews') {
          <vs-reviews-section
            class="scroll-mt-20"
            role="region"
            [id]="section.id"
            [attr.aria-labelledby]="section.id + '-titre'"
            [section]="section"
          />
        }
        @case ('area') {
          <vs-area-section
            class="scroll-mt-20"
            role="region"
            [id]="section.id"
            [attr.aria-labelledby]="section.id + '-titre'"
            [section]="section"
          />
        }
        @case ('contact') {
          <vs-contact-section
            class="scroll-mt-20"
            role="region"
            [id]="section.id"
            [attr.aria-labelledby]="section.id + '-titre'"
            [section]="section"
          />
        }
      }
    }
  `,
})
export class HomePage {
  private readonly site = inject(SITE);
  protected readonly sections = enabledSections(this.site.content).filter(hasContent);

  constructor() {
    // Envoi du formulaire refusé : le titre de la page l'annonce aussi.
    const error = inject(FORM_CONFIG).submission ? 'Erreur : ' : '';
    const seo = this.site.content.seo;
    inject(Seo).apply({ ...seo, title: `${error}${seo.title}`, path: '/' });
  }
}
