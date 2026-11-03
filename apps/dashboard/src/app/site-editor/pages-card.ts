import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
} from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import { HOME_ONLY_SECTIONS, SECTION_LABELS, type SitePage, slugify } from '@weboria/site-schema';
import { Button, Card, Field, Select, TextInput } from '@weboria/ui';
import { SiteEditorStore } from './site-editor-store';

/**
 * Pages en plus de l'accueil (éditeur avancé, Premium, étape 23) : titre, adresse et
 * description de chaque page. Une page se crée avec une section de l'accueil ; les autres s'y
 * placent depuis le formulaire de la section (« Afficher sur »).
 */
@Component({
  selector: 'vt-pages-card',
  imports: [NgIcon, Button, Card, Field, Select, TextInput],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <vt-card title="Pages du site" class="gap-3">
      <p class="text-xs text-muted">
        L’accueil affiche les sections placées sur aucune page. Une page sans section visible
        n’apparaît pas sur le site. Pour placer une section sur une page, ouvrez-la : « Afficher sur
        ».
      </p>
      @for (message of globalErrors(); track message) {
        <p class="text-[13px] font-medium text-error" role="alert">{{ message }}</p>
      }
      @for (page of pages(); track $index; let i = $index) {
        <fieldset class="flex flex-col gap-2.5 rounded-control border border-line-soft p-3">
          <legend class="px-1 text-[13px] font-semibold">
            {{ page.title || 'Nouvelle page' }}
          </legend>
          <vt-field label="Titre" [controlId]="'page-' + i + '-title'" [error]="error(i, 'title')">
            <input
              vtInput
              maxlength="60"
              [id]="'page-' + i + '-title'"
              [value]="page.title"
              (input)="patch(i, { title: value($event) })"
            />
          </vt-field>
          <vt-field
            label="Adresse"
            hint="Après le nom de domaine, par exemple : nos-services"
            [controlId]="'page-' + i + '-slug'"
            [error]="error(i, 'slug')"
          >
            <input
              vtInput
              maxlength="40"
              [id]="'page-' + i + '-slug'"
              [value]="page.slug"
              (change)="setSlug(i, $event)"
            />
          </vt-field>
          <vt-field
            label="Description (Google)"
            [controlId]="'page-' + i + '-description'"
            [error]="error(i, 'description')"
          >
            <input
              vtInput
              maxlength="170"
              [id]="'page-' + i + '-description'"
              [value]="page.description"
              (input)="patch(i, { description: value($event) })"
            />
          </vt-field>
          <button
            vtButton
            variant="ghost"
            size="sm"
            class="h-11 self-start lg:h-[34px]"
            (click)="remove(i)"
          >
            <ng-icon name="lucideTrash2" size="14" aria-hidden="true" />
            Supprimer la page<span class="sr-only"> {{ page.title }}</span>
          </button>
        </fieldset>
      }
      @if (homeSections().length && pages().length < maxPages) {
        <div class="flex items-center gap-2">
          <label for="page-add" class="sr-only">Section de la nouvelle page</label>
          <select vtSelect id="page-add" class="flex-1" #section>
            @for (option of homeSections(); track option.id) {
              <option [value]="option.id">{{ option.label }}</option>
            }
          </select>
          <button
            vtButton
            variant="secondary"
            size="sm"
            class="h-11 lg:h-[34px]"
            (click)="add(section.value)"
          >
            <ng-icon name="lucidePlus" size="14" aria-hidden="true" />
            Nouvelle page
          </button>
        </div>
      }
    </vt-card>
  `,
})
export class PagesCard {
  private readonly store = inject(SiteEditorStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** Limite du schéma partagé (`pages`, 6 au plus). */
  protected readonly maxPages = 6;
  protected readonly pages = computed(() => this.store.draft()?.content.pages ?? []);
  /** Sections de l'accueil qui peuvent ouvrir une page. */
  protected readonly homeSections = computed(() => {
    const content = this.store.draft()?.content;
    if (!content) return [];
    const placed = new Set(content.pages.flatMap((page) => page.sections));
    return content.sections
      .filter((s) => !HOME_ONLY_SECTIONS.includes(s.type) && !placed.has(s.id))
      .map((s) => ({ id: s.id, label: SECTION_LABELS[s.type] }));
  });

  protected error(index: number, field: string): string | undefined {
    return this.store.issues()[`pages.${index}.${field}`];
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected slug(value: string): string {
    return slugify(value).slice(0, 40).replace(/-+$/, '');
  }

  /** Adresse normalisée, réécrite dans le champ même si elle ne change pas. */
  protected setSlug(index: number, event: Event): void {
    const input = event.target as HTMLInputElement;
    input.value = this.slug(input.value);
    this.patch(index, { slug: input.value });
  }

  /** Erreurs des pages sans champ (adresses en double, sections). */
  protected readonly globalErrors = computed(() =>
    Object.entries(this.store.issues())
      .filter(([path]) => path === 'pages' || /^pages\.\d+\.sections/.test(path))
      .map(([, message]) => message),
  );

  protected patch(index: number, values: Partial<SitePage>): void {
    this.store.updateContent((content) => ({
      ...content,
      pages: content.pages.map((page, i) => (i === index ? { ...page, ...values } : page)),
    }));
  }

  /** Page créée avec une section de l'accueil, titrée comme elle (à modifier). */
  protected add(sectionId: string): void {
    const option = this.homeSections().find((s) => s.id === sectionId);
    if (!option) return;
    this.store.updateContent((content) => ({
      ...content,
      pages: [
        ...content.pages,
        {
          slug: this.slug(option.label),
          title: option.label,
          description: `${option.label} : en savoir plus.`,
          sections: [sectionId],
        },
      ],
    }));
  }

  /** Ses sections reviennent sur l'accueil. */
  protected remove(index: number): void {
    const title = this.pages()[index]?.title ?? '';
    if (!window.confirm(`Supprimer la page « ${title} » ? Ses sections reviennent sur l’accueil.`))
      return;
    this.store.updateContent((content) => ({
      ...content,
      pages: content.pages.filter((_page, i) => i !== index),
    }));
    // Le bouton disparaît avec la page : le focus va sur « Nouvelle page ».
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLElement>('#page-add')?.focus(),
      {
        injector: this.injector,
      },
    );
  }
}
