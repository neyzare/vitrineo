import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { Section } from '@vitrio/site-schema';
import { AboutSection } from '../sections/about-section';
import { AreaSection } from '../sections/area-section';
import { BenefitsSection } from '../sections/benefits-section';
import { ContactSection } from '../sections/contact-section';
import { EmergencySection } from '../sections/emergency-section';
import { FaqSection } from '../sections/faq-section';
import { GallerySection } from '../sections/gallery-section';
import { HeroSection } from '../sections/hero-section';
import { ProcessSection } from '../sections/process-section';
import { ReviewsSection } from '../sections/reviews-section';
import { ServicesSection } from '../sections/services-section';

/** Sections d'une page (accueil ou page d'un site multipage), dans l'ordre du contenu. */
@Component({
  selector: 'vs-section-list',
  imports: [
    AboutSection,
    AreaSection,
    BenefitsSection,
    FaqSection,
    ProcessSection,
    ContactSection,
    EmergencySection,
    GallerySection,
    HeroSection,
    ReviewsSection,
    ServicesSection,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'contents' },
  template: `
    @for (section of sections(); track section.id) {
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
        @case ('about') {
          <vs-about-section
            class="scroll-mt-20"
            role="region"
            [id]="section.id"
            [attr.aria-labelledby]="section.id + '-titre'"
            [section]="section"
          />
        }
        @case ('benefits') {
          <vs-benefits-section
            class="scroll-mt-20"
            role="region"
            [id]="section.id"
            [attr.aria-labelledby]="section.id + '-titre'"
            [section]="section"
          />
        }
        @case ('process') {
          <vs-process-section
            class="scroll-mt-20"
            role="region"
            [id]="section.id"
            [attr.aria-labelledby]="section.id + '-titre'"
            [section]="section"
          />
        }
        @case ('faq') {
          <vs-faq-section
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
export class SectionList {
  readonly sections = input.required<readonly Section[]>();
}
