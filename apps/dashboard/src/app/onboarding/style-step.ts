import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import {
  AMBIANCE_PHOTO_COUNTS,
  type Media,
  siteModel,
  type StyleStep as StyleAnswers,
} from '@weboria/site-schema';
import {
  OFFERED_SITE_STYLES,
  type PlanId,
  SITE_STYLE_DETAILS,
  STYLE_DEFAULT_FONTS,
  stylePlan,
  MEDIA_UPLOAD_TYPES,
  SITE_COLOR_NAMES,
  SITE_COLOR_PALETTE,
  type SiteColor,
  type SiteFont,
  type SiteStyle,
} from '@weboria/shared-types';
import { Badge, Button, Chip, cn, type Tone } from '@weboria/ui';
import { apiErrorMessage } from '../core/http-errors';
import { PhotoUploadError, SiteEditorApi } from '../site-editor/site-editor-api';
import { OnboardingFooter, OnboardingHeading } from './onboarding-footer';
import { OnboardingStore } from './onboarding-store';

/** Formule d'un style, en badge sur sa carte (rien pour l'Essentiel). */
const PLAN_BADGES: Readonly<Record<PlanId, { label: string; tone: Tone } | null>> = {
  essentiel: null,
  pro: { label: 'Pro', tone: 'blue' },
  premium: { label: 'Premium', tone: 'amber' },
};

const FONTS: readonly { id: SiteFont; label: string }[] = [
  { id: 'MODERN', label: 'Moderne' },
  { id: 'ELEGANT', label: 'Élégante' },
  { id: 'ROUNDED', label: 'Arrondie' },
  { id: 'CONDENSED', label: 'Condensée' },
  { id: 'EDITORIAL', label: 'Éditoriale' },
  { id: 'GROTESK', label: 'Graphique' },
  { id: 'LUXE', label: 'Raffinée' },
  { id: 'DISPLAY', label: 'Affiche' },
];

/** Étape 3 : style, couleur, typographie et logo (maquette Onb3Style). */
@Component({
  selector: 'vt-style-step',
  imports: [NgIcon, Badge, Button, Chip, OnboardingFooter, OnboardingHeading],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-1 flex-col' },
  template: `
    <div class="flex flex-1 flex-col items-center gap-[26px] px-5 py-8 lg:px-40 lg:py-10">
      <vt-onboarding-heading
        title="Choisissez votre style"
        subtitle="Vous pourrez changer de style et de couleurs à tout moment, sans perdre vos textes."
      />

      @if (model(); as model) {
        <!-- Modèle choisi sur la landing (étape 21) : sa mise en page sera reprise. -->
        <section
          class="flex w-full max-w-[1040px] flex-col gap-3 rounded-card border border-primary-border bg-primary-soft px-5 py-4 sm:flex-row sm:items-center"
          aria-label="Modèle choisi"
        >
          <div class="flex flex-1 flex-col gap-0.5">
            <p class="text-[15px] font-semibold text-ink">Modèle choisi : {{ model.name }}</p>
            <p class="text-[13px] text-ink-2">
              Votre site reprendra sa mise en page ; l’IA rédige vos textes. {{ model.description }}
            </p>
          </div>
          <button vtButton variant="secondary" size="sm" (click)="removeModel()">
            Retirer le modèle
          </button>
        </section>
      }
      <div
        class="grid w-full max-w-[1040px] gap-[18px] md:grid-cols-3"
        role="group"
        aria-label="Style"
      >
        @for (option of styles(); track option.id) {
          <button
            type="button"
            [class]="styleClass(option.id)"
            [attr.aria-pressed]="value().style === option.id"
            (click)="selectStyle(option.id)"
          >
            <span
              class="flex flex-col overflow-hidden rounded-field border border-line-soft"
              aria-hidden="true"
            >
              <span class="flex h-6 items-center gap-1.5 bg-surface px-2.5">
                <span class="h-1.5 w-[50px] rounded-full bg-ink"></span>
                <span class="flex-1"></span>
                <span class="h-3 w-9 rounded-[4px]" [style.background]="option.button"></span>
              </span>
              <span
                class="flex h-[120px] flex-col gap-2 p-[18px]"
                [style.background]="option.background"
              >
                <span class="h-3 w-[70%] rounded-[3px]" [style.background]="option.ink"></span>
                <span
                  class="h-3 w-1/2 rounded-[3px] opacity-70"
                  [style.background]="option.ink"
                ></span>
                <span
                  class="mt-2 h-[18px] w-[60px] rounded-[5px]"
                  [style.background]="option.button"
                ></span>
              </span>
            </span>
            <span class="flex items-center justify-between gap-2 px-1">
              <span class="text-[15px] font-semibold">{{ option.label }}</span>
              <span class="flex gap-1.5">
                @if (option.plan; as plan) {
                  <vt-badge [tone]="plan.tone">{{ plan.label }}</vt-badge>
                }
                @if (value().style === option.id) {
                  <vt-badge tone="green">Choisi</vt-badge>
                } @else if (recommended() === option.id) {
                  <vt-badge tone="violet">Conseillé</vt-badge>
                }
              </span>
            </span>
            <span class="px-1 pb-1 text-[13px] text-muted">{{ option.description }}</span>
          </button>
        }
      </div>
      <p class="-mt-3 w-full max-w-[1040px] text-[13px] text-muted">
        Les styles Pro et Premium demandent la formule correspondante, choisie à la dernière étape.
      </p>

      <div class="grid w-full max-w-[1040px] gap-[18px] md:grid-cols-3">
        <section
          class="flex flex-col gap-3.5 rounded-card border border-line bg-surface p-5"
          aria-labelledby="style-color"
        >
          <h2 id="style-color" class="text-base font-semibold">Couleur principale</h2>
          <div class="flex flex-wrap gap-2.5">
            @for (color of palette; track color) {
              <button
                type="button"
                class="size-10 cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
                [class]="isColor(color) ? 'border-[3px] border-surface ring-2 ring-ink' : ''"
                [style.background-color]="color"
                [attr.aria-label]="colorName(color)"
                [attr.aria-pressed]="isColor(color)"
                (click)="update({ primaryColor: color })"
              ></button>
            }
          </div>
        </section>

        <section
          class="flex flex-col gap-3.5 rounded-card border border-line bg-surface p-5"
          aria-labelledby="style-font"
        >
          <h2 id="style-font" class="text-base font-semibold">Typographie</h2>
          <div class="flex flex-wrap gap-2">
            @for (font of fonts; track font.id) {
              <button
                vtChip
                [selected]="value().font === font.id"
                (click)="update({ font: font.id })"
              >
                {{ font.label }}
              </button>
            }
          </div>
        </section>

        <section
          class="flex flex-col items-center justify-center gap-2 rounded-card border-2 border-dashed border-field-border bg-surface p-[18px] text-center"
          aria-labelledby="style-logo"
        >
          @if (value().logo; as logo) {
            <img [src]="logo.url" alt="Votre logo" class="h-12 max-w-40 object-contain" />
            <span id="style-logo" class="text-sm font-semibold">Votre logo</span>
            <button vtButton variant="ghost" size="sm" (click)="update({ logo: undefined })">
              Retirer
            </button>
          } @else {
            <ng-icon name="lucideUpload" size="22" class="text-faint" aria-hidden="true" />
            <span id="style-logo" class="text-sm font-semibold">Ajoutez votre logo</span>
            @if (uploadsEnabled()) {
              <span class="text-xs text-muted"
                >PNG, JPEG ou WebP. Sans logo, nous créons un logo texte.</span
              >
              <label
                class="mt-1 inline-flex h-[34px] cursor-pointer items-center gap-2 rounded-control border border-field-border bg-surface px-3 text-[13px] font-semibold text-ink hover:bg-surface-hover focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary"
              >
                @if (uploading()) {
                  <ng-icon
                    name="lucideLoaderCircle"
                    size="14"
                    class="animate-spin"
                    aria-hidden="true"
                  />
                  Envoi…
                } @else {
                  Choisir un fichier
                }
                <input
                  #file
                  type="file"
                  class="sr-only"
                  [accept]="accept"
                  [disabled]="uploading()"
                  (change)="uploadLogo(file)"
                />
              </label>
            } @else {
              <span class="text-xs text-muted"
                >L’envoi du logo arrive bientôt : nous créons un logo texte avec votre nom.</span
              >
            }
          }
        </section>

        <!-- Photos d'ambiance (étape 22) : jamais sans le choix du client, aucune par défaut ;
             proposées seulement si le stockage qui les sert est configuré. -->
        @if (uploadsEnabled()) {
          <section
            class="flex flex-col gap-3.5 rounded-card border border-line bg-surface p-5 md:col-span-3"
            aria-labelledby="style-photos"
          >
            <div class="flex flex-col gap-1">
              <h2 id="style-photos" class="text-base font-semibold">
                Ajouter des photos d’ambiance ?
              </h2>
              <p class="text-[13px] text-muted">
                Des photos libres de droits choisies pour votre métier, placées dans l’en-tête puis
                vos services. Vous pourrez les remplacer par les vôtres ou les retirer à tout
                moment.
              </p>
            </div>
            <div class="flex flex-wrap gap-2" role="group" aria-labelledby="style-photos">
              @for (count of photoCounts; track count) {
                <button
                  vtChip
                  [selected]="value().photos === count"
                  (click)="update({ photos: count })"
                >
                  {{ count === 0 ? 'Aucune' : count + ' photos' }}
                </button>
              }
            </div>
            @if (photoSlots() < maxPhotos) {
              <p class="text-[13px] text-muted">
                Avec {{ photoSlots() - 1 }} service(s), votre site accueille {{ photoSlots() }}
                photos au plus : une dans l’en-tête et une par service.
              </p>
            }
          </section>
        }
      </div>

      <div aria-live="polite" class="contents">
        @if (error()) {
          <p
            class="rounded-field bg-danger-soft px-3.5 py-2.5 text-[13px] font-medium text-danger-ink"
          >
            {{ error() }}
          </p>
        }
      </div>
    </div>

    <vt-onboarding-footer
      [step]="3"
      back="/inscription/activite"
      [pending]="pending()"
      (continued)="submit()"
    />
  `,
})
export class StyleStep {
  private readonly store = inject(OnboardingStore);
  private readonly router = inject(Router);
  private readonly media = inject(SiteEditorApi);

  /** Styles proposés, et l'ancien style déjà enregistré s'il n'en fait plus partie. */
  protected readonly styles = computed(() => {
    const current = this.value().style;
    const ids = OFFERED_SITE_STYLES.includes(current)
      ? OFFERED_SITE_STYLES
      : [current, ...OFFERED_SITE_STYLES];
    const primary = this.value().primaryColor;
    const color = (value: string) =>
      value === 'primary'
        ? primary
        : value === 'gradient'
          ? `linear-gradient(135deg, ${primary}, #ec4899)`
          : value;
    return ids.map((id) => {
      const details = SITE_STYLE_DETAILS[id];
      return {
        id,
        label: details.label,
        description: details.description,
        plan: PLAN_BADGES[stylePlan(id)],
        background: color(details.preview.background),
        ink: color(details.preview.ink),
        button: color(details.preview.button),
      };
    });
  });
  protected readonly fonts = FONTS;
  protected readonly photoCounts = AMBIANCE_PHOTO_COUNTS;
  protected readonly maxPhotos = Math.max(...AMBIANCE_PHOTO_COUNTS);
  /** Emplacements des photos d'ambiance : l'en-tête et chaque service. */
  protected readonly photoSlots = computed(
    () => 1 + (this.store.answers().activity?.services.length ?? 0),
  );
  protected readonly palette = SITE_COLOR_PALETTE;
  protected readonly accept = MEDIA_UPLOAD_TYPES.join(',');
  protected readonly uploadsEnabled = computed(() => this.store.state()?.uploadsEnabled ?? false);

  protected readonly value = signal<StyleAnswers>(
    this.store.answers().style ?? {
      style: 'MODERN',
      primaryColor: SITE_COLOR_PALETTE[0],
      font: 'MODERN',
      photos: 0,
    },
  );
  /** Style conseillé par la composition (IA, sinon métier), proposé tant que rien n'est choisi. */
  protected readonly recommended = computed(
    () => this.store.generation()?.recommendedStyle ?? null,
  );
  /** Modèle choisi sur la landing, s'il est gardé dans l'inscription. */
  protected readonly model = computed(() => siteModel(this.store.answers().model?.model));
  /** Le client a déjà choisi (enregistré, ou un clic sur cette page) : plus de présélection. */
  private chosen = !!this.store.answers().style;
  protected readonly uploading = signal(false);
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);
  private saving: Promise<void> = Promise.resolve();

  protected colorName(color: string): string {
    return SITE_COLOR_NAMES[color as SiteColor] ?? color;
  }

  protected isColor(color: string): boolean {
    return this.value().primaryColor.toLowerCase() === color.toLowerCase();
  }

  protected styleClass(style: SiteStyle): string {
    const selected = this.value().style === style;
    return cn(
      'flex flex-col gap-3 rounded-block bg-surface p-3 text-left text-ink',
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
      selected ? 'border-2 border-primary p-[11px]' : 'border border-line',
      'cursor-pointer',
    );
  }

  constructor() {
    // Génération pas encore lue (page rechargée) : le style conseillé arrive avec elle.
    if (!this.store.generation()) void this.store.refreshGeneration().catch(() => undefined);
    effect(() => {
      // Modèle : son style, sa couleur et sa typographie ; sinon le style conseillé.
      const model = this.model();
      const style = model?.composition.style ?? this.recommended();
      if (this.chosen || !style) return;
      untracked(() =>
        this.value.update((value) => ({
          ...value,
          style,
          font: model?.font ?? STYLE_DEFAULT_FONTS[style],
          ...(model ? { primaryColor: model.primaryColor } : {}),
        })),
      );
    });
  }

  /** Retire le modèle : l'IA compose de nouveau le site (style conseillé relu). */
  protected async removeModel(): Promise<void> {
    this.error.set(null);
    try {
      await this.store.save('model', { model: null });
      // Couleur du modèle retirée avec lui (la présélection reprend le style conseillé).
      if (!this.chosen) {
        this.value.update((value) => ({ ...value, primaryColor: SITE_COLOR_PALETTE[0] }));
      }
      await this.store.refreshGeneration();
    } catch (error: unknown) {
      this.error.set(apiErrorMessage(error, 'Enregistrement impossible. Réessayez.'));
    }
  }

  protected selectStyle(style: SiteStyle): void {
    this.chosen = true;
    if (style === this.value().style) return;
    this.update({ style, font: STYLE_DEFAULT_FONTS[style] });
  }

  /** Chaque choix est enregistré tout de suite (toujours valide). */
  protected update(change: Partial<StyleAnswers>): void {
    // Tout réglage (couleur, police, logo) vaut choix : la présélection ne l'écrase plus.
    this.chosen = true;
    this.value.update((value) => ({ ...value, ...change }));
    this.error.set(null);
    this.persist().catch((error: unknown) => {
      this.error.set(apiErrorMessage(error, 'Enregistrement impossible. Réessayez.'));
    });
  }

  /** Un enregistrement à la fois, dans l'ordre : le dernier choix est celui enregistré. */
  private persist(): Promise<void> {
    const run = this.saving
      .catch(() => undefined)
      .then(() => this.store.save('style', this.value()));
    this.saving = run;
    return run;
  }

  protected async uploadLogo(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    const siteId = this.store.siteId();
    if (!file || !siteId || this.uploading()) return;
    this.uploading.set(true);
    this.error.set(null);
    try {
      const media: Media = await this.media.uploadPhoto(siteId, file);
      this.update({ logo: { ...media, alt: '' } });
    } catch (error) {
      this.error.set(
        error instanceof PhotoUploadError
          ? error.message
          : apiErrorMessage(error, 'L’envoi du logo a échoué. Réessayez.'),
      );
    } finally {
      this.uploading.set(false);
    }
  }

  protected async submit(): Promise<void> {
    if (this.pending() || this.uploading()) return;
    this.pending.set(true);
    this.error.set(null);
    try {
      await this.persist();
      await this.router.navigate(['/inscription', 'domaine']);
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'Enregistrement impossible. Réessayez.'));
    } finally {
      this.pending.set(false);
    }
  }
}
