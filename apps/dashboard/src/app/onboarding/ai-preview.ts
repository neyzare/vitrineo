import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import {
  type Section,
  type SiteContent,
  type TradeContactMode,
  tradeDefinition,
  visiblePages,
} from '@vitrio/site-schema';
import type { SiteStyle } from '@vitrio/shared-types';
import { Badge, Button } from '@vitrio/ui';
import type { GenerationState } from './onboarding-api';

const CONTACT_LABELS: Readonly<Record<TradeContactMode, string>> = {
  quote: 'Formulaire de devis',
  appointment: 'Demande de rendez-vous',
  contact: 'Formulaire de contact',
};

/** Dispositions décrites en clair (maquette SiteDispositions). */
const LAYOUT_LABELS: Readonly<Record<string, string>> = {
  'hero:split': 'texte et photo côte à côte',
  'hero:photo': 'photo en plein écran',
  'hero:centered': 'texte centré',
  'services:cards': 'en cartes',
  'services:list': 'en liste',
  'services:alternating': 'texte et photo en alternance',
  'gallery:grid': 'en grille',
  'gallery:featured': 'une photo mise en avant',
  'reviews:cards': 'en cartes',
  'reviews:highlight': 'un avis mis en avant',
  'area:chips': 'communes en pastilles',
  'area:split': 'communes en colonnes',
  'contact:split': 'coordonnées et formulaire',
  'contact:centered': 'formulaire centré',
};

const STYLE_LABELS: Readonly<Record<SiteStyle, string>> = {
  MODERN: 'Moderne',
  CLASSIC: 'Classique',
  WARM: 'Chaleureux',
};

const SECTION_PREVIEW_LABELS: Partial<Record<Section['type'], string>> = {
  services: 'Services avec descriptions',
  emergency: 'Urgences 7j/7',
  gallery: 'Galerie de réalisations',
  reviews: 'Avis Google',
  area: 'Zone d’intervention',
};

/**
 * Aperçu en direct de l'étape Activité (maquette Onb2Activite) : en-tête du site tel que
 * rédigé, et sections préparées. Suit la rédaction par l'IA (en cours, terminée, échouée).
 */
@Component({
  selector: 'vt-ai-preview',
  imports: [NgIcon, Badge, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class:
      'flex w-full flex-col overflow-hidden rounded-card border border-line bg-surface lg:sticky lg:top-6 lg:w-[460px] lg:shrink-0',
  },
  template: `
    <div class="flex items-center gap-3 border-b border-line-soft px-[18px] py-3.5">
      <h2 class="flex-1 text-sm font-semibold">Aperçu en direct</h2>
      <span aria-live="polite">
        @if (generating()) {
          <vt-badge tone="violet">
            <ng-icon name="lucideLoaderCircle" size="12" class="animate-spin" aria-hidden="true" />
            Rédaction en cours…
          </vt-badge>
        } @else if (written()) {
          <vt-badge tone="violet">
            <ng-icon name="lucideSparkles" size="12" aria-hidden="true" />
            Rédigé par l’IA
          </vt-badge>
        } @else if (hero()) {
          <vt-badge tone="neutral">Textes proposés</vt-badge>
        }
      </span>
    </div>

    @if (hero(); as hero) {
      <div
        class="flex flex-col gap-2.5 bg-site-hero px-6 py-7"
        [style.background-color]="color() ?? null"
      >
        @if (hero.badge) {
          <span
            class="self-start rounded-full bg-mint px-[9px] py-[3px] text-xs font-semibold text-mint-ink"
            >{{ hero.badge }}</span
          >
        }
        <p class="font-display text-2xl leading-tight font-bold text-surface">{{ hero.title }}</p>
        <p class="text-[13px] leading-normal text-surface/80">{{ hero.subtitle }}</p>
      </div>
      <div class="flex flex-col gap-2.5 p-[18px]">
        <p class="text-[13px] text-muted">
          {{ written() ? 'L’IA a préparé' : 'Votre site comporte' }}
          {{ sections().length + 1 }} sections :
        </p>
        <ul class="flex flex-col gap-2.5">
          @for (item of sections(); track item.label) {
            <li class="flex items-start gap-2.5 text-sm leading-snug text-ink-2">
              <span
                class="mt-px flex size-[18px] shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary"
                aria-hidden="true"
              >
                <ng-icon name="lucideCheck" size="11" />
              </span>
              <span
                >{{ item.label
                }}<span class="text-muted">{{ item.layout ? ', ' + item.layout : '' }}</span></span
              >
            </li>
          }
          <li class="flex items-start gap-2.5 text-sm leading-snug">
            @if (legalDone()) {
              <span
                class="mt-px flex size-[18px] shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary"
                aria-hidden="true"
              >
                <ng-icon name="lucideCheck" size="11" />
              </span>
              <span class="text-ink-2">Mentions légales et RGPD</span>
            } @else {
              <ng-icon
                name="lucideLoaderCircle"
                size="18"
                class="shrink-0 text-badge-violet-ink"
                aria-hidden="true"
              />
              <span class="text-badge-violet-ink">Mentions légales en cours…</span>
            }
          </li>
        </ul>
        @if (composition(); as composition) {
          <!-- Composition choisie (étape 20) : style conseillé, en-tête, pages éventuelles. -->
          <dl class="mt-1 flex flex-col gap-1.5 border-t border-line-soft pt-3 text-[13px]">
            @if (composition.style) {
              <div class="flex gap-1.5">
                <dt class="text-muted">Style conseillé :</dt>
                <dd class="font-semibold text-ink-2">{{ composition.style }}</dd>
              </div>
            }
            @if (composition.hero) {
              <div class="flex gap-1.5">
                <dt class="text-muted">En-tête :</dt>
                <dd class="text-ink-2">{{ composition.hero }}</dd>
              </div>
            }
            @if (composition.pages.length) {
              <div class="flex flex-col gap-0.5">
                <dt class="text-muted">Pages prévues (formules Pro et Premium) :</dt>
                <dd class="text-ink-2">Accueil, {{ composition.pages.join(', ') }}</dd>
              </div>
            }
          </dl>
        }
        @if (notice(); as notice) {
          <p class="mt-1 rounded-field bg-panel px-3 py-2.5 text-[13px] leading-snug text-ink-2">
            {{ notice }}
          </p>
        }
        @if (canWrite()) {
          <button
            vtButton
            variant="secondary"
            size="sm"
            class="self-start"
            [attr.aria-disabled]="requesting() || null"
            (click)="write.emit()"
          >
            <ng-icon name="lucideSparkles" size="14" aria-hidden="true" />
            {{ generation()?.generation ? 'Réécrire mes textes' : 'Rédiger mes textes avec l’IA' }}
          </button>
        }
      </div>
    } @else {
      <div class="flex flex-col items-center gap-2 px-6 py-12 text-center">
        <ng-icon name="lucideSparkles" size="22" class="text-badge-violet-ink" aria-hidden="true" />
        <p class="text-sm text-muted">
          Renseignez votre activité : l’IA rédige vos textes et l’aperçu se construit ici.
        </p>
      </div>
    }
  `,
})
export class AiPreview {
  readonly generation = input<GenerationState | null>(null);
  readonly trade = input<string | null>(null);
  readonly color = input<string | null>(null);
  readonly legalDone = input(false, { transform: booleanAttribute });
  readonly requesting = input(false, { transform: booleanAttribute });
  readonly write = output<void>();

  private readonly content = computed<SiteContent | null>(() => this.generation()?.content ?? null);
  protected readonly generating = computed(() => {
    const status = this.generation()?.generation?.status;
    return status === 'QUEUED' || status === 'RUNNING';
  });
  /** Textes de l'IA, à jour des réponses. */
  protected readonly written = computed(() => {
    const state = this.generation();
    return !!state && !state.usedFallback && !this.generating();
  });

  protected readonly hero = computed(
    () => this.content()?.sections.find((section) => section.type === 'hero') ?? null,
  );

  protected readonly sections = computed(() => {
    const content = this.content();
    if (!content) return [];
    const contactMode = tradeDefinition(this.trade() ?? 'autre').contactMode;
    return content.sections
      .filter((section) => section.enabled && section.type !== 'hero' && section.type !== 'legal')
      .map((section) => ({
        label:
          section.type === 'contact'
            ? CONTACT_LABELS[contactMode]
            : (SECTION_PREVIEW_LABELS[section.type] ?? section.type),
        layout: LAYOUT_LABELS[`${section.type}:${section.variant}`] ?? null,
      }));
  });

  /** Style conseillé, disposition de l'en-tête et pages de la composition. */
  protected readonly composition = computed(() => {
    const content = this.content();
    const hero = this.hero();
    if (!content || !hero) return null;
    const style = this.generation()?.recommendedStyle;
    return {
      style: style ? STYLE_LABELS[style] : null,
      hero: LAYOUT_LABELS[`hero:${hero.variant}`] ?? null,
      // Pages qui seront affichées en Pro et Premium (une page sans contenu ne l'est pas).
      pages: visiblePages(content, true).map((page) => page.title),
    };
  });

  /** Nouvelle rédaction possible : aucune encore, réponses modifiées, ou échec. */
  protected readonly canWrite = computed(() => {
    const state = this.generation();
    if (!state || this.generating() || state.remaining === 0) return false;
    const last = state.generation;
    return !last || last.stale || last.status === 'FAILED';
  });

  protected readonly notice = computed(() => {
    const state = this.generation();
    const last = state?.generation;
    if (!state || !last || this.generating()) return null;
    if (last.status === 'FAILED') {
      return 'La rédaction automatique n’a pas abouti : voici des textes proposés, que vous pourrez modifier.';
    }
    if (last.stale) {
      return 'Vos réponses ont changé depuis la rédaction : réécrivez vos textes pour en tenir compte.';
    }
    return null;
  });
}
