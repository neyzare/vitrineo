import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import {
  type ActivityStep as ActivityAnswers,
  activityStepSchema,
  AUDIENCE_LABELS,
  AUDIENCES,
  type Audience,
  TONE_LABELS,
  TONES,
  type Tone,
  deepEqual,
  isValidSiret,
  type LegalAnswers,
  legalAnswersSchema,
  schemaIssues,
  tradeDefinition,
} from '@vitrio/site-schema';
import { ONBOARDING_ERRORS } from '@vitrio/shared-types';
import { Button, Field, Select, Textarea, TextInput, Toggle } from '@vitrio/ui';
import { HttpErrorResponse } from '@angular/common/http';
import { debounceTime } from 'rxjs';
import { apiErrorMessage } from '../core/http-errors';
import { AiPreview } from './ai-preview';
import { Autofocus } from './autofocus';
import { OnboardingFooter, OnboardingHeading } from './onboarding-footer';
import { OnboardingStore } from './onboarding-store';

/** Délai sans frappe avant l'enregistrement automatique. */
const AUTOSAVE_DELAY_MS = 800;

let nextId = 0;

/**
 * Étape 2 : activité et mentions légales (maquette Onb2Activite). Enregistrement automatique
 * dès que les réponses sont valides ; l'IA rédige les textes dès que l'activité est complète.
 * Les mentions légales sont pré-remplies depuis le SIRET (annuaire des entreprises).
 */
@Component({
  selector: 'vt-activity-step',
  imports: [
    ReactiveFormsModule,
    NgIcon,
    Button,
    Field,
    Select,
    Textarea,
    TextInput,
    Toggle,
    AiPreview,
    Autofocus,
    OnboardingFooter,
    OnboardingHeading,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-1 flex-col' },
  template: `
    <div class="flex flex-1 flex-col items-center gap-[26px] px-5 py-8 lg:px-10 lg:py-10">
      <vt-onboarding-heading
        title="Parlez-nous de votre activité"
        subtitle="Quelques réponses suffisent. L’IA rédige vos textes, vous pourrez tout modifier ensuite."
      />

      <div class="flex w-full max-w-[1120px] flex-col gap-6 lg:flex-row lg:items-start">
        <form
          class="flex flex-1 flex-col gap-[18px] rounded-card border border-line bg-surface p-5 lg:p-7"
          [formGroup]="form"
          (ngSubmit)="submit()"
          novalidate
        >
          <div class="grid gap-4 sm:grid-cols-2">
            <vt-field
              label="Nom de votre entreprise"
              controlId="act-name"
              [error]="issue('businessName')"
            >
              <input
                vtInput
                id="act-name"
                formControlName="businessName"
                autocomplete="organization"
                [attr.aria-invalid]="!!issue('businessName') || null"
              />
            </vt-field>
            <vt-field label="Téléphone affiché" controlId="act-phone" [error]="issue('phone')">
              <input
                vtInput
                id="act-phone"
                type="tel"
                formControlName="phone"
                autocomplete="tel"
                [attr.aria-invalid]="!!issue('phone') || null"
              />
            </vt-field>
          </div>
          <vt-field
            label="Ville et zone d’intervention"
            controlId="act-zone"
            [error]="issue('zone')"
          >
            <input
              vtInput
              id="act-zone"
              placeholder="Orléans et 20 km autour"
              formControlName="zone"
              [attr.aria-invalid]="!!issue('zone') || null"
            />
          </vt-field>

          <fieldset
            class="flex flex-col gap-2"
            [attr.aria-describedby]="servicesIssue() ? servicesErrorId : null"
          >
            <legend class="mb-2 text-[13px] font-semibold text-ink-2">Vos services</legend>
            <ul class="flex flex-wrap gap-2">
              @for (service of services(); track service; let index = $index) {
                <li
                  class="inline-flex h-8 items-center gap-1.5 rounded-full border border-field-border bg-surface pr-1 pl-3.5 text-[13px] font-semibold text-ink-2"
                >
                  {{ service }}
                  <button
                    type="button"
                    class="flex size-6 cursor-pointer items-center justify-center rounded-full text-faint hover:bg-hover hover:text-ink"
                    [attr.aria-label]="'Retirer ' + service"
                    (click)="removeService(index)"
                  >
                    <ng-icon name="lucideX" size="14" aria-hidden="true" />
                  </button>
                </li>
              }
              @if (services().length < 8) {
                <li>
                  @if (adding()) {
                    <span class="inline-flex items-center gap-1.5">
                      <input
                        #newService
                        vtInput
                        [vtAutofocus]="true"
                        class="h-8 w-52 rounded-full text-[13px]"
                        aria-label="Nouveau service"
                        maxlength="60"
                        (keydown.enter)="$event.preventDefault(); addService(newService.value)"
                        (keydown.escape)="closeAdding()"
                      />
                      <button
                        vtButton
                        size="sm"
                        type="button"
                        (click)="addService(newService.value)"
                      >
                        Ajouter
                      </button>
                    </span>
                  } @else {
                    <button
                      #addButton
                      type="button"
                      class="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-dashed border-field-border bg-surface px-3.5 text-[13px] font-semibold text-ink-2 hover:bg-surface-hover"
                      (click)="adding.set(true)"
                    >
                      <ng-icon name="lucidePlus" size="14" aria-hidden="true" />
                      Ajouter
                    </button>
                  }
                </li>
              }
            </ul>
            @if (servicesNote(); as note) {
              <p class="text-[13px] text-muted" aria-live="polite">{{ note }}</p>
            }
            @if (servicesIssue(); as message) {
              <p class="text-[13px] text-error" [id]="servicesErrorId">{{ message }}</p>
            }
          </fieldset>

          <vt-field
            label="Ce qui vous distingue (facultatif)"
            controlId="act-highlight"
            [error]="issue('highlight')"
          >
            <textarea
              vtTextarea
              id="act-highlight"
              rows="3"
              class="resize-none"
              maxlength="400"
              formControlName="highlight"
            ></textarea>
          </vt-field>

          <details class="group rounded-field border border-line-soft">
            <summary
              class="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-3.5 py-2.5 text-sm font-semibold [&::-webkit-details-marker]:hidden"
            >
              <span class="flex flex-col gap-0.5">
                Pour un site plus personnel (facultatif)
                <span class="text-[13px] font-normal text-muted"
                  >Année de création, labels, clientèle, ton des textes</span
                >
              </span>
              <ng-icon
                name="lucideChevronDown"
                size="16"
                class="shrink-0 text-muted group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>
            <div class="flex flex-col gap-4 px-3.5 pb-4">
              <vt-field
                label="Année de création"
                controlId="act-founded"
                [error]="issue('foundedYear')"
              >
                <input
                  vtInput
                  id="act-founded"
                  inputmode="numeric"
                  maxlength="4"
                  placeholder="2012"
                  formControlName="foundedYear"
                />
              </vt-field>
              <vt-field
                label="Labels, certifications, diplômes"
                hint="Un par ligne, 5 au plus. Ils sont cités tels quels : n’indiquez que ceux que vous détenez."
                controlId="act-credentials"
                [error]="credentialsIssue()"
              >
                <textarea
                  vtTextarea
                  id="act-credentials"
                  rows="3"
                  class="resize-none"
                  formControlName="credentials"
                ></textarea>
              </vt-field>
              <div class="grid gap-4 sm:grid-cols-2">
                <vt-field label="Vos clients sont" controlId="act-audience">
                  <select vtSelect id="act-audience" formControlName="audience">
                    <option value="">Non précisé</option>
                    @for (option of audiences; track option.value) {
                      <option [value]="option.value">{{ option.label }}</option>
                    }
                  </select>
                </vt-field>
                <vt-field label="Ton des textes" controlId="act-tone">
                  <select vtSelect id="act-tone" formControlName="tone">
                    <option value="">Au choix de l’IA</option>
                    @for (option of tones; track option.value) {
                      <option [value]="option.value">{{ option.label }}</option>
                    }
                  </select>
                </vt-field>
              </div>
            </div>
          </details>

          @if (offersEmergency()) {
            <div class="flex items-center gap-2.5">
              <vt-toggle
                [inputId]="emergencyId"
                formControlName="emergency"
                [aria-labelledby]="emergencyId + '-label'"
              />
              <label
                [id]="emergencyId + '-label'"
                [for]="emergencyId"
                class="cursor-pointer text-sm"
                >J’interviens en urgence 7 jours sur 7</label
              >
            </div>
          }

          <fieldset
            class="mt-2 flex flex-col gap-4 border-t border-line-soft pt-5"
            formGroupName="legal"
            aria-describedby="act-legal-help"
          >
            <!-- Nom du groupe : la légende seule ; l'aide est reliée par aria-describedby. -->
            <legend class="float-left text-[15px] font-semibold">Mentions légales</legend>
            <p id="act-legal-help" class="-mt-3 text-[13px] text-muted">
              Obligatoires sur tout site professionnel. Votre SIRET suffit : nous retrouvons le
              reste.
            </p>
            <div class="flex items-start gap-2.5">
              <vt-field
                class="flex-1"
                label="SIRET"
                controlId="act-siret"
                [error]="legalIssue('siret')"
                [hint]="siretHint() ?? undefined"
              >
                <input
                  vtInput
                  id="act-siret"
                  inputmode="numeric"
                  autocomplete="off"
                  formControlName="siret"
                  [attr.aria-invalid]="!!legalIssue('siret') || null"
                />
              </vt-field>
              <button
                vtButton
                variant="dark"
                type="button"
                class="mt-[25px]"
                [attr.aria-disabled]="lookingUp() || null"
                (click)="lookupSiret()"
              >
                @if (lookingUp()) {
                  <ng-icon
                    name="lucideLoaderCircle"
                    size="16"
                    class="animate-spin"
                    aria-hidden="true"
                  />
                }
                Rechercher
              </button>
            </div>
            <div class="grid gap-4 sm:grid-cols-2">
              <vt-field
                label="Raison sociale"
                controlId="act-legal-name"
                [error]="legalIssue('legalName')"
              >
                <input vtInput id="act-legal-name" formControlName="legalName" />
              </vt-field>
              <vt-field
                label="Forme juridique"
                controlId="act-legal-form"
                hint="EI, EURL, SARL, SAS…"
                [error]="legalIssue('legalForm')"
              >
                <input vtInput id="act-legal-form" formControlName="legalForm" />
              </vt-field>
              <vt-field label="Dirigeant" controlId="act-director" [error]="legalIssue('director')">
                <input vtInput id="act-director" formControlName="director" autocomplete="name" />
              </vt-field>
              <vt-field label="Adresse" controlId="act-street" [error]="legalIssue('street')">
                <input
                  vtInput
                  id="act-street"
                  formControlName="street"
                  autocomplete="street-address"
                />
              </vt-field>
              <vt-field
                label="Code postal"
                controlId="act-postal"
                [error]="legalIssue('postalCode')"
              >
                <input
                  vtInput
                  id="act-postal"
                  inputmode="numeric"
                  formControlName="postalCode"
                  autocomplete="postal-code"
                />
              </vt-field>
              <vt-field label="Ville" controlId="act-city" [error]="legalIssue('city')">
                <input vtInput id="act-city" formControlName="city" autocomplete="address-level2" />
              </vt-field>
              <vt-field
                label="Immatriculation (facultatif)"
                controlId="act-registration"
                hint="RCS ou RM, par exemple : RCS Orléans 123 456 789."
                [error]="legalIssue('registration')"
              >
                <input vtInput id="act-registration" formControlName="registration" />
              </vt-field>
              <vt-field
                label="Médiateur de la consommation (facultatif)"
                controlId="act-mediator"
                hint="Obligatoire si vous travaillez pour des particuliers."
                [error]="legalIssue('mediatorName')"
              >
                <input vtInput id="act-mediator" formControlName="mediatorName" />
              </vt-field>
              <vt-field
                class="sm:col-span-2"
                label="Site du médiateur (facultatif)"
                controlId="act-mediator-url"
                [error]="legalIssue('mediatorUrl')"
              >
                <input
                  vtInput
                  id="act-mediator-url"
                  type="url"
                  placeholder="https://"
                  formControlName="mediatorUrl"
                />
              </vt-field>
            </div>
          </fieldset>

          <div aria-live="polite" class="contents">
            @if (error()) {
              <p
                class="rounded-field bg-danger-soft px-3.5 py-2.5 text-[13px] font-medium text-danger-ink"
              >
                {{ error() }}
              </p>
            }
          </div>
        </form>

        <vt-ai-preview
          [generation]="store.generation()"
          [trade]="trade()"
          [color]="store.answers().style?.primaryColor ?? null"
          [legalDone]="!!store.answers().legal"
          [requesting]="requesting()"
          (write)="requestGeneration()"
        />
      </div>
    </div>

    <vt-onboarding-footer
      [step]="2"
      back="/inscription/metier"
      [pending]="pending()"
      (continued)="submit()"
    />
  `,
})
export class ActivityStep {
  protected readonly store = inject(OnboardingStore);
  private readonly router = inject(Router);

  protected readonly emergencyId = `act-emergency-${nextId++}`;
  protected readonly audiences = AUDIENCES.map((value) => ({
    value,
    label: AUDIENCE_LABELS[value],
  }));
  protected readonly tones = TONES.map((value) => ({ value, label: TONE_LABELS[value] }));
  protected readonly trade = computed(() => this.store.answers().trade?.trade ?? null);
  protected readonly offersEmergency = computed(
    () => tradeDefinition(this.trade() ?? 'autre').emergency,
  );

  private readonly saved = this.store.answers();
  protected readonly services = signal<string[]>(
    this.saved.activity?.services ?? [...tradeDefinition(this.trade() ?? 'autre').services],
  );
  protected readonly adding = signal(false);
  protected readonly servicesNote = signal<string | null>(null);
  private readonly addButton = viewChild<ElementRef<HTMLButtonElement>>('addButton');
  private readonly injector = inject(Injector);

  protected readonly form = inject(NonNullableFormBuilder).group({
    businessName: [this.saved.activity?.businessName ?? ''],
    phone: [this.saved.activity?.phone ?? ''],
    zone: [this.saved.activity?.zone ?? ''],
    highlight: [this.saved.activity?.highlight ?? ''],
    emergency: [this.saved.activity?.emergency ?? false],
    foundedYear: [this.saved.activity?.foundedYear?.toString() ?? ''],
    credentials: [this.saved.activity?.credentials?.join('\n') ?? ''],
    audience: [(this.saved.activity?.audience ?? '') as Audience | ''],
    tone: [(this.saved.activity?.tone ?? '') as Tone | ''],
    legal: inject(NonNullableFormBuilder).group({
      siret: [this.saved.legal?.siret ?? ''],
      legalName: [this.saved.legal?.legalName ?? ''],
      legalForm: [this.saved.legal?.legalForm ?? ''],
      director: [this.saved.legal?.director ?? ''],
      street: [this.saved.legal?.street ?? ''],
      postalCode: [this.saved.legal?.postalCode ?? ''],
      city: [this.saved.legal?.city ?? ''],
      registration: [this.saved.legal?.registration ?? ''],
      mediatorName: [this.saved.legal?.mediatorName ?? ''],
      mediatorUrl: [this.saved.legal?.mediatorUrl ?? ''],
    }),
  });

  /** Erreurs affichées après une tentative de passer à l'étape suivante. */
  private readonly submitted = signal(false);
  private readonly activityIssues = signal<Record<string, string>>({});
  private readonly legalIssues = signal<Record<string, string>>({});
  protected readonly siretHint = signal<string | null>(null);
  protected readonly lookingUp = signal(false);
  protected readonly requesting = signal(false);
  protected readonly pending = signal(false);
  protected readonly error = signal<string | null>(null);
  private saving: Promise<void> = Promise.resolve();

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.form.valueChanges
      .pipe(debounceTime(AUTOSAVE_DELAY_MS), takeUntilDestroyed(destroyRef))
      // Échec signalé dans l'en-tête (« Non enregistré ») ; nouvel essai à la frappe suivante.
      .subscribe(() => void this.autosave().catch(() => undefined));
    destroyRef.onDestroy(() => this.store.stopPolling());
    void this.store.refreshGeneration().catch(() => undefined);
  }

  protected issue(field: string): string | undefined {
    return this.submitted() ? this.activityIssues()[field] : undefined;
  }

  protected readonly servicesErrorId = `act-services-error-${nextId++}`;
  /** Erreur de la liste (vide) ou d'un service (adresse web). */
  protected readonly servicesIssue = computed(() => {
    if (!this.submitted()) return undefined;
    const issues = this.activityIssues();
    const key = Object.keys(issues).find(
      (path) => path === 'services' || path.startsWith('services.'),
    );
    return key ? issues[key] : undefined;
  });

  /** Première erreur sur un label (la liste est saisie dans un seul champ). */
  protected readonly credentialsIssue = computed(() => {
    if (!this.submitted()) return undefined;
    const issues = this.activityIssues();
    const key = Object.keys(issues).find((path) => path.startsWith('credentials'));
    return key ? issues[key] : undefined;
  });

  protected legalIssue(field: string): string | undefined {
    return this.submitted() ? this.legalIssues()[field] : undefined;
  }

  protected addService(value: string): void {
    const service = value.trim();
    this.servicesNote.set(null);
    if (this.services().includes(service)) {
      this.servicesNote.set(`« ${service} » est déjà dans vos services.`);
    } else if (service) {
      this.services.update((list) => [...list, service].slice(0, 8));
      void this.autosave().catch(() => undefined);
    }
    this.closeAdding();
  }

  protected removeService(index: number): void {
    this.services.update((list) => list.filter((_, i) => i !== index));
    void this.autosave().catch(() => undefined);
    this.focusAddButton();
  }

  /** Ferme la saisie d'un service ; le focus revient sur « Ajouter » (clavier). */
  protected closeAdding(): void {
    this.adding.set(false);
    this.focusAddButton();
  }

  private focusAddButton(): void {
    afterNextRender(() => this.addButton()?.nativeElement.focus(), { injector: this.injector });
  }

  protected async lookupSiret(): Promise<void> {
    if (this.lookingUp()) return;
    const siret = this.form.controls.legal.controls.siret.value.replace(/\s/g, '');
    this.siretHint.set(null);
    if (!isValidSiret(siret)) {
      this.siretHint.set('SIRET invalide : vérifiez les 14 chiffres.');
      return;
    }
    this.lookingUp.set(true);
    try {
      const result = await this.store.lookupSiret(siret);
      if (result.found && result.legal) {
        this.form.controls.legal.patchValue(result.legal);
        this.siretHint.set('Informations trouvées dans l’annuaire des entreprises : vérifiez-les.');
      } else {
        this.siretHint.set(
          'Entreprise introuvable dans l’annuaire : complétez les champs ci-dessous.',
        );
      }
    } catch (error) {
      this.siretHint.set(
        apiErrorMessage(error, 'Annuaire indisponible : complétez les champs ci-dessous.'),
      );
    } finally {
      this.lookingUp.set(false);
    }
  }

  protected async requestGeneration(): Promise<void> {
    if (this.requesting()) return;
    this.requesting.set(true);
    this.error.set(null);
    try {
      await this.autosave();
      await this.store.requestGeneration();
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'La rédaction n’a pas pu démarrer. Réessayez.'));
    } finally {
      this.requesting.set(false);
    }
  }

  protected async submit(): Promise<void> {
    if (this.pending()) return;
    this.submitted.set(true);
    const activity = this.activityValue();
    const legal = this.legalValue();
    this.activityIssues.set(schemaIssues(activityStepSchema, activity));
    this.legalIssues.set(schemaIssues(legalAnswersSchema, legal));
    if (Object.keys(this.activityIssues()).length || Object.keys(this.legalIssues()).length) {
      this.error.set('Certaines réponses sont à compléter.');
      return;
    }
    this.pending.set(true);
    this.error.set(null);
    try {
      await this.autosave();
      await this.router.navigate(['/inscription', 'style']);
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'Enregistrement impossible. Réessayez.'));
    } finally {
      this.pending.set(false);
    }
  }

  /**
   * Enregistre ce qui est valide et a changé. La première activité complète lance la rédaction
   * par l'IA (les suivantes attendent la demande de l'artisan : chaque rédaction compte).
   */
  private autosave(): Promise<void> {
    // Un enregistrement à la fois, dans l'ordre : le dernier état gagne.
    const run = this.saving.catch(() => undefined).then(() => this.saveChanges());
    this.saving = run;
    return run;
  }

  private async saveChanges(): Promise<void> {
    const activity = activityStepSchema.safeParse(this.activityValue());
    const legal = legalAnswersSchema.safeParse(this.legalValue());
    const answers = this.store.answers();
    if (activity.success && !deepEqual(activity.data, answers.activity)) {
      await this.store.save('activity', activity.data);
      const state = this.store.generation();
      if (state && !state.generation && state.remaining > 0) {
        await this.store.requestGeneration().catch((error: unknown) => {
          if (!isGenerationLimit(error)) throw error;
        });
      } else {
        await this.store.refreshGeneration();
      }
    }
    if (legal.success && !deepEqual(legal.data, answers.legal)) {
      await this.store.save('legal', legal.data);
      // L'aperçu reprend la ville et coche les mentions légales.
      await this.store.refreshGeneration();
    }
  }

  private activityValue(): ActivityAnswers {
    const value = this.form.getRawValue();
    // Un label par ligne ; les lignes vides sont ignorées.
    const credentials = value.credentials
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    return {
      businessName: value.businessName,
      phone: value.phone,
      zone: value.zone,
      services: this.services(),
      highlight: value.highlight.trim() || undefined,
      emergency: this.offersEmergency() && value.emergency,
      // Saisie non numérique : NaN, refusé par le schéma (« Année invalide »).
      foundedYear: value.foundedYear.trim() ? Number(value.foundedYear) : undefined,
      credentials: credentials.length ? credentials : undefined,
      audience: value.audience || undefined,
      tone: value.tone || undefined,
    };
  }

  private legalValue(): LegalAnswers {
    const { registration, mediatorName, mediatorUrl, ...required } = this.form.getRawValue().legal;
    return {
      ...required,
      registration: registration.trim() || undefined,
      mediatorName: mediatorName.trim() || undefined,
      mediatorUrl: mediatorUrl.trim() || undefined,
    };
  }
}

function isGenerationLimit(error: unknown): boolean {
  return (
    error instanceof HttpErrorResponse &&
    (error.error as { code?: string } | null)?.code === ONBOARDING_ERRORS.generationLimit
  );
}
