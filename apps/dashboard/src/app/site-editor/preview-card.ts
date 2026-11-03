import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  model,
  signal,
  viewChild,
} from '@angular/core';
import { DomSanitizer, type SafeResourceUrl } from '@angular/platform-browser';
import { NgIcon } from '@ng-icons/core';
import { hasFeature, PREVIEW_PATH_PREFIX } from '@weboria/shared-types';
import { sectionRoute } from '@weboria/site-schema';
import { SegmentedControl, Skeleton } from '@weboria/ui';
import { SiteContext } from '../core/site/site-context';
import { SiteEditorApi } from './site-editor-api';
import { SiteEditorStore } from './site-editor-store';

export type PreviewDevice = 'desktop' | 'mobile';

/** Largeur simulée : écran d'ordinateur (réduit pour tenir dans la carte), téléphone. */
const DESKTOP_WIDTH = 1280;
const MOBILE_WIDTH = 390;
const FRAME_HEIGHT = 760;
/** Lien renouvelé avant son expiration (30 min). */
const RENEW_BEFORE_MS = 2 * 60_000;

/**
 * Aperçu en direct du brouillon (maquette AppMonSite) : le vrai rendu d'apps/sites, chargé
 * dans une iframe par un lien signé, rechargé après chaque enregistrement et placé sur la
 * section en cours de modification.
 */
@Component({
  selector: 'vt-preview-card',
  imports: [NgIcon, SegmentedControl, Skeleton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'flex min-w-0 flex-col overflow-hidden rounded-card border border-line bg-surface',
  },
  template: `
    <div class="flex items-center gap-2.5 bg-segment px-3.5 py-2.5">
      <span class="hidden gap-2.5 sm:flex" aria-hidden="true">
        <span class="size-2.5 rounded-full bg-error/70"></span>
        <span class="size-2.5 rounded-full bg-accent-border"></span>
        <span class="size-2.5 rounded-full bg-success/70"></span>
      </span>
      <span
        class="flex min-w-0 flex-1 items-center gap-1.5 rounded-control bg-surface px-3 py-1.5 text-xs text-faint"
      >
        <ng-icon name="lucideLock" size="12" aria-hidden="true" />
        <span class="truncate">{{ host() ?? 'Aperçu du brouillon' }}</span>
      </span>
      <vt-segmented-control
        aria-label="Affichage de l’aperçu"
        [options]="devices"
        [(value)]="device"
      />
    </div>
    <div
      #viewport
      class="relative flex justify-center overflow-hidden bg-background"
      [style.height.px]="viewportHeight()"
    >
      @if (src(); as url) {
        <iframe
          class="max-w-none shrink-0 origin-top border-0 bg-surface"
          [class.shadow-overlay]="device() === 'mobile'"
          [class.rounded-tile]="device() === 'mobile'"
          [class.my-4]="device() === 'mobile'"
          title="Aperçu de votre site (brouillon)"
          [src]="url"
          [style.width.px]="frameWidth()"
          [style.height.px]="frameHeight()"
          [style.transform]="'scale(' + scale() + ')'"
          [style.transform-origin]="'top center'"
          (load)="loading.set(false)"
        ></iframe>
      }
      @if (loading() || !src()) {
        <div class="absolute inset-0 flex flex-col gap-3 bg-surface p-6" aria-hidden="true">
          <vt-skeleton class="h-10 w-full" />
          <vt-skeleton class="h-48 w-full" />
          <vt-skeleton class="h-24 w-2/3" />
        </div>
      }
      @if (error()) {
        <p
          class="absolute inset-x-4 bottom-4 rounded-control bg-surface p-3 text-sm text-error"
          role="alert"
        >
          {{ error() }}
        </p>
      }
    </div>
  `,
})
export class PreviewCard {
  /** Section à afficher (ancre de la page). */
  readonly sectionId = input<string | null>(null);
  readonly device = model<PreviewDevice>('desktop');

  private readonly api = inject(SiteEditorApi);
  private readonly store = inject(SiteEditorStore);
  private readonly siteContext = inject(SiteContext);
  private readonly plan = computed(() => this.siteContext.layout.value()?.plan ?? null);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly devices = [
    { value: 'desktop' as const, label: 'Ordinateur' },
    { value: 'mobile' as const, label: 'Mobile' },
  ];

  protected readonly host = computed(() => this.store.server()?.status.primaryHost ?? null);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  private readonly link = signal<{ url: string; expiresAt: number } | null>(null);
  private readonly width = signal(0);
  private readonly viewport = viewChild.required<ElementRef<HTMLElement>>('viewport');

  protected readonly frameWidth = computed(() =>
    this.device() === 'desktop' ? DESKTOP_WIDTH : MOBILE_WIDTH,
  );
  /** Réduction pour que l'écran simulé tienne dans la carte. */
  protected readonly scale = computed(() => {
    const available = this.width() - (this.device() === 'mobile' ? 32 : 0);
    return available > 0 ? Math.min(1, available / this.frameWidth()) : 1;
  });
  protected readonly frameHeight = computed(() =>
    this.device() === 'desktop' ? FRAME_HEIGHT / this.scale() : FRAME_HEIGHT - 32,
  );
  protected readonly viewportHeight = signal(FRAME_HEIGHT);

  /** Adresse de l'iframe : relue après chaque enregistrement, placée sur la section choisie. */
  protected readonly src = computed<SafeResourceUrl | null>(() => {
    const link = this.link();
    if (!link) return null;
    const sectionId = this.sectionId();
    const anchor = sectionId ? `#${encodeURIComponent(sectionId)}` : '';
    // Site multipage : la section peut être sur une autre page que l'accueil.
    const content = this.store.draft()?.content;
    const page =
      sectionId && content
        ? sectionRoute(content, sectionId, hasFeature(this.plan(), 'multiPage'))
        : '';
    return this.sanitizer.bypassSecurityTrustResourceUrl(
      `${link.url}${page}?v=${this.store.savedCount()}${anchor}`,
    );
  });

  constructor() {
    // Nouveau lien à l'ouverture et au changement de site ; renouvelé avant expiration.
    effect(() => {
      const siteId = this.store.siteId();
      if (siteId) void this.renew(siteId);
    });
    effect(() => {
      this.src();
      this.loading.set(true);
    });
    const timer = setInterval(() => {
      const link = this.link();
      const siteId = this.store.siteId();
      if (link && siteId && link.expiresAt - Date.now() < RENEW_BEFORE_MS) void this.renew(siteId);
    }, 60_000);
    this.destroyRef.onDestroy(() => clearInterval(timer));

    afterNextRender(() => {
      const element = this.viewport().nativeElement;
      const observer = new ResizeObserver(([entry]) =>
        this.width.set(entry?.contentRect.width ?? 0),
      );
      observer.observe(element);
      this.width.set(element.clientWidth);
      this.destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  private async renew(siteId: string): Promise<void> {
    try {
      const link = await this.api.previewLink(siteId);
      // Défense en profondeur : seule une page d'aperçu est chargée dans l'iframe.
      const url = new URL(link.url);
      if (!url.pathname.startsWith(PREVIEW_PATH_PREFIX) || !/^https?:$/.test(url.protocol)) {
        throw new Error('Lien d’aperçu inattendu');
      }
      this.link.set({ url: link.url, expiresAt: Date.parse(link.expiresAt) });
      this.error.set(null);
    } catch {
      this.error.set('L’aperçu ne peut pas être affiché pour le moment.');
    }
  }
}
