import { NgTemplateOutlet } from '@angular/common';
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChild,
  Directive,
  inject,
  input,
  model,
  TemplateRef,
} from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import {
  BrnSheet,
  BrnSheetClose,
  BrnSheetContent,
  BrnSheetOverlay,
  BrnSheetTitle,
} from '@spartan-ng/brain/sheet';
import { Button } from '../button/button';
import { cn } from '../core/cn';

/** Contenu du panneau : `<ng-template vtDrawerContent>…</ng-template>`. */
@Directive({ selector: 'ng-template[vtDrawerContent]' })
export class DrawerContent {
  readonly template = inject(TemplateRef);
}

/** Actions de l'en-tête, avant « Fermer » : `<ng-template vtDrawerActions>…</ng-template>`. */
@Directive({ selector: 'ng-template[vtDrawerActions]' })
export class DrawerActions {
  readonly template = inject(TemplateRef);
}

/**
 * Panneau latéral (fiche prospect, menu mobile), construit sur `BrnSheet` de spartan :
 * fenêtre modale, focus piégé puis restauré, fermeture par Échap, clic sur le fond ou le
 * bouton « Fermer ». `[(open)]` pilote l'ouverture.
 *
 * Le contenu est fourni en template (`vtDrawerContent`) : il n'est créé qu'à l'ouverture
 * et détruit à la fermeture (pas de requêtes ni d'état qui survivent au panneau).
 */
@Component({
  selector: 'vt-drawer',
  imports: [
    NgTemplateOutlet,
    NgIcon,
    Button,
    BrnSheet,
    BrnSheetOverlay,
    BrnSheetContent,
    BrnSheetClose,
    BrnSheetTitle,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[attr.title]': 'null' },
  template: `
    <brn-sheet [side]="side()" [state]="open() ? 'open' : 'closed'" (closed)="open.set(false)">
      <brn-sheet-overlay [class]="overlayClasses" />
      <section *brnSheetContent [class]="panelClasses()" [style.--drawer-width]="width()">
        <header class="flex items-center gap-1.5" [class.px-4]="!padded()" [class.pt-4]="!padded()">
          <h2 brnSheetTitle class="flex-1 text-[13px] font-semibold text-faint">{{ title() }}</h2>
          @if (actions(); as actions) {
            <ng-container [ngTemplateOutlet]="actions.template" />
          }
          <button vtButton brnSheetClose variant="secondary" size="icon-sm" aria-label="Fermer">
            <ng-icon name="lucideX" size="16" aria-hidden="true" />
          </button>
        </header>
        @if (content(); as content) {
          <ng-container [ngTemplateOutlet]="content.template" />
        }
      </section>
    </brn-sheet>
  `,
})
export class Drawer {
  readonly open = model(false);
  readonly title = input.required<string>();
  readonly side = input<'left' | 'right'>('right');
  /** Largeur sur grand écran (440 px pour la fiche prospect, 256 pour le menu). */
  readonly width = input('440px');
  /** Marges intérieures ; à désactiver quand le contenu a les siennes (sidebar du menu mobile). */
  readonly padded = input(true, { transform: booleanAttribute });

  protected readonly content = contentChild(DrawerContent);
  protected readonly actions = contentChild(DrawerActions);

  /**
   * Classes du fond, passées en liaison et non en attribut statique : `BrnSheetOverlay` les
   * applique au fond CDK ; en attribut, Angular les poserait aussi sur l'hôte, qui resterait
   * affiché par-dessus la page.
   */
  protected readonly overlayClasses =
    'fixed inset-0 z-50 bg-ink/40 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0';

  protected readonly panelClasses = computed(() =>
    cn(
      'fixed inset-y-0 z-50 flex w-full max-w-(--drawer-width) flex-col overflow-y-auto bg-surface shadow-overlay',
      this.padded() ? 'gap-[22px] p-6' : 'gap-0 p-0',
      'animate-in duration-200',
      this.side() === 'right'
        ? 'right-0 slide-in-from-right border-l border-line'
        : 'left-0 slide-in-from-left border-r border-line',
    ),
  );
}
