import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import {
  TRADE_CATEGORIES,
  TRADE_IDS,
  type TradeCategory,
  type TradeId,
  type TradeTint,
  TRADES,
} from '@weboria/site-schema';
import {
  Badge,
  Chip,
  cn,
  Field,
  IconTile,
  type IconTileTone,
  TextInput,
  type WeboriaIconName,
} from '@weboria/ui';
import { AuthStore } from '../core/auth/auth-store';
import { apiErrorMessage } from '../core/http-errors';
import { OnboardingFooter, OnboardingHeading } from './onboarding-footer';
import { OnboardingStore } from './onboarding-store';

const TINTS: Readonly<Record<TradeTint, IconTileTone>> = {
  blue: 'blue',
  amber: 'amber-soft',
  red: 'red',
  violet: 'violet',
  green: 'primary-soft',
  neutral: 'neutral',
};

/** Métiers de la grille (« Autre métier » passe par le lien sous la grille). */
const LISTED = TRADE_IDS.filter((id) => id !== 'autre');

/** Sans accents ni majuscules : « electricien » trouve « Électricien ». */
function normalize(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/** Étape 1 : choix du métier (maquette Onb1Metier). */
@Component({
  selector: 'vt-trade-step',
  imports: [
    FormsModule,
    NgIcon,
    Badge,
    Chip,
    Field,
    IconTile,
    TextInput,
    OnboardingFooter,
    OnboardingHeading,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-1 flex-col' },
  template: `
    <div class="flex flex-1 flex-col items-center gap-[26px] px-5 py-8 lg:px-40 lg:py-10">
      <vt-onboarding-heading
        title="Quel est votre métier ?"
        subtitle="Chaque modèle intègre ce dont votre métier a besoin : bouton d’appel, devis, prise de rendez-vous ou galerie."
      />

      <label
        class="flex h-[50px] w-full max-w-[600px] items-center gap-2.5 rounded-tile border border-field-border bg-surface px-4 focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-primary"
      >
        <ng-icon name="lucideSearch" size="18" class="text-faint" aria-hidden="true" />
        <input
          class="flex-1 bg-transparent text-base outline-none placeholder:text-faint lg:text-[15px]"
          aria-label="Rechercher un métier"
          placeholder="Rechercher un métier : plombier, coiffeuse, ostéopathe…"
          [ngModel]="query()"
          (ngModelChange)="query.set($event)"
        />
      </label>

      <div
        class="flex max-w-full gap-2 overflow-x-auto pb-1 [scrollbar-width:none] lg:flex-wrap lg:justify-center"
        role="group"
        aria-label="Catégories de métiers"
      >
        <button vtChip [selected]="category() === null" (click)="category.set(null)">Tous</button>
        @for (item of categories; track item.id) {
          <button vtChip [selected]="category() === item.id" (click)="category.set(item.id)">
            {{ item.label }}
          </button>
        }
      </div>

      <!-- Nombre de métiers affichés, annoncé quand la recherche ou la catégorie change. -->
      <p class="sr-only" aria-live="polite">{{ resultLabel() }}</p>
      <div
        class="grid w-full max-w-[1040px] grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4"
        role="group"
        aria-label="Métiers"
      >
        @for (id of visible(); track id) {
          <button
            type="button"
            [class]="cardClass(id)"
            [attr.aria-pressed]="selected() === id"
            (click)="select(id)"
          >
            <vt-icon-tile [icon]="icon(id)" [tone]="tone(id)" size="lg" />
            <span class="text-[15px] font-semibold">{{ trades[id].label }}</span>
            <span class="text-xs text-muted">{{ trades[id].tagline }}</span>
            @if (selected() === id) {
              <vt-badge tone="green" class="absolute top-3 right-3">
                <ng-icon name="lucideCheck" size="12" aria-hidden="true" />
                Choisi
              </vt-badge>
            }
          </button>
        } @empty {
          <p class="col-span-full py-6 text-center text-sm text-muted">
            Aucun métier ne correspond. Décrivez le vôtre ci-dessous.
          </p>
        }
      </div>

      @if (selected() === 'autre') {
        <vt-field
          class="w-full max-w-[600px]"
          label="Votre métier"
          controlId="custom-trade"
          hint="Par exemple : tapissier, serrurier, toiletteur."
          [error]="customError() ?? undefined"
        >
          <input
            vtInput
            id="custom-trade"
            maxlength="80"
            [ngModel]="customTrade()"
            (ngModelChange)="customTrade.set($event)"
          />
        </vt-field>
      } @else {
        <p class="text-sm text-muted">
          Votre métier n’est pas dans la liste ?
          <button
            type="button"
            class="cursor-pointer py-2 font-semibold text-primary hover:text-primary-dark"
            (click)="select('autre')"
          >
            Décrivez-le
          </button>
          et l’IA adapte un modèle.
        </p>
      }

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
      [step]="1"
      [back]="hasSites() ? '/' : null"
      [disabled]="!selected()"
      [pending]="pending()"
      (continued)="submit()"
    />
  `,
})
export class TradeStep {
  private readonly store = inject(OnboardingStore);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthStore);
  /** Création d'un site de plus : Retour ramène au tableau de bord. */
  protected readonly hasSites = computed(() => this.auth.sites().length > 0);

  protected readonly trades = TRADES;
  protected readonly categories = TRADE_CATEGORIES;
  protected readonly query = signal('');
  protected readonly category = signal<TradeCategory | null>(null);
  protected readonly selected = signal<TradeId | null>(this.store.answers().trade?.trade ?? null);
  protected readonly customTrade = signal(this.store.answers().trade?.customTrade ?? '');
  protected readonly customError = signal<string | null>(null);
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly visible = computed(() => {
    const query = normalize(this.query());
    const category = this.category();
    return LISTED.filter((id) => {
      const trade = TRADES[id];
      if (category && trade.category !== category) return false;
      return !query || normalize(`${trade.label} ${trade.tagline}`).includes(query);
    });
  });

  protected readonly resultLabel = computed(() => {
    const count = this.visible().length;
    if (!this.query().trim() && !this.category()) return '';
    return count > 1 ? `${count} métiers` : count ? '1 métier' : 'Aucun métier';
  });

  protected icon(id: TradeId): WeboriaIconName {
    return TRADES[id].icon as WeboriaIconName;
  }

  protected tone(id: TradeId): IconTileTone {
    return TINTS[TRADES[id].tint];
  }

  protected cardClass(id: TradeId): string {
    return cn(
      'relative flex cursor-pointer flex-col items-start gap-2.5 rounded-card bg-surface p-4 text-left text-ink',
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
      this.selected() === id
        ? 'border-2 border-primary p-[15px]'
        : 'border border-line hover:border-field-border',
    );
  }

  protected select(id: TradeId): void {
    this.selected.set(id);
    this.error.set(null);
  }

  protected async submit(): Promise<void> {
    const trade = this.selected();
    if (this.pending() || !trade) return;
    const customTrade = this.customTrade().trim();
    if (trade === 'autre' && !customTrade) {
      this.customError.set('Décrivez votre métier.');
      return;
    }
    this.customError.set(null);
    this.pending.set(true);
    this.error.set(null);
    try {
      await this.store.start({ trade, customTrade: trade === 'autre' ? customTrade : undefined });
      await this.router.navigate(['/inscription', 'activite']);
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'Enregistrement impossible. Réessayez.'));
    } finally {
      this.pending.set(false);
    }
  }
}
