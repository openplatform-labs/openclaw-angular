import { NgTemplateOutlet } from "@angular/common";
import {
  ApplicationRef,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  type ComponentRef,
  createComponent,
  DestroyRef,
  ElementRef,
  EnvironmentInjector,
  inject,
  type Injector,
  signal,
  type TemplateRef,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { hideOverlayAnchor, showOverlayAnchor } from "@ui/components/overlay-anchor.ts";
import type { OverlayNativeAdapter } from "@ui/components/overlay-types.ts";
import { observeTooltipContent } from "@ui/components/tooltip-mutations.ts";
import { TooltipOwner, type TooltipPolicyProps } from "@ui/components/tooltip-owner.ts";
import { resolveTransientContainer } from "@ui/components/transient-container.ts";
import { composedAncestors } from "@ui/lib/navigation-click.ts";
import { OverlayController } from "./overlay-controller";

export type TooltipTrigger = HTMLElement | SVGElement;

export interface TooltipSettings extends Omit<TooltipPolicyProps, "anchor" | "autoSize"> {
  readonly anchor?: TooltipTrigger;
  /** Shown instead of the text. It can hold links and buttons. */
  readonly rich?: TemplateRef<unknown>;
  readonly class?: string;
}

/** With the members of the source's tooltip element that neutral code of ui/src uses. */
type TooltipHost = HTMLElement & {
  anchor?: TooltipTrigger | null;
  focusTriggerWithoutOpening?(target: HTMLElement, options?: FocusOptions): void;
};

const surfaces = new WeakMap<Node, TooltipSurface>();
let focusingQuietly = false;

export const isFocusingQuietly = () => focusingQuietly;

/** Moves the focus without opening the tooltip of the target. */
export function focusWithoutTooltip(
  target: HTMLElement | null | undefined,
  options?: FocusOptions,
): void {
  if (!target) {
    return;
  }
  const owner = composedAncestors(target)
    .map((node) => surfaces.get(node))
    .find((surface) => surface !== undefined);
  focusingQuietly = true;
  if (owner) {
    owner.focusTriggerWithoutOpening(target, options);
  } else {
    target.focus(options);
  }
  focusingQuietly = false;
}

/** The trigger itself, or the element around an icon. */
function htmlElementOf(trigger: TooltipTrigger): HTMLElement {
  const element = composedAncestors(trigger).find((node) => node instanceof HTMLElement);
  return element ?? trigger.ownerDocument.body;
}

/**
 * One tooltip in the document. TooltipOwner of ui/src decides when it opens and closes, and
 * describes the trigger. Templates use the directive `[appTooltip]`, which creates one on demand.
 */
@Component({
  selector: "openclaw-tooltip",
  imports: [NgTemplateOutlet],
  template: `
    <div
      #surface
      class="oc-overlay tooltip-surface"
      popover="manual"
      role="tooltip"
      data-phase="hidden"
      [id]="owner.id"
      (pointerenter)="owner.handleContentPointerEnter($event)"
      (pointerleave)="owner.handleContentPointerLeave($event)"
    >
      @if (!settings().rich && settings().content; as text) {
        <span class="tooltip-content">{{ text }}</span>
      }
      <span
        #rich
        class="tooltip-rich-content"
        inert
        (focusin)="owner.handleFocusIn()"
        (focusout)="owner.handleFocusOut($event)"
      >
        <ng-container [ngTemplateOutlet]="settings().rich ?? null" />
      </span>
    </div>
  `,
  styleUrls: ["./styles/overlay.css", "./styles/tooltip.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'", "[class]": "settings().class ?? ''" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TooltipSurface {
  protected readonly settings = signal<TooltipSettings>({});
  private readonly surface = viewChild.required<ElementRef<HTMLElement>>("surface");
  private readonly rich = viewChild.required<ElementRef<HTMLElement>>("rich");
  private readonly changes = inject(ChangeDetectorRef);
  private readonly host = inject<ElementRef<TooltipHost>>(ElementRef).nativeElement;

  protected readonly owner: TooltipOwner = this.createOwner();
  private readonly controller: OverlayController = new OverlayController({
    id: () => this.owner.id,
    surface: () => this.surface().nativeElement,
    placement: () => this.owner.resolvedPlacement,
    disabled: () => this.settings().disabled ?? false,
    transient: () => false,
    options: () => ({
      native: this.native,
      exclusiveGroup: "tooltip",
      dismissOutsidePointer: false,
      dismissOutsideFocus: false,
      dismissEscape: false,
      reflectTriggerExpanded: false,
      isValid: () => !this.settings().disabled && Boolean(this.owner.trigger?.isConnected),
      onInteraction: (event, target) => this.owner.handleInteraction(event, target),
      interactionElements: () => (this.owner.trigger ? [this.owner.trigger] : []),
    }),
    opened: (open) => this.owner.acceptedOpen(open),
  });
  /**
   * Browsers keep one open popover for each source, the newest, and forget it when it closes. A text
   * names none, so that Tab still leads into the menu or popover its trigger opens meanwhile.
   */
  private readonly native: OverlayNativeAdapter = {
    isOpen: (surface) => surface.matches(":popover-open"),
    show: (surface, source) => {
      showOverlayAnchor(surface);
      try {
        surface.showPopover(source && this.hasRichContent() ? { source } : undefined);
      } finally {
        if (!surface.matches(":popover-open")) {
          hideOverlayAnchor(surface);
        }
      }
    },
    hide: (surface) => surface.hidePopover(),
  };
  private stopContent: (() => void) | undefined;
  private source: HTMLElement | undefined;

  readonly isOpen = this.controller.isOpen.asReadonly();

  constructor() {
    this.host.focusTriggerWithoutOpening = (target, options) =>
      this.focusTriggerWithoutOpening(target, options);
    inject(DestroyRef).onDestroy(() => {
      this.stopContent?.();
      this.owner.dispose();
      this.forget();
    });
  }

  /** Puts the tooltip next to its trigger, or updates it. */
  configure(settings: TooltipSettings): void {
    const { anchor } = settings;
    if (anchor !== this.host.anchor) {
      this.forget();
      this.host.anchor = anchor;
    }
    this.settings.set(settings);
    this.changes.detectChanges();
    if (!anchor) {
      this.owner.refresh();
      return;
    }
    surfaces.set(anchor, this);
    this.place(anchor);
    this.stopContent ??= observeTooltipContent(
      document,
      [this.rich().nativeElement],
      () => this.owner.contentChanged(),
      { subtree: false },
    );
    this.owner.refresh();
    if (this.isOpen()) {
      this.controller.reposition();
    }
  }

  /** What happened on the trigger before this tooltip existed. */
  preview(input: "pointer" | "focus"): void {
    const { anchor, content } = this.settings();
    if (anchor) {
      this.owner.previewForAnchor(anchor, content ?? "", input);
    }
  }

  /** For content that is not Angular's. */
  appendContent(node: Node): void {
    this.rich().nativeElement.append(node);
  }

  contains(target: EventTarget | null): boolean {
    return target instanceof Node && this.host.contains(target);
  }

  focusTriggerWithoutOpening(target: HTMLElement, options?: FocusOptions): void {
    this.owner.focusTriggerWithoutOpening(target, options);
  }

  /** Whether it can hold something to focus. */
  private hasRichContent(): boolean {
    return Boolean(
      untracked(this.settings).rich || this.rich().nativeElement.childElementCount > 0,
    );
  }

  private place(anchor: TooltipTrigger): void {
    const { host } = this;
    if (this.hasRichContent()) {
      // Tab leads from the trigger into the content.
      const neighbour = htmlElementOf(anchor);
      if (host.previousSibling !== neighbour) {
        neighbour.after(host);
      }
      return;
    }
    const container = resolveTransientContainer(composedAncestors(anchor), document);
    if (container && host.parentNode !== container) {
      container.append(host);
    }
  }

  private forget(): void {
    const { anchor } = this.host;
    if (anchor && surfaces.get(anchor) === this) {
      surfaces.delete(anchor);
    }
  }

  /**
   * Where Tab leads into the content. Browsers skip an open popover whose source never has the
   * focus, so a trigger that only holds controls, such as a chip with a cross, names its last one.
   */
  private sourceOf(trigger: TooltipTrigger): HTMLElement {
    const element = htmlElementOf(trigger);
    if (!this.settings().rich || element.tabIndex >= 0) {
      return element;
    }
    const controls = [...element.querySelectorAll<HTMLElement>("*")].filter(
      (control) => control.tabIndex >= 0 && !control.matches(":disabled"),
    );
    return controls.at(-1) ?? element;
  }

  private createOwner(): TooltipOwner {
    const surface = () => this.surface().nativeElement;
    const rich = () => this.rich().nativeElement;
    return new TooltipOwner(this.host, {
      props: () => untracked(this.settings),
      trigger: () => null,
      richContent: () => [...rich().childNodes].filter((node) => !(node instanceof Comment)),
      richContainer: rich,
      get surface() {
        return surface();
      },
      requestOpen: (open) => this.request(open),
      retire: () => {
        this.controller.retire();
        this.owner.acceptedOpen(false);
      },
      preview: () => undefined,
    });
  }

  private request(open: boolean): boolean {
    const { trigger } = this.owner;
    if (open && trigger) {
      if (!this.isOpen()) {
        this.source = this.sourceOf(trigger);
      }
      return this.controller.openFrom(this.source ?? htmlElementOf(trigger), {
        positionAnchor: trigger,
      });
    }
    const closed = this.controller.close("none");
    if (!this.isOpen()) {
      // Also ends the delay of an opening that did not happen yet.
      this.owner.acceptedOpen(false);
    }
    return closed;
  }
}

export function createTooltipSurface(injector: Injector): ComponentRef<TooltipSurface> {
  const reference = createComponent(TooltipSurface, {
    environmentInjector: injector.get(EnvironmentInjector),
  });
  injector.get(ApplicationRef).attachView(reference.hostView);
  return reference;
}
