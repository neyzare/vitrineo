import {
  ChangeDetectionStrategy,
  Component,
  computed,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
} from '@angular/core';
import { cn } from '../core/cn';

const FIELD =
  // 16 px sur mobile : en dessous, Safari iOS zoome au focus.
  'w-full rounded-field border border-field-border bg-surface px-3.5 font-sans text-base text-ink lg:text-[15px] ' +
  'placeholder:text-faint focus:outline-2 focus:outline-offset-1 focus:outline-primary ' +
  'disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-error';

/**
 * Champ placé dans un `vt-field` : relié à son aide ou à son erreur (`aria-describedby`) et
 * marqué invalide (`aria-invalid`) quand une erreur s'affiche, sans rien écrire dans l'écran.
 */
function linkToField(): void {
  const field = inject(Field, { optional: true });
  if (!field) return;
  const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  effect(() => {
    const describedBy = field.describedBy();
    if (describedBy) element.setAttribute('aria-describedby', describedBy);
    else if (element.getAttribute('aria-describedby')?.startsWith(FIELD_ID_PREFIX)) {
      element.removeAttribute('aria-describedby');
    }
    if (field.error()) element.setAttribute('aria-invalid', 'true');
    else if (element.getAttribute('aria-invalid') === 'true')
      element.removeAttribute('aria-invalid');
  });
}

/** Champ texte : `<input vtInput />`. */
@Directive({
  selector: 'input[vtInput]',
  host: { '[class]': 'classes()' },
})
export class TextInput {
  readonly userClass = input<string>('', { alias: 'class' });
  constructor() {
    linkToField();
  }
  protected readonly classes = computed(() => cn(FIELD, 'h-11', this.userClass()));
}

/** Zone de texte : `<textarea vtTextarea></textarea>`. */
@Directive({
  selector: 'textarea[vtTextarea]',
  host: { '[class]': 'classes()' },
})
export class Textarea {
  readonly userClass = input<string>('', { alias: 'class' });
  constructor() {
    linkToField();
  }
  protected readonly classes = computed(() =>
    cn(FIELD, 'min-h-24 resize-y py-2.5 leading-normal', this.userClass()),
  );
}

/**
 * Liste déroulante native (`<select vtSelect>`), comme dans la maquette Paramètres :
 * accessible au clavier et adaptée au mobile sans code supplémentaire.
 */
@Directive({
  selector: 'select[vtSelect]',
  host: { '[class]': 'classes()' },
})
export class Select {
  readonly userClass = input<string>('', { alias: 'class' });
  constructor() {
    linkToField();
  }
  protected readonly classes = computed(() => cn(FIELD, 'h-11 cursor-pointer', this.userClass()));
}

const FIELD_ID_PREFIX = 'vt-field-';
let nextFieldId = 0;

/**
 * Libellé, aide et erreur autour d'un champ. Donner au champ l'id `controlId` ; un champ
 * `vtInput`, `vtTextarea` ou `vtSelect` est relié tout seul à l'aide et à l'erreur :
 *
 *   <vt-field label="Nom" controlId="name">
 *     <input vtInput id="name" />
 *   </vt-field>
 *
 * Autre champ : `aria-describedby` = `describedBy` (`#f="vtField"`).
 */
@Component({
  selector: 'vt-field',
  exportAs: 'vtField',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col' },
  template: `
    <label class="mb-1.5 block text-[13px] font-semibold text-ink-2" [attr.for]="controlId()">{{
      label()
    }}</label>
    <ng-content />
    <!-- Zone persistante : une erreur qui apparaît est annoncée, sans interrompre. -->
    <div aria-live="polite">
      @if (error()) {
        <p class="mt-1.5 text-[13px] text-error" [id]="errorId">{{ error() }}</p>
      }
    </div>
    @if (!error() && hint()) {
      <p class="mt-1.5 text-[13px] text-muted" [id]="hintId">{{ hint() }}</p>
    }
  `,
})
export class Field {
  readonly label = input.required<string>();
  readonly controlId = input.required<string>();
  readonly hint = input<string>();
  readonly error = input<string>();

  private readonly uid = `${FIELD_ID_PREFIX}${nextFieldId++}`;
  protected readonly hintId = `${this.uid}-hint`;
  protected readonly errorId = `${this.uid}-error`;

  /** Valeur à mettre dans `aria-describedby` du champ. */
  readonly describedBy = computed(() =>
    this.error() ? this.errorId : this.hint() ? this.hintId : null,
  );
}
