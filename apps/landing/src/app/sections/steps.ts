import { ChangeDetectionStrategy, Component } from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import { Badge } from '@weboria/ui';
import { SectionHeading } from './section-heading';

/** Trois étapes de création (maquette Main), chacune illustrée par un aperçu. */
@Component({
  selector: 'vl-steps',
  imports: [NgIcon, Badge, SectionHeading],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block bg-surface' },
  template: `
    <section
      class="mx-auto flex w-full max-w-[1248px] flex-col items-center gap-12 px-6 py-16 lg:py-24"
      aria-labelledby="etapes-title"
    >
      <vl-section-heading
        headingId="etapes-title"
        title="Trois étapes, aucune compétence technique"
        subtitle="Pas de code, pas d’hébergeur à choisir, pas d’extension à mettre à jour."
      />
      <ol class="grid w-full gap-5 lg:grid-cols-3">
        <li class="flex flex-col gap-4 rounded-card border border-line bg-surface p-7">
          <span class="font-display text-[15px] font-extrabold tracking-[-0.02em] text-primary"
            >Étape 1</span
          >
          <h3 class="font-display text-2xl leading-[normal] font-bold tracking-[-0.02em]">
            Choisissez votre métier
          </h3>
          <p class="text-[15px] leading-[1.55] text-muted">
            Des modèles pensés pour chaque profession : bouton d’appel, devis, rendez-vous, zone
            d’intervention.
          </p>
          <div class="mt-auto flex gap-2 rounded-tile bg-background p-3.5" aria-hidden="true">
            @for (trade of ['Plombier', 'Coiffeur', 'Kiné']; track trade; let first = $first) {
              <span
                class="inline-flex h-[30px] items-center rounded-full border px-3.5 text-xs font-semibold"
                [class]="
                  first
                    ? 'border-ink bg-ink text-surface'
                    : 'border-field-border bg-surface text-ink-2'
                "
                >{{ trade }}</span
              >
            }
          </div>
        </li>
        <li class="flex flex-col gap-4 rounded-card border border-line bg-surface p-7">
          <span class="font-display text-[15px] font-extrabold tracking-[-0.02em] text-primary"
            >Étape 2</span
          >
          <h3 class="font-display text-2xl leading-[normal] font-bold tracking-[-0.02em]">
            Répondez à quelques questions
          </h3>
          <p class="text-[15px] leading-[1.55] text-muted">
            L’IA rédige vos textes, vos services et votre page contact. Vous relisez et ajustez.
          </p>
          <div
            class="mt-auto flex flex-col gap-2 rounded-tile bg-background p-3.5"
            aria-hidden="true"
          >
            <span class="flex items-center gap-1.5 text-xs font-semibold text-badge-violet-ink">
              <ng-icon name="lucideSparkles" size="14" />
              Rédaction de vos textes
            </span>
            <span class="h-2 rounded-full bg-line"></span>
            <span class="h-2 w-[65%] rounded-full bg-line"></span>
          </div>
        </li>
        <li class="flex flex-col gap-4 rounded-card border border-line bg-surface p-7">
          <span class="font-display text-[15px] font-extrabold tracking-[-0.02em] text-primary"
            >Étape 3</span
          >
          <h3 class="font-display text-2xl leading-[normal] font-bold tracking-[-0.02em]">
            Choisissez votre domaine
          </h3>
          <p class="text-[15px] leading-[1.55] text-muted">
            Nom de domaine, certificat SSL et mise en ligne automatiques. Votre site est visible en
            quelques minutes.
          </p>
          <div
            class="mt-auto flex items-center gap-2 rounded-tile bg-background p-3.5"
            aria-hidden="true"
          >
            <span class="flex-1 text-sm font-semibold">plomberie-martin.fr</span>
            <vt-badge tone="green">Disponible</vt-badge>
          </div>
        </li>
      </ol>
      <figure class="flex w-full max-w-[960px] flex-col gap-4">
        <!-- Tournée par \`pnpm nx demo-video e2e\` (apps/e2e/src/demo). Sans son. -->
        <video
          class="aspect-video w-full rounded-card border border-line bg-background"
          controls
          muted
          playsinline
          preload="none"
          poster="/demo/creation-site.jpg"
          width="1280"
          height="720"
          aria-describedby="video-demo-description"
        >
          <source src="/demo/creation-site.mp4" type="video/mp4" />
        </video>
        <figcaption class="flex flex-col gap-1 text-center">
          <span class="font-display text-lg font-bold tracking-[-0.02em]"
            >Voir un site se créer, du début à la fin</span
          >
          <span id="video-demo-description" class="text-[15px] leading-[1.55] text-muted">
            Vidéo sans son, moins d’une minute : création du compte, choix du métier, description de
            l’activité, couleurs, adresse du site, formule, mise en ligne, puis une demande de devis
            envoyée depuis le site qui arrive dans l’espace de l’artisan.
          </span>
        </figcaption>
      </figure>
    </section>
  `,
})
export class Steps {}
