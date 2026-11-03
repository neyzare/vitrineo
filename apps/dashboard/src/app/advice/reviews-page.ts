import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { NgIcon } from '@ng-icons/core';
import type { ReviewItem } from '@weboria/shared-types';
import { Button, Card, PageHeader, Textarea } from '@weboria/ui';
import { frenchDate } from '../billing/billing-page';
import { apiErrorMessage } from '../core/http-errors';
import { SiteContext } from '../core/site/site-context';
import { AdviceApi } from './advice-api';

/** Attente du brouillon (rédigé par le worker) : relecture toutes les 2 s, 40 s au plus. */
const POLL_MS = 2_000;
const POLL_LIMIT = 20;

/**
 * Avis Google sans réponse : brouillon rédigé par l'IA, modifiable, à copier sur la fiche
 * Google (la publication directe viendra avec la connexion Google Business Profile).
 */
@Component({
  selector: 'vt-reviews-page',
  imports: [FormsModule, RouterLink, NgIcon, Button, Card, PageHeader, Textarea],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-[22px]' },
  template: `
    <vt-page-header
      title="Avis Google"
      subtitle="L’IA vous propose une réponse : relisez-la, adaptez-la, puis publiez-la sur votre fiche Google."
    >
      <a vtButton variant="secondary" size="sm" routerLink="/conseils">
        <ng-icon name="lucideArrowLeft" size="16" aria-hidden="true" />
        Conseils IA
      </a>
    </vt-page-header>

    <div aria-live="polite" class="contents">
      @if (error()) {
        <p
          class="rounded-field bg-danger-soft px-3.5 py-2.5 text-[13px] font-medium text-danger-ink"
        >
          {{ error() }}
        </p>
      }
    </div>

    @if (reviews(); as reviews) {
      @for (review of reviews; track review.id) {
        <vt-card>
          <article class="flex flex-col gap-3" [attr.aria-labelledby]="'avis-' + review.id">
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h2 [id]="'avis-' + review.id" class="text-[15px] font-semibold">
                {{ review.authorName }}
              </h2>
              <span
                class="flex items-center gap-0.5 text-accent"
                role="img"
                [attr.aria-label]="review.rating + ' étoiles sur 5'"
              >
                @for (star of stars; track star) {
                  <!-- Étoile pleine : le SVG porte fill="none", remplacé par la couleur. -->
                  <ng-icon
                    name="lucideStar"
                    size="14"
                    [color]="
                      star <= review.rating ? 'var(--color-accent)' : 'var(--color-field-border)'
                    "
                    [class]="star <= review.rating ? '[&_svg]:fill-current' : ''"
                    aria-hidden="true"
                  />
                }
              </span>
              <span class="text-[13px] text-faint">{{ date(review.publishedAt) }}</span>
            </div>
            @if (review.comment) {
              <p class="text-sm leading-[1.55] text-ink-2">« {{ review.comment }} »</p>
            }

            @if (drafts()[review.id] !== undefined) {
              <label class="text-[13px] font-semibold text-ink-2" [for]="'reponse-' + review.id"
                >Votre réponse</label
              >
              <textarea
                vtTextarea
                rows="4"
                [id]="'reponse-' + review.id"
                [ngModel]="drafts()[review.id]"
                (ngModelChange)="edit(review.id, $event)"
              ></textarea>
            }
            <div class="flex flex-wrap items-center gap-2">
              <button
                vtButton
                size="sm"
                [variant]="drafts()[review.id] !== undefined ? 'secondary' : 'primary'"
                [disabled]="pending()[review.id]"
                (click)="draft(review)"
              >
                <ng-icon name="lucideSparkles" size="14" aria-hidden="true" />
                {{
                  pending()[review.id]
                    ? 'Rédaction…'
                    : drafts()[review.id] !== undefined
                      ? 'Proposer une autre réponse'
                      : 'Rédiger avec l’IA'
                }}
              </button>
              @if (drafts()[review.id]) {
                <button vtButton variant="secondary" size="sm" (click)="copy(review.id)">
                  {{ copied() === review.id ? 'Réponse copiée' : 'Copier la réponse' }}
                </button>
                <a
                  vtButton
                  variant="ghost"
                  size="sm"
                  href="https://business.google.com/reviews"
                  target="_blank"
                  rel="noopener"
                >
                  Ouvrir ma fiche Google
                  <ng-icon name="lucideExternalLink" size="14" aria-hidden="true" />
                  <span class="sr-only">(nouvel onglet)</span>
                </a>
              }
            </div>
          </article>
        </vt-card>
      } @empty {
        <vt-card>
          <p class="text-sm text-muted">Tous vos avis ont une réponse. Bravo !</p>
        </vt-card>
      }
    } @else {
      <p class="text-sm text-muted" aria-live="polite">Chargement…</p>
    }
  `,
})
export class ReviewsPage {
  private readonly api = inject(AdviceApi);
  private readonly site = inject(SiteContext);
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();

  protected readonly stars = [1, 2, 3, 4, 5];
  protected readonly reviews = signal<ReviewItem[] | null>(null);
  /** Brouillon affiché (modifiable) par avis. */
  protected readonly drafts = signal<Record<string, string>>({});
  protected readonly pending = signal<Record<string, boolean>>({});
  protected readonly copied = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);

  constructor() {
    void this.load();
    inject(DestroyRef).onDestroy(() => this.timers.forEach(clearTimeout));
  }

  private async load(): Promise<void> {
    const siteId = this.site.siteId();
    if (!siteId) return;
    try {
      const { reviews } = await this.api.reviews(siteId);
      this.reviews.set(reviews);
      this.drafts.set(
        Object.fromEntries(
          reviews.flatMap((review) => (review.replyDraft ? [[review.id, review.replyDraft]] : [])),
        ),
      );
    } catch (error) {
      this.reviews.set([]);
      this.error.set(apiErrorMessage(error, 'Impossible de charger vos avis.'));
    }
  }

  protected date(value: string): string {
    return frenchDate(new Date(value), 'long', 'if-other');
  }

  protected edit(reviewId: string, value: string): void {
    this.drafts.update((drafts) => ({ ...drafts, [reviewId]: value }));
  }

  /** Demande un brouillon au worker, puis relit l'avis jusqu'à voir le nouveau brouillon. */
  protected async draft(review: ReviewItem): Promise<void> {
    const siteId = this.site.siteId();
    if (!siteId || this.pending()[review.id]) return;
    const before = this.reviews()?.find((item) => item.id === review.id)?.replyDraftedAt ?? null;
    this.setPending(review.id, true);
    this.error.set(null);
    try {
      await this.api.draftReply(siteId, review.id);
      await this.waitForDraft(siteId, review.id, before);
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'Rédaction impossible pour le moment. Réessayez.'));
    } finally {
      this.setPending(review.id, false);
    }
  }

  private async waitForDraft(siteId: string, reviewId: string, before: string | null) {
    for (let attempt = 0; attempt < POLL_LIMIT; attempt++) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          this.timers.delete(timer);
          resolve();
        }, POLL_MS);
        this.timers.add(timer);
      });
      const { reviews } = await this.api.reviews(siteId);
      const updated = reviews.find((item) => item.id === reviewId);
      if (updated?.replyDraft && updated.replyDraftedAt !== before) {
        this.reviews.set(reviews);
        this.edit(reviewId, updated.replyDraft);
        return;
      }
    }
    this.error.set('La rédaction prend plus de temps que prévu. Revenez dans un instant.');
  }

  private setPending(reviewId: string, value: boolean): void {
    this.pending.update((pending) => ({ ...pending, [reviewId]: value }));
  }

  protected async copy(reviewId: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.drafts()[reviewId] ?? '');
      this.copied.set(reviewId);
      setTimeout(() => this.copied.set(null), 2_000);
    } catch {
      this.error.set('Copie impossible : sélectionnez le texte à la main.');
    }
  }
}
