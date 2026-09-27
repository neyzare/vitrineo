import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgIcon } from '@ng-icons/core';
import {
  CUSTOMER_TYPE_LABELS,
  LEAD_LIMITS,
  LEAD_STATUS_LABELS,
  LEAD_STATUSES,
  type LeadChannel,
  type LeadContactChannel,
  type LeadDetail as LeadDetailData,
  leadEventLabel,
  type LeadStatus,
  TRAFFIC_SOURCE_LABELS,
  type UpdateLeadRequest,
} from '@vitrio/shared-types';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Select,
  StatusBadge,
  telHref,
  Textarea,
  Timeline,
  type TimelineItem,
} from '@vitrio/ui';
import { debounceTime, Subject } from 'rxjs';
import { SiteContext } from '../core/site/site-context';
import {
  eventTone,
  formatAmount,
  formatEventDate,
  formatLongDate,
  formatOnDate,
  formatQuoteViews,
  fromDateTimeLocal,
  parseAmount,
  toDateTimeLocal,
} from './lead-format';
import { LeadsApi } from './leads-api';

const CHANNEL_ORIGINS: Readonly<Record<LeadChannel, string>> = {
  QUOTE_FORM: 'Formulaire de devis',
  CONTACT_FORM: 'Formulaire de contact',
  PHONE_CALL: 'Appel depuis le site',
  MISSED_CALL: 'Appel manqué depuis le site',
  MANUAL: 'Ajouté à la main',
};

/** Pause avant l'enregistrement automatique de la note. */
const NOTE_DEBOUNCE_MS = 800;

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

/**
 * Contenu de la fiche prospect : tiroir sur grand écran (maquette AppProspectsListe), page
 * sur mobile (maquette MobileFiche). Les modifications partent tout de suite à l'API ; la
 * fiche à jour renvoyée est remontée par `changed`. La note s'enregistre seule, après une
 * courte pause, à la sortie du champ et à la fermeture de la fiche.
 */
@Component({
  selector: 'vt-lead-detail',
  imports: [
    NgTemplateOutlet,
    NgIcon,
    Avatar,
    Badge,
    Button,
    Card,
    Select,
    StatusBadge,
    Textarea,
    Timeline,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4 lg:gap-[22px]' },
  templateUrl: './lead-detail.html',
})
export class LeadDetail {
  private readonly api = inject(LeadsApi);
  private readonly site = inject(SiteContext);
  private readonly destroyRef = inject(DestroyRef);

  readonly lead = input.required<LeadDetailData>();
  /** `drawer` : tiroir du bureau ; `page` : page mobile avec barre d'actions en bas. */
  readonly mode = input<'drawer' | 'page'>('drawer');

  /** Fiche à jour après une modification. */
  readonly changed = output<LeadDetailData>();
  /** Prise de contact tracée (l'historique a changé). */
  readonly contacted = output<void>();
  readonly deleted = output<void>();

  protected readonly statuses = LEAD_STATUSES;
  protected readonly statusLabels = LEAD_STATUS_LABELS;
  protected readonly limits = LEAD_LIMITS;

  protected readonly message = signal('');
  protected readonly confirmDelete = signal(false);
  protected readonly deleting = signal(false);

  protected readonly telHref = computed(() => telHref(this.lead().phone));
  protected readonly smsHref = computed(() => this.telHref()?.replace(/^tel:/, 'sms:') ?? null);
  protected readonly mailHref = computed(() => {
    const email = this.lead().email;
    return email ? `mailto:${email}` : null;
  });

  protected readonly hot = computed(
    () => this.lead().status === 'QUOTE_SENT' && this.lead().quoteViews.count >= 2,
  );
  protected readonly customerType = computed(() => CUSTOMER_TYPE_LABELS[this.lead().customerType]);
  protected readonly place = computed(() => {
    const { city, postalCode } = this.lead();
    if (!city) return postalCode;
    return postalCode ? `${city} (${postalCode.slice(0, 2)})` : city;
  });
  protected readonly request = computed(() => this.lead().message || this.lead().subject);
  protected readonly origin = computed(
    () => `${CHANNEL_ORIGINS[this.lead().channel]}, ${formatOnDate(this.lead().receivedAt)}`,
  );
  protected readonly arrival = computed(() => {
    const { trafficSource, searchQuery } = this.lead();
    if (!trafficSource) return null;
    if (trafficSource === 'GOOGLE_SEARCH') {
      return searchQuery ? `Google, recherche « ${searchQuery} »` : 'Recherche Google';
    }
    return TRAFFIC_SOURCE_LABELS[trafficSource];
  });
  protected readonly pages = computed(() => this.lead().pagesViewed.map(pageName).join(', puis '));
  protected readonly followUp = computed(() => {
    const at = this.lead().nextFollowUpAt;
    return at ? formatLongDate(at) : null;
  });
  protected readonly quoteViews = computed(() => {
    const { count, lastAt } = this.lead().quoteViews;
    return count ? formatQuoteViews(count, lastAt) : null;
  });
  protected readonly timeline = computed<TimelineItem[]>(() =>
    this.lead().events.map((event) => ({
      label: leadEventLabel(event, this.lead().channel),
      dateLabel: formatEventDate(event.occurredAt),
      datetime: event.occurredAt,
      tone: eventTone(event),
    })),
  );
  protected readonly retention = computed(() => {
    const months = this.lead().retentionMonths;
    if (months % 12 !== 0) return `${months} mois`;
    return months === 12 ? '1 an' : `${months / 12} ans`;
  });

  // Champs modifiables : repartent de la fiche quand on change de prospect.
  protected readonly amount = linkedSignal(() => {
    const cents = this.lead().amountCents;
    return cents === null ? '' : formatAmount(cents).replace(/\u00a0€$/, '');
  });
  protected readonly amountError = signal('');
  protected readonly followUpInput = linkedSignal(() =>
    toDateTimeLocal(this.lead().nextFollowUpAt),
  );

  /** Note : suit le prospect affiché, mais pas les réponses de l'API (saisie en cours). */
  protected readonly note = linkedSignal({
    source: () => this.lead().id,
    computation: () => untracked(() => this.lead().note ?? ''),
  });
  protected readonly noteState = signal<SaveState>('idle');
  /** Dernière note enregistrée, et note saisie en attente d'enregistrement. */
  private savedNote = '';
  private pendingNote: { leadId: string; text: string } | null = null;
  private readonly noteInput = new Subject<void>();

  constructor() {
    this.noteInput
      .pipe(debounceTime(NOTE_DEBOUNCE_MS), takeUntilDestroyed())
      .subscribe(() => this.saveNote());
    // Fiche fermée avant la fin de la pause : la note part quand même.
    this.destroyRef.onDestroy(() => this.saveNote(true));
  }

  protected onNoteInput(text: string): void {
    if (!this.pendingNote) this.savedNote = this.lead().note ?? '';
    this.note.set(text);
    this.pendingNote = { leadId: this.lead().id, text };
    this.noteState.set('idle');
    this.noteInput.next();
  }

  protected saveNote(detached = false): void {
    const pending = this.pendingNote;
    const siteId = this.site.siteId();
    if (!pending || !siteId) return;
    this.pendingNote = null;
    if (pending.text === this.savedNote) return;

    const request = this.api.update(siteId, pending.leadId, { note: pending.text || null });
    if (detached) {
      request.subscribe({ error: () => undefined });
      return;
    }
    this.noteState.set('saving');
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (lead) => {
        this.savedNote = pending.text;
        // Une saisie a repris pendant l'envoi : elle sera enregistrée à son tour.
        if (!this.pendingNote) this.noteState.set('saved');
        this.changed.emit(lead);
      },
      error: () => {
        this.noteState.set('error');
        this.pendingNote ??= pending;
      },
    });
  }

  protected changeStatus(status: LeadStatus): void {
    if (status === this.lead().status) return;
    this.update({ status }, `Statut : ${LEAD_STATUS_LABELS[status]}.`);
  }

  protected saveAmount(): void {
    const cents = parseAmount(this.amount());
    if (cents === undefined) {
      this.amountError.set('Montant invalide : indiquez un nombre, par exemple 1 450.');
      return;
    }
    this.amountError.set('');
    if (cents === this.lead().amountCents) return;
    if (cents !== null && cents > LEAD_LIMITS.amountCents) {
      this.amountError.set('Montant trop élevé.');
      return;
    }
    this.update({ amountCents: cents }, 'Montant enregistré.');
  }

  protected saveFollowUp(): void {
    const iso = fromDateTimeLocal(this.followUpInput());
    const current = this.lead().nextFollowUpAt;
    if (iso === current || (iso && current && Date.parse(iso) === Date.parse(current))) return;
    this.update({ nextFollowUpAt: iso }, iso ? 'Relance enregistrée.' : 'Relance supprimée.');
  }

  /** Lien tel:, mailto: ou sms: suivi : la prise de contact est tracée sans bloquer le lien. */
  protected logContact(channel: LeadContactChannel): void {
    const siteId = this.site.siteId();
    if (!siteId) return;
    this.api
      .logContact(siteId, this.lead().id, channel)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ next: () => this.contacted.emit(), error: () => undefined });
  }

  protected remove(): void {
    const siteId = this.site.siteId();
    if (!siteId || this.deleting()) return;
    this.deleting.set(true);
    // Rien à enregistrer pour un prospect supprimé.
    this.pendingNote = null;
    this.api
      .remove(siteId, this.lead().id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.deleted.emit(),
        error: () => {
          this.deleting.set(false);
          this.message.set('Le prospect n’a pas pu être supprimé. Réessayez.');
        },
      });
  }

  private update(body: UpdateLeadRequest, success: string): void {
    const siteId = this.site.siteId();
    if (!siteId) return;
    this.message.set('');
    this.api
      .update(siteId, this.lead().id, body)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (lead) => {
          this.message.set(success);
          this.changed.emit(lead);
        },
        error: () => {
          this.message.set('La modification n’a pas pu être enregistrée. Réessayez.');
          // Les champs reprennent la valeur enregistrée.
          this.amount.set(
            this.lead().amountCents === null
              ? ''
              : formatAmount(this.lead().amountCents ?? 0).replace(/\u00a0€$/, ''),
          );
          this.followUpInput.set(toDateTimeLocal(this.lead().nextFollowUpAt));
        },
      });
  }
}

/** « /chauffe-eau » → « Chauffe eau », « / » → « Accueil ». */
export function pageName(path: string): string {
  const segment = path.split('?')[0]?.split('/').filter(Boolean).pop();
  if (!segment) return 'Accueil';
  let decoded = segment;
  try {
    decoded = decodeURIComponent(segment);
  } catch {
    // Chemin mal encodé : affiché tel quel.
  }
  const words = decoded.replace(/[-_]+/g, ' ');
  return words.charAt(0).toLocaleUpperCase('fr-FR') + words.slice(1);
}
