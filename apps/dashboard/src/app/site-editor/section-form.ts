import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import {
  HOME_ONLY_SECTIONS,
  type Media,
  placeSection,
  SECTION_VARIANTS,
  type Section,
  type SectionOf,
  VARIANT_LABELS,
} from '@vitrio/site-schema';
import { Button, Field, Select, Textarea, TextInput } from '@vitrio/ui';
import { formatDecimal, formatShortDay } from '../core/format';
import { PhotoField } from './photo-field';
import { SiteEditorStore } from './site-editor-store';

/** Limites affichées (identiques au schéma partagé, qui reste la seule vérification). */
const MAX = {
  services: 12,
  gallery: 24,
  reviews: 6,
  highlights: 3,
  cities: 40,
  benefits: 4,
  steps: 5,
  faq: 8,
} as const;

/**
 * Textes et photos d'une section. Chaque saisie met à jour le brouillon (enregistré
 * automatiquement) ; les erreurs viennent du schéma partagé (`contentIssues`).
 */
@Component({
  selector: 'vt-section-form',
  imports: [NgIcon, Button, Field, Select, Textarea, TextInput, PhotoField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-3.5' },
  templateUrl: './section-form.html',
})
export class SectionForm {
  readonly section = input.required<Section>();
  readonly index = input.required<number>();
  /** Éditeur avancé (Premium) : disposition et page de la section. */
  readonly advanced = input(false, { transform: booleanAttribute });
  readonly multiPage = input(false, { transform: booleanAttribute });

  private readonly store = inject(SiteEditorStore);
  protected readonly uploadsEnabled = computed(() => this.store.server()?.uploadsEnabled ?? false);
  protected readonly stockPhotos = computed(() => this.store.server()?.stockPhotos ?? []);
  protected readonly max = MAX;
  protected readonly ratings = [5, 4, 3, 2, 1];
  protected readonly decimal = formatDecimal;

  protected readonly variants = computed(() =>
    SECTION_VARIANTS[this.section().type].map((variant) => ({
      variant,
      label: capitalize(VARIANT_LABELS[`${this.section().type}:${variant}`] ?? variant),
    })),
  );
  /** Pages où placer la section (jamais l'en-tête ni les mentions légales). */
  protected readonly pages = computed(() =>
    this.multiPage() && !HOME_ONLY_SECTIONS.includes(this.section().type)
      ? (this.store.draft()?.content.pages ?? [])
      : [],
  );
  protected readonly pageSlug = computed(
    () => this.pages().find((page) => page.sections.includes(this.section().id))?.slug ?? '',
  );

  protected setPage(slug: string): void {
    const id = this.section().id;
    this.store.updateContent((content) => placeSection(content, id, slug || null));
  }

  /** Identifiant de champ unique dans l'écran. */
  protected id(path: string): string {
    return `${this.section().id}-${path.replace(/\./g, '-')}`;
  }

  /** Erreur du champ `path` de cette section. */
  protected error(path: string): string | undefined {
    return this.store.issues()[`sections.${this.index()}.${path}`];
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
  }

  protected patch(values: Partial<Section>): void {
    this.store.updateSection(
      this.section().id,
      (section) => ({ ...section, ...values }) as Section,
    );
  }

  // --- Listes ---------------------------------------------------------------

  protected hero(): SectionOf<'hero'> {
    return this.section() as SectionOf<'hero'>;
  }
  protected services(): SectionOf<'services'> {
    return this.section() as SectionOf<'services'>;
  }
  protected gallery(): SectionOf<'gallery'> {
    return this.section() as SectionOf<'gallery'>;
  }
  protected reviews(): SectionOf<'reviews'> {
    return this.section() as SectionOf<'reviews'>;
  }
  protected area(): SectionOf<'area'> {
    return this.section() as SectionOf<'area'>;
  }

  protected about(): SectionOf<'about'> {
    return this.section() as SectionOf<'about'>;
  }
  protected benefits(): SectionOf<'benefits'> {
    return this.section() as SectionOf<'benefits'>;
  }
  protected process(): SectionOf<'process'> {
    return this.section() as SectionOf<'process'>;
  }
  protected faq(): SectionOf<'faq'> {
    return this.section() as SectionOf<'faq'>;
  }

  /** Listes de textes (atouts, étapes, questions) : même logique, champ `items` ou `steps`. */
  protected setEntry(key: 'items' | 'steps', index: number, values: Record<string, string>): void {
    const list = this.entries(key);
    const entry = list[index];
    if (entry) this.patchList(key, replaceAt(list, index, { ...entry, ...values }));
  }
  protected addEntry(key: 'items' | 'steps', blank: Record<string, string>): void {
    this.patchList(key, [...this.entries(key), blank]);
  }
  protected removeEntry(key: 'items' | 'steps', index: number): void {
    this.patchList(key, removeAt(this.entries(key), index));
  }
  private entries(key: 'items' | 'steps'): Record<string, string>[] {
    return ((this.section() as unknown as Record<string, unknown>)[key] ?? []) as Record<
      string,
      string
    >[];
  }
  private patchList(key: 'items' | 'steps', list: Record<string, string>[]): void {
    this.patch({ [key]: list } as Partial<Section>);
  }

  protected setHighlight(index: number, text: string): void {
    this.patch({ highlights: replaceAt(this.hero().highlights, index, text) });
  }
  protected addHighlight(): void {
    this.patch({ highlights: [...this.hero().highlights, ''] });
  }
  protected removeHighlight(index: number): void {
    this.patch({ highlights: removeAt(this.hero().highlights, index) });
  }

  protected setService(
    index: number,
    values: Partial<SectionOf<'services'>['items'][number]>,
  ): void {
    const items = this.services().items;
    const item = items[index];
    if (item) this.patch({ items: replaceAt(items, index, { ...item, ...values }) });
  }
  protected addService(): void {
    this.patch({ items: [...this.services().items, { title: '', description: '' }] });
  }
  protected removeService(index: number): void {
    this.patch({ items: removeAt(this.services().items, index) });
  }

  protected setGalleryItem(index: number, image: Media | undefined, caption?: string): void {
    const items = this.gallery().items;
    if (!image) {
      this.patch({ items: removeAt(items, index) });
      return;
    }
    const item = items[index];
    this.patch({
      items: replaceAt(items, index, { ...item, image, caption: caption ?? item?.caption }),
    });
  }
  protected addGalleryPhoto(image: Media | undefined): void {
    if (image) this.patch({ items: [...this.gallery().items, { image }] });
  }

  protected setReview(index: number, values: Partial<SectionOf<'reviews'>['items'][number]>): void {
    const items = this.reviews().items;
    const item = items[index];
    if (item) this.patch({ items: replaceAt(items, index, { ...item, ...values }) });
  }
  protected addReview(): void {
    this.patch({ items: [...this.reviews().items, { author: '', text: '', rating: 5 }] });
  }
  protected removeReview(index: number): void {
    this.patch({ items: removeAt(this.reviews().items, index) });
  }

  protected citiesText(): string {
    return this.area().cities.join('\n');
  }
  protected setCities(text: string): void {
    // Une commune par ligne ; les lignes vides sont ignorées.
    this.patch({
      cities: text
        .split('\n')
        .map((city) => city.trim())
        .filter(Boolean),
    });
  }
  /** Première erreur sur une commune (la liste est saisie dans un seul champ). */
  protected citiesError(): string | undefined {
    const prefix = `sections.${this.index()}.cities`;
    const entry = Object.entries(this.store.issues()).find(([path]) => path.startsWith(prefix));
    return entry?.[1];
  }

  protected syncedOn(iso: string): string {
    return formatShortDay(iso.slice(0, 10));
  }
}

function replaceAt<T>(items: readonly T[], index: number, value: T): T[] {
  return items.map((item, position) => (position === index ? value : item));
}

function removeAt<T>(items: readonly T[], index: number): T[] {
  return items.filter((_item, position) => position !== index);
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
