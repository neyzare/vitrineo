import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LEGAL_DOCUMENTS_REVIEWED, PRIVACY_POLICY } from '@vitrio/shared-types';

/**
 * Politique de confidentialité de Vitrio (page publique, modèle à valider). Texte partagé
 * avec la landing : `PRIVACY_POLICY` dans libs/shared/types.
 */
@Component({
  selector: 'vt-privacy-page',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-h-dvh bg-background px-4 py-10 sm:px-8' },
  template: `
    <main class="mx-auto flex max-w-[720px] flex-col gap-6">
      <a routerLink="/" class="flex w-fit items-center gap-2.5" aria-label="Vitrio, accueil">
        <span
          class="flex size-8 items-center justify-center rounded-nav bg-primary font-display text-lg font-extrabold tracking-[-0.02em] text-surface"
          aria-hidden="true"
          >V</span
        >
        <span class="font-display text-xl font-bold tracking-[-0.02em] text-ink" aria-hidden="true"
          >Vitrio</span
        >
      </a>

      @if (!reviewed) {
        <p
          class="rounded-card border border-accent-border bg-accent-soft px-4 py-3 text-sm font-medium text-ink"
          role="note"
        >
          Document provisoire, en cours de relecture juridique.
        </p>
      }

      <div class="flex flex-col gap-2">
        <h1 class="font-display text-[30px] font-bold tracking-[-0.02em] text-ink">
          Politique de confidentialité
        </h1>
        <p class="text-sm text-muted">Dernière mise à jour : 4 octobre 2026</p>
      </div>

      <div class="flex flex-col gap-6 rounded-card border border-line bg-surface p-5 sm:p-8">
        @for (section of sections; track section.title) {
          <section class="flex flex-col gap-2.5">
            <h2 class="text-base font-semibold text-ink">{{ section.title }}</h2>
            @for (paragraph of section.paragraphs; track $index) {
              <p class="text-[15px] leading-[1.6] text-ink-2">{{ paragraph }}</p>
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
    </main>
  `,
})
export class PrivacyPage {
  protected readonly reviewed = LEGAL_DOCUMENTS_REVIEWED;
  protected readonly sections = PRIVACY_POLICY.sections;
}
