import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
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
} from '@weboria/shared-types';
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
} from '@weboria/ui';
import { debounceTime, firstValueFrom, Subject } from 'rxjs';
import { SiteContext } from '../core/site/site-context';
import {
  eventTone,
  formatAmount,
  formatEventDate,
  formatLongDate,
  formatOnDate,
  formatQuoteViews,
  formatVisitHistory,
  fromDateTimeLocal,
  parseAmount,
  toDateTimeLocal,
} from './lead-format';
import { LeadsApi } from './leads-api';

const CHANNEL_ORIGINS: Readonly<Record<LeadChannel, string>> = {
  QUOTE_FORM: 'Formulaire de devis',
  CONTACT_FORM: 'Formulaire de contact',
  APPOINTMENT: 'Rendez-vous réservé en ligne',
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

  /** Fiche à jour après une modification qui touche les listes (statut, montant, relance). */
  readonly changed = output<LeadDetailData>();
  /** Fiche à jour après l'enregistrement de la note (rien à recharger ailleurs). */
  readonly noteSaved = output<LeadDetailData>();
  /** Prise de contact tracée (l'historique a changé). */
  readonly contacted = output<void>();
  readonly deleted = output<void>();

  protected readonly statuses = LEAD_STATUSES;
  protected readonly statusLabels = LEAD_STATUS_LABELS;
  protected readonly limits = LEAD_LIMITS;

  protected readonly message = signal('');
  protected readonly confirmDelete = signal(false);
  /** Suppression définitive : propriétaire seulement (l'API refuse un collaborateur). */
  protected readonly canDelete = computed(() => this.site.site()?.role === 'OWNER');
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
  protected readonly visits = computed(() => {
    const { visitCount, firstVisitAt, receivedAt } = this.lead();
    return formatVisitHistory(visitCount, firstVisitAt, receivedAt);
  });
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

  // Champs modifiables : repartent de la fiche à chaque nouvelle version reçue.
  protected readonly amount = linkedSignal(() => amountText(this.lead().amountCents));
  protected readonly amountError = signal('');
  protected readonly followUpInput = linkedSignal(() =>
    toDateTimeLocal(this.lead().nextFollowUpAt),
  );
  /** La relance s'affiche en toutes lettres ; le champ date n'apparaît qu'à la modification. */
  protected readonly editingFollowUp = signal(false);
  protected readonly lostReason = linkedSignal(() => this.lead().lostReason ?? '');

  private readonly followUpField = viewChild<ElementRef<HTMLInputElement>>('followUpField');
  private readonly followUpButton = viewChild<ElementRef<HTMLButtonElement>>('followUpButton');
  private readonly cancelDeleteButton = viewChild<ElementRef<HTMLButtonElement>>('cancelDelete');
  private readonly deleteButton = viewChild<ElementRef<HTMLButtonElement>>('deleteButton');
  private readonly injector = inject(Injector);

  /** Note : suit le prospect affiché, mais pas les réponses de l'API (saisie en cours). */
  protected readonly note = linkedSignal({
    source: () => this.lead().id,
    computation: () => untracked(() => this.lead().note ?? ''),
  });
  protected readonly noteState = signal<SaveState>('idle');
  /** Dernière note enregistrée (`null` : celle de la fiche reçue). */
  private savedNote: string | null = null;
  /** Saisie en attente d'envoi ; le site est mémorisé pour un envoi après fermeture. */
  private pendingNote: { siteId: string; leadId: string; text: string } | null = null;
  /**
   * Les enregistrements de la note partent l'un après l'autre (jamais deux en même temps :
   * l'API pourrait appliquer l'ancien texte en dernier). La file survit à la fermeture de la
   * fiche, pour que la dernière saisie parte quand même.
   */
  private noteQueue: Promise<void> = Promise.resolve();
  private destroyed = false;
  private readonly noteInput = new Subject<void>();

  constructor() {
    this.noteInput
      .pipe(debounceTime(NOTE_DEBOUNCE_MS), takeUntilDestroyed())
      .subscribe(() => this.saveNote());
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      // Fiche fermée avant la fin de la pause : la note part quand même.
      this.saveNote();
    });
  }

  protected onNoteInput(text: string): void {
    const siteId = this.site.siteId();
    if (!siteId) return;
    this.note.set(text);
    this.pendingNote = { siteId, leadId: this.lead().id, text };
    this.noteState.set('idle');
    this.noteInput.next();
  }

  protected saveNote(): void {
    const pending = this.pendingNote;
    if (!pending) return;
    this.pendingNote = null;
    this.noteQueue = this.noteQueue.then(() => this.sendNote(pending));
  }

  private async sendNote(pending: { siteId: string; leadId: string; text: string }): Promise<void> {
    // Une saisie plus récente attend : celle-ci est dépassée.
    if (this.pendingNote) return;
    const saved = this.savedNote ?? untracked(() => this.lead().note ?? '');
    if (pending.text === saved) {
      if (!this.destroyed) this.noteState.set('saved');
      return;
    }
    if (!this.destroyed) this.noteState.set('saving');
    try {
      const lead = await firstValueFrom(
        this.api.update(pending.siteId, pending.leadId, { note: pending.text || null }),
      );
      this.savedNote = pending.text;
      if (this.destroyed) return;
      if (!this.pendingNote) this.noteState.set('saved');
      this.noteSaved.emit(lead);
    } catch {
      if (this.destroyed) return;
      this.noteState.set('error');
      // Nouvelle tentative à la prochaine saisie ou sortie du champ.
      this.pendingNote ??= pending;
    }
  }

  /**
   * `select` : liste d'où vient le choix. En cas d'échec, elle est remise au statut enregistré
   * directement : la liaison `[selected]` n'aurait pas changé, donc pas retouché le DOM.
   */
  protected changeStatus(status: LeadStatus, select?: HTMLSelectElement): void {
    if (status === this.lead().status) return;
    this.update({ status }, `Statut : ${LEAD_STATUS_LABELS[status]}.`, () => {
      if (select) select.value = this.lead().status;
    });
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

  protected editFollowUp(): void {
    this.editingFollowUp.set(true);
    afterNextRender(() => this.followUpField()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  protected closeFollowUp(restoreFocus: boolean): void {
    this.editingFollowUp.set(false);
    if (restoreFocus) {
      afterNextRender(() => this.followUpButton()?.nativeElement.focus(), {
        injector: this.injector,
      });
    }
  }

  protected saveFollowUp(): void {
    const iso = fromDateTimeLocal(this.followUpInput());
    const current = this.lead().nextFollowUpAt;
    if (iso === current || (iso && current && Date.parse(iso) === Date.parse(current))) return;
    this.update({ nextFollowUpAt: iso }, iso ? 'Relance enregistrée.' : 'Relance supprimée.');
  }

  protected saveLostReason(): void {
    const text = this.lostReason().trim();
    if (text === (this.lead().lostReason ?? '')) return;
    this.update({ lostReason: text || null }, 'Motif enregistré.');
  }

  protected askDelete(ask: boolean): void {
    this.confirmDelete.set(ask);
    afterNextRender(
      () => (ask ? this.cancelDeleteButton() : this.deleteButton())?.nativeElement.focus(),
      { injector: this.injector },
    );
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

  private update(body: UpdateLeadRequest, success: string, onError?: () => void): void {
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
          const lead = this.lead();
          onError?.();
          this.amount.set(amountText(lead.amountCents));
          this.followUpInput.set(toDateTimeLocal(lead.nextFollowUpAt));
          this.lostReason.set(lead.lostReason ?? '');
        },
      });
  }
}

/** « 1 450 » : montant tel qu'affiché dans le champ, sans le symbole. */
function amountText(cents: number | null): string {
  return cents === null ? '' : formatAmount(cents).replace(/\u00a0€$/, '');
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
