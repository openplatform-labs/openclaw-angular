import {
  type ComponentRef,
  computed,
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  TemplateRef,
  untracked,
} from "@angular/core";
import {
  createTooltipSurface,
  isFocusingQuietly,
  type TooltipSettings,
  type TooltipSurface,
  type TooltipTrigger,
} from "./tooltip-surface";

export type TooltipOptions = Omit<TooltipSettings, "anchor" | "content" | "rich">;

const attached = new Set<Tooltip>();

/**
 * A tooltip for hover and keyboard focus:
 *
 *     <button [appTooltip]="'common.copy' | t">...</button>
 *     <span tabindex="0" [appTooltip]="details" [appTooltipOptions]="{ placement: 'right' }">...</span>
 *     <ng-template #details>Text with <a href="...">a link</a></ng-template>
 *
 * It opens after a short rest of the mouse, never by touch unless `openOnClick` is set, and not at
 * all when the trigger already shows the same text in full. A plain `title` attribute gets the same
 * tooltip through TitleTooltips; use this directive for rich content, for options and where the
 * text must be known to assistive technology at any time.
 */
@Directive({
  selector: "[appTooltip]",
  host: {
    "data-tooltip-trigger": "",
    "[attr.aria-description]": "description()",
    "(pointerenter)": "pointerEnter($event)",
    "(pointerdown)": "pointerDown()",
    "(focusin)": "focusIn()",
  },
})
export class Tooltip {
  readonly content = input.required<string | TemplateRef<unknown> | null | undefined>({
    alias: "appTooltip",
  });
  readonly options = input<TooltipOptions>({}, { alias: "appTooltipOptions" });

  private readonly injector = inject(Injector);
  private readonly element = inject<ElementRef<TooltipTrigger>>(ElementRef).nativeElement;
  private surface: ComponentRef<TooltipSurface> | undefined;
  private readonly settings = computed((): TooltipSettings => {
    const content = this.content() ?? undefined;
    return {
      ...this.options(),
      anchor: this.element,
      ...(content instanceof TemplateRef ? { rich: content } : { content }),
    };
  });
  /** `aria-describedby` takes over as soon as the tooltip exists. */
  protected readonly description = computed(() => {
    const { content, describe = true, descriptionTarget } = this.settings();
    return describe && !descriptionTarget ? content || null : null;
  });

  constructor() {
    effect(() => {
      const settings = this.settings();
      untracked(() => this.surface?.instance.configure(settings));
    });
    inject(DestroyRef).onDestroy(() => this.detach());
  }

  /** Whether the reader sees it now. Its content must not take the focus otherwise. */
  isOpen(): boolean {
    return this.surface?.instance.isOpen() ?? false;
  }

  protected pointerEnter(event: PointerEvent): void {
    if (event.pointerType !== "touch") {
      this.attach("pointer");
    }
  }

  protected pointerDown(): void {
    if (this.options().openOnClick) {
      this.attach();
    }
  }

  protected focusIn(): void {
    if (!isFocusingQuietly()) {
      this.attach("focus");
    }
  }

  private attach(input?: "pointer" | "focus"): void {
    if (this.surface) {
      return;
    }
    for (const other of attached) {
      if (!other.surface?.instance.isOpen()) {
        other.detach();
      }
    }
    attached.add(this);
    this.surface = createTooltipSurface(this.injector);
    this.surface.instance.configure(untracked(this.settings));
    if (input) {
      this.surface.instance.preview(input);
    }
  }

  private detach(): void {
    attached.delete(this);
    this.surface?.destroy();
    this.surface = undefined;
  }
}
