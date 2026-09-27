import { ChangeDetectionStrategy, Component, computed, Directive, input } from '@angular/core';
import { cn } from '../core/cn';

const FIELD =
  // 16 px sur mobile : en dessous, Safari iOS zoome au focus.
  'w-full rounded-field border border-field-border bg-surface px-3.5 font-sans text-base text-ink lg:text-[15px] ' +
  'placeholder:text-faint focus:outline-2 focus:outline-offset-1 focus:outline-primary ' +
  'disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-error';

/** Champ texte : `<input vtInput />`. */
@Directive({
  selector: 'input[vtInput]',
  host: { '[class]': 'classes()' },
})
export class TextInput {
  readonly userClass = input<string>('', { alias: 'class' });
  protected readonly classes = computed(() => cn(FIELD, 'h-11', this.userClass()));
}

/** Zone de texte : `<textarea vtTextarea></textarea>`. */
@Directive({
  selector: 'textarea[vtTextarea]',
  host: { '[class]': 'classes()' },
})
export class Textarea {
  readonly userClass = input<string>('', { alias: 'class' });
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
  protected readonly classes = computed(() => cn(FIELD, 'h-11 cursor-pointer', this.userClass()));
}

let nextFieldId = 0;

/**
 * Libellé, aide et erreur autour d'un champ. Le champ porte lui-même `aria-invalid`
 * quand `error` est renseigné. Donner au champ l'id `controlId` et
 * `aria-describedby` = `describedBy` :
 *
 *   <vt-field label="Nom" controlId="name" #f>
 *     <input vtInput id="name" [attr.aria-describedby]="f.describedBy()" />
 *   </vt-field>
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

  private readonly uid = `vt-field-${nextFieldId++}`;
  protected readonly hintId = `${this.uid}-hint`;
  protected readonly errorId = `${this.uid}-error`;

  /** Valeur à mettre dans `aria-describedby` du champ. */
  readonly describedBy = computed(() =>
    this.error() ? this.errorId : this.hint() ? this.hintId : null,
  );
}
