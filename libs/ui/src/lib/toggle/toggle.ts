import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  forwardRef,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { type ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { BrnSwitch, BrnSwitchThumb } from '@spartan-ng/brain/switch';

/**
 * Interrupteur (maquette Paramètres), construit sur `BrnSwitch` de spartan :
 * rôle `switch`, `aria-checked`, clavier (Espace, Entrée). Utilisable avec
 * `[(checked)]` ou un formulaire réactif. Toujours donner un libellé : `aria-label`
 * ou `aria-labelledby`.
 */
@Component({
  selector: 'vt-toggle',
  imports: [BrnSwitch, BrnSwitchThumb],
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => Toggle), multi: true }],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'inline-flex',
    '[attr.aria-label]': 'null',
    '[attr.aria-labelledby]': 'null',
    '[attr.aria-describedby]': 'null',
  },
  template: `
    <brn-switch
      [class]="switchClass"
      [checked]="checked()"
      [disabled]="isDisabled()"
      [id]="inputId()"
      [aria-label]="ariaLabel()"
      [aria-labelledby]="ariaLabelledby()"
      [aria-describedby]="ariaDescribedby()"
      (checkedChange)="onCheckedChange($event)"
      (touched)="onTouched()"
    >
      <span
        brnSwitchThumb
        class="block size-4 rounded-full bg-surface shadow-segment transition-transform data-[state=checked]:translate-x-[18px]"
      ></span>
    </brn-switch>
  `,
})
export class Toggle implements ControlValueAccessor {
  /**
   * Classes du bouton interne, passées en liaison : en attribut statique, elles iraient aussi
   * sur l'hôte `brn-switch` (`display: contents`), dont le `::after` agrandi couvrirait alors
   * toute la ligne.
   */
  protected readonly switchClass =
    "relative inline-flex h-[22px] w-10 shrink-0 cursor-pointer items-center rounded-full p-[3px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-[state=checked]:bg-primary data-[state=unchecked]:bg-toggle-off data-disabled:cursor-not-allowed data-disabled:opacity-50 max-lg:after:absolute max-lg:after:-inset-x-0.5 max-lg:after:-inset-y-[11px] max-lg:after:content-['']";

  readonly checkedInput = input(false, { alias: 'checked', transform: booleanAttribute });
  readonly checked = linkedSignal(this.checkedInput);
  readonly checkedChange = output<boolean>();

  readonly disabled = input(false, { transform: booleanAttribute });
  protected readonly isDisabled = linkedSignal(this.disabled);

  readonly inputId = input<string | null>(null);
  readonly ariaLabel = input<string | null>(null, { alias: 'aria-label' });
  readonly ariaLabelledby = input<string | null>(null, { alias: 'aria-labelledby' });
  readonly ariaDescribedby = input<string | null>(null, { alias: 'aria-describedby' });

  private onChange: (value: boolean) => void = () => undefined;
  protected onTouched: () => void = () => undefined;

  protected onCheckedChange(value: boolean): void {
    this.checked.set(value);
    this.onChange(value);
    this.checkedChange.emit(value);
  }

  writeValue(value: boolean): void {
    this.checked.set(Boolean(value));
  }

  registerOnChange(fn: (value: boolean) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.isDisabled.set(isDisabled);
  }
}
