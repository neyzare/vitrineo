import { computed, Directive, ElementRef, inject, input } from '@angular/core';
import { cn } from '../core/cn';

export type ButtonVariant =
  'primary' | 'secondary' | 'dark' | 'accent' | 'ghost' | 'danger' | 'danger-solid' | 'white';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon' | 'icon-sm';

const BASE =
  'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap font-sans font-semibold transition-[color,background-color,border-color] ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ' +
  'disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 ' +
  '[&_ng-icon]:shrink-0 ' +
  // Zone tactile d'au moins 44 px sur mobile, sans changer l'apparence.
  "relative max-lg:after:absolute max-lg:after:-inset-y-1.5 max-lg:after:-inset-x-1 max-lg:after:content-['']";

const VARIANTS: Readonly<Record<ButtonVariant, string>> = {
  primary: 'bg-primary text-surface hover:bg-primary-dark',
  secondary: 'border border-field-border bg-surface text-ink hover:bg-surface-hover',
  dark: 'bg-ink text-surface hover:bg-ink-hover',
  accent: 'bg-accent text-ink hover:bg-accent-hover',
  ghost: 'bg-transparent text-ink-2 hover:bg-hover hover:text-ink',
  danger: 'bg-danger-soft text-danger-ink hover:text-danger-ink-hover',
  /** Confirmation d'une action définitive (suppression du compte). */
  'danger-solid': 'bg-error text-surface hover:bg-danger-ink',
  white: 'bg-surface text-primary-dark hover:bg-primary-soft',
};

const SIZES: Readonly<Record<ButtonSize, string>> = {
  sm: 'h-[34px] rounded-control px-3 text-[13px]',
  md: 'h-[42px] rounded-field px-4 text-sm',
  lg: 'h-[54px] rounded-tile px-6 text-base',
  icon: 'size-[42px] rounded-field p-0',
  'icon-sm': 'size-8 rounded-control p-0',
};

/**
 * Bouton ou lien stylé : `<button vtButton>` ou `<a vtButton>` (garde l'élément natif,
 * donc le clavier et les lecteurs d'écran). Un bouton icône doit avoir un `aria-label`.
 */
@Directive({
  selector: 'button[vtButton], a[vtButton]',
  host: {
    '[class]': 'classes()',
    '[attr.data-variant]': 'variant()',
    '[attr.data-size]': 'size()',
    '[attr.type]': 'isButton ? type() : null',
  },
})
export class Button {
  readonly variant = input<ButtonVariant>('primary');
  readonly size = input<ButtonSize>('md');
  /** `button` par défaut : un `vtButton` dans un formulaire ne le soumet pas par accident. */
  readonly type = input<'button' | 'submit' | 'reset'>('button');
  readonly userClass = input<string>('', { alias: 'class' });

  protected readonly isButton =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement.tagName === 'BUTTON';

  protected readonly classes = computed(() =>
    cn(BASE, VARIANTS[this.variant()], SIZES[this.size()], this.userClass()),
  );
}
