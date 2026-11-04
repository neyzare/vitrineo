import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import type { Media } from '@weboria/site-schema';
import { MEDIA_UPLOAD_TYPES } from '@weboria/shared-types';
import { Button, Field, TextInput } from '@weboria/ui';
import { PhotoUploadError, SiteEditorApi } from './site-editor-api';
import { SiteEditorStore } from './site-editor-store';

let nextPhotoId = 0;

/**
 * Photo d'une section : vignette, envoi (redimensionnée par le serveur, métadonnées retirées),
 * texte alternatif, retrait. Sans stockage configuré, l'envoi est indiqué comme indisponible.
 */
@Component({
  selector: 'vt-photo-field',
  imports: [NgIcon, Button, Field, TextInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-2' },
  template: `
    <div class="flex items-center gap-3">
      @if (media(); as image) {
        <img
          class="size-16 shrink-0 rounded-control bg-line object-cover"
          [src]="image.url"
          [alt]="image.alt"
          width="64"
          height="64"
        />
      } @else {
        <span
          class="flex size-16 shrink-0 items-center justify-center rounded-control bg-line text-faint"
          aria-hidden="true"
        >
          <ng-icon name="lucideImage" size="22" />
        </span>
      }
      <div class="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        <input
          #file
          type="file"
          class="sr-only"
          tabindex="-1"
          aria-hidden="true"
          [accept]="accept"
          [disabled]="uploading() || !enabled()"
          (change)="upload(file)"
        />
        <button
          #uploadButton
          vtButton
          variant="secondary"
          size="sm"
          [disabled]="uploading() || !enabled()"
          (click)="file.click()"
        >
          @if (uploading()) {
            <ng-icon name="lucideLoaderCircle" size="14" class="animate-spin" aria-hidden="true" />
            Préparation…
          } @else {
            <ng-icon name="lucideUpload" size="14" aria-hidden="true" />
            {{ media() ? 'Changer la photo' : 'Ajouter une photo' }}
          }
        </button>
        @if (bank().length) {
          <button
            #bankToggle
            vtButton
            variant="secondary"
            size="sm"
            [attr.aria-expanded]="browsing()"
            [attr.aria-controls]="bankId"
            (click)="browsing.set(!browsing())"
          >
            <ng-icon name="lucideImages" size="14" aria-hidden="true" />
            Choisir dans la banque
          </button>
        }
        @if (media() && removable()) {
          <button vtButton variant="ghost" size="sm" (click)="remove()">Retirer la photo</button>
        }
      </div>
    </div>
    @if (browsing()) {
      <!-- Banque d'ambiance du métier (étape 22) : photos libres de droits. -->
      <ul
        [id]="bankId"
        class="grid grid-cols-4 gap-2"
        aria-label="Photos d’ambiance de votre métier"
      >
        @for (photo of bank(); track photo.url) {
          <li>
            <button
              type="button"
              class="block w-full overflow-hidden rounded-control border-2 focus-visible:outline-2 focus-visible:outline-primary"
              [class]="photo.url === media()?.url ? 'border-primary' : 'border-transparent'"
              [attr.aria-pressed]="photo.url === media()?.url"
              [attr.aria-label]="photo.alt"
              (click)="choose(photo)"
            >
              <img
                class="aspect-[4/3] w-full object-cover"
                [src]="photo.url"
                alt=""
                width="160"
                height="120"
                loading="lazy"
              />
            </button>
          </li>
        }
      </ul>
    }
    <p class="text-xs text-faint" aria-live="polite">
      @if (error()) {
        <span class="text-error">{{ error() }}</span>
      } @else if (!enabled()) {
        L’envoi de photos n’est pas disponible pour le moment.
      } @else if (uploading()) {
        Votre photo est redimensionnée, cela prend quelques secondes.
      } @else {
        JPEG, PNG ou WebP, 10 Mo au maximum. Les informations de l’appareil photo sont retirées.
      }
    </p>
    @if (media(); as image) {
      <vt-field
        label="Description de la photo"
        [controlId]="altId"
        hint="Lue par les lecteurs d’écran et Google."
      >
        <input
          vtInput
          [id]="altId"
          maxlength="160"
          [value]="image.alt"
          (input)="mediaChange.emit({ ...image, alt: $any($event.target).value })"
        />
      </vt-field>
    }
  `,
})
export class PhotoField {
  readonly media = input<Media | undefined>();
  readonly enabled = input(true, { transform: booleanAttribute });
  readonly removable = input(true, { transform: booleanAttribute });
  /** Banque d'ambiance proposée (en-tête et services seulement, jamais la galerie). */
  readonly bank = input<readonly Media[]>([]);
  readonly mediaChange = output<Media | undefined>();

  private readonly api = inject(SiteEditorApi);
  private readonly store = inject(SiteEditorStore);
  private readonly document = inject(DOCUMENT);

  protected readonly uploading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly accept = MEDIA_UPLOAD_TYPES.join(',');
  private readonly uid = nextPhotoId++;
  protected readonly altId = `photo-${this.uid}-alt`;
  protected readonly bankId = `photo-${this.uid}-bank`;
  protected readonly browsing = signal(false);
  private readonly bankToggle = viewChild<ElementRef<HTMLButtonElement>>('bankToggle');
  private readonly uploadButton = viewChild<ElementRef<HTMLButtonElement>>('uploadButton');
  private readonly injector = inject(Injector);

  /** Le bouton « Retirer » disparaît avec la photo : le focus va sur l'ajout. */
  protected remove(): void {
    this.mediaChange.emit(undefined);
    this.refocusUpload();
  }

  /** Focus rendu au bouton d'envoi (désactivé pendant l'envoi, il perd le focus). */
  private refocusUpload(): void {
    afterNextRender(() => this.uploadButton()?.nativeElement.focus(), { injector: this.injector });
  }

  /** Photo de la banque : son texte alternatif est déjà rédigé, modifiable ensuite. */
  protected choose(photo: Media): void {
    this.mediaChange.emit({ ...photo });
    this.browsing.set(false);
    // La liste disparaît avec le bouton qui avait le focus : il revient sur « Choisir ».
    this.bankToggle()?.nativeElement.focus();
  }

  protected async upload(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    const siteId = this.store.siteId();
    input.value = '';
    if (!file || !siteId) return;
    this.uploading.set(true);
    this.error.set(null);
    try {
      const media = await this.api.uploadPhoto(siteId, file);
      // Description reprise de la photo remplacée, à ajuster si besoin.
      this.mediaChange.emit({ ...media, alt: this.media()?.alt ?? '' });
    } catch (error) {
      this.error.set(
        error instanceof PhotoUploadError
          ? error.message
          : 'L’envoi de la photo a échoué. Réessayez.',
      );
    } finally {
      this.uploading.set(false);
      if (!this.document.activeElement || this.document.activeElement === this.document.body) {
        this.refocusUpload();
      }
    }
  }
}
