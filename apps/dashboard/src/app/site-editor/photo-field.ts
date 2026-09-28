import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import type { Media } from '@vitrio/site-schema';
import { MEDIA_UPLOAD_TYPES } from '@vitrio/shared-types';
import { Button, Field, TextInput } from '@vitrio/ui';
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
        @if (media() && removable()) {
          <button vtButton variant="ghost" size="sm" (click)="mediaChange.emit(undefined)">
            Retirer
          </button>
        }
      </div>
    </div>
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
  readonly mediaChange = output<Media | undefined>();

  private readonly api = inject(SiteEditorApi);
  private readonly store = inject(SiteEditorStore);

  protected readonly uploading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly accept = MEDIA_UPLOAD_TYPES.join(',');
  private readonly uid = nextPhotoId++;
  protected readonly altId = `photo-${this.uid}-alt`;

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
    }
  }
}
