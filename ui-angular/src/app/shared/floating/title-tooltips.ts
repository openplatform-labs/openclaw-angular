import { type ComponentRef, inject, Injectable, Injector } from "@angular/core";
import { collectTooltipNameText, isTooltipTriggerElement } from "@ui/components/tooltip-content.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { anchorFromNavigationEvent } from "@ui/lib/navigation-click.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { ToastService } from "../../core/toasts/toast.service";
import {
  createTooltipSurface,
  isFocusingQuietly,
  type TooltipSurface,
  type TooltipTrigger,
} from "./tooltip-surface";

/** A link preview that cannot show anything sends this to leave the link to its title. */
const PREVIEW_UNAVAILABLE = "link-reader-hover-preview-unavailable";
const CONTROLS = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';
const EXPLICIT = "openclaw-tooltip, [data-tooltip-trigger]";
const OBSERVED = [
  "title",
  "data-tooltip",
  "data-file-path",
  "aria-hidden",
  "aria-haspopup",
  "aria-expanded",
  "href",
];

type Input = "pointer" | "focus";

/** Without the title this element would have no accessible name. */
function namedByTitle(element: Element): boolean {
  if (
    element.matches("[aria-label], [aria-labelledby], img[alt], input[alt]") ||
    collectTooltipNameText(element).trim()
  ) {
    return false;
  }
  return element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement ||
    element instanceof HTMLSelectElement
    ? !element.labels?.length && !element.matches("[type=button], [type=submit], [type=reset]")
    : true;
}

/** Shows the title of one element and gives the attribute back afterwards. */
class ActiveTitle {
  readonly path: string | null;
  readonly held: Record<Input, boolean> = { pointer: false, focus: false };
  private title: string | null;
  private label: string | null = null;
  private tooltip: ComponentRef<TooltipSurface> | undefined;
  private descriptionTarget: () => Element | null = () => this.anchor;
  private readonly stops: (() => void)[] = [];
  private readonly observer = new MutationObserver((records) => this.changed(records));

  constructor(
    readonly anchor: TooltipTrigger,
    readonly link: HTMLAnchorElement | null,
    private readonly ownsPreview: () => boolean,
    private readonly ended: () => void,
  ) {
    this.path = anchor.getAttribute("data-file-path");
    this.title = anchor.getAttribute("title");
    if (this.title !== null) {
      this.replaceTitle();
    }
    this.stops.push(
      listen(anchor, "pointerleave", () => this.release("pointer")),
      listen(anchor, "focusout", (event) => {
        const next = event instanceof FocusEvent ? event.relatedTarget : null;
        if (!(next instanceof Node && anchor.contains(next))) {
          this.release("focus");
        }
      }),
    );
    this.observer.observe(anchor, {
      attributes: true,
      attributeFilter: OBSERVED,
      characterData: true,
      subtree: true,
    });
    if (link && !anchor.contains(link)) {
      this.observer.observe(link, { attributes: true, attributeFilter: ["href"] });
    }
    for (const root of new Set([document, anchor.getRootNode()])) {
      this.observer.observe(root, { childList: true, subtree: true });
    }
  }

  /** The hint of an element, whose title may be put away at the moment. */
  hintOf(element: Element): string | null {
    return element === this.anchor ? this.title : element.getAttribute("title");
  }

  show(injector: Injector, input: Input, describe: () => Element | null, failed: OnFailure): void {
    this.descriptionTarget = describe;
    const text = this.text();
    if (!text && !this.path) {
      return;
    }
    this.tooltip = createTooltipSurface(injector);
    if (this.path) {
      const slot = document.createElement("span");
      slot.className = "markdown-file-tooltip";
      slot.textContent = this.path;
      this.tooltip.instance.appendContent(slot);
      this.renderPath(slot, this.path, failed);
    }
    this.update();
    this.tooltip.instance.preview(input);
  }

  describe(target: () => Element | null): void {
    if (target() !== this.descriptionTarget()) {
      this.descriptionTarget = target;
      this.update();
    }
  }

  contains(target: EventTarget | undefined): boolean {
    return this.tooltip?.instance.contains(target ?? null) ?? false;
  }

  end(): void {
    this.observer.disconnect();
    this.stops.splice(0).forEach((stop) => stop());
    if (this.title !== null && this.anchor.getAttribute("title") === "") {
      this.anchor.setAttribute("title", this.title);
    }
    this.restoreLabel();
    this.tooltip?.destroy();
    this.tooltip = undefined;
  }

  private update(): void {
    this.tooltip?.instance.configure({
      anchor: this.anchor,
      content: this.path ? "" : this.text(),
      disabled: this.popupOpen(),
      descriptionTarget: () => this.descriptionTarget(),
    });
  }

  private text(): string {
    return this.ownsPreview() || this.popupOpen()
      ? ""
      : (this.anchor.getAttribute("data-tooltip") ?? this.title ?? "");
  }

  /** The tooltip would cover what the element has opened, and take the first Escape from it. */
  private popupOpen(): boolean {
    return this.anchor.matches(
      ':is([aria-haspopup="dialog"], [aria-haspopup="menu"])[aria-expanded="true"]',
    );
  }

  private renderPath(slot: HTMLElement, path: string, failed: OnFailure): void {
    void import("./file-path-tooltip")
      .then(({ renderFilePath }) => {
        if (slot.isConnected && this.tooltip) {
          this.stops.push(renderFilePath(slot, path));
        }
      })
      .catch((error: unknown) => {
        if (this.tooltip) {
          this.ended();
          failed(error);
        }
      });
  }

  private release(input: Input): void {
    this.held[input] = false;
    // The tooltip of a path has a button, so it closes by its own rules.
    if (!this.held.pointer && !this.held.focus && !this.path) {
      this.ended();
    }
  }

  private changed(records: readonly MutationRecord[]): void {
    const { anchor } = this;
    if (!anchor.isConnected || anchor.getAttribute("data-file-path") !== this.path) {
      this.ended();
      return;
    }
    const own = records.filter(
      ({ target }) => anchor.contains(target) || target === (this.link as Node | null),
    );
    if (own.length === 0) {
      return;
    }
    if (own.some(({ target, attributeName }) => target === anchor && attributeName === "title")) {
      this.title = anchor.getAttribute("title");
    }
    this.restoreLabel();
    if (this.title !== null) {
      this.replaceTitle();
    }
    this.observer.takeRecords();
    this.update();
  }

  /** The browser would show its own tooltip next to ours. */
  private replaceTitle(): void {
    if (this.title && namedByTitle(this.anchor)) {
      this.label = this.title;
      this.anchor.setAttribute("aria-label", this.label);
    }
    this.anchor.setAttribute("title", "");
  }

  private restoreLabel(): void {
    if (this.label !== null && this.anchor.getAttribute("aria-label") === this.label) {
      this.anchor.removeAttribute("aria-label");
    }
    this.label = null;
  }
}

type OnFailure = (error: unknown) => void;

/**
 * Replaces the browser's tooltips for `title` with ours, on the whole page and without any markup.
 * `data-tooltip` is a hint that is not a title, and `data-file-path` a path that can be copied.
 *
 * The app starts it once: `provideAppInitializer(() => inject(TitleTooltips).start())`.
 */
@Injectable({ providedIn: "root" })
export class TitleTooltips {
  private readonly injector = inject(Injector);
  private readonly toasts = inject(ToastService);
  private readonly previews = new Set<(link: HTMLAnchorElement) => boolean>();
  private active: ActiveTitle | undefined;
  private stop: (() => void) | undefined;

  /** Names the links that show a preview, and no title, on hover. Returns its release. */
  registerLinkPreviews(owns: (link: HTMLAnchorElement) => boolean): () => void {
    this.previews.add(owns);
    return () => this.previews.delete(owns);
  }

  start(): void {
    if (this.stop) {
      return;
    }
    const stops = ["pointerover", "focusin", PREVIEW_UNAVAILABLE].map((type) =>
      listen(document, type, (event: Event) => this.discover(event), true),
    );
    this.stop = () => stops.forEach((stop) => stop());
  }

  end(): void {
    this.stop?.();
    this.stop = undefined;
    this.release();
  }

  private release(): void {
    const { active } = this;
    this.active = undefined;
    active?.end();
  }

  private discover(event: Event): void {
    const touch = event instanceof PointerEvent && event.pointerType === "touch";
    if (touch || (event.type === "focusin" && isFocusingQuietly())) {
      return;
    }
    const path = event.composedPath();
    if (this.active?.path && this.active.contains(path[0])) {
      return;
    }
    const elements = path.filter(isTooltipTriggerElement);
    const input: Input =
      event.type === "focusin" || (event instanceof CustomEvent && event.detail === "focus")
        ? "focus"
        : "pointer";
    const anchor = this.anchorOf(elements);
    // The title goes away, but a tooltip of its own on an inner element wins.
    const explicit = elements.some((element) => element.matches(EXPLICIT));
    const link = anchorFromNavigationEvent(event);
    const control =
      elements.find((element) => element.matches(CONTROLS)) ??
      elements.find((element) => element instanceof HTMLLabelElement)?.control;
    const describe = () => (control?.isConnected ? control : (anchor ?? null));

    const { active } = this;
    if (active && anchor === active.anchor && event.type !== PREVIEW_UNAVAILABLE) {
      active.held[input] = true;
      if (input === "focus" || (control && !active.held.focus)) {
        active.describe(describe);
      }
      return;
    }
    // A focused element keeps its tooltip while the mouse crosses the page.
    if (!anchor && (active?.path || (active?.held.focus && input === "pointer"))) {
      return;
    }
    this.release();
    if (!anchor) {
      return;
    }
    const next = new ActiveTitle(
      anchor,
      link,
      () => link !== null && [...this.previews].some((owns) => owns(link)),
      () => {
        if (this.active === next) {
          this.release();
        }
      },
    );
    next.held[input] = true;
    this.active = next;
    if (!explicit) {
      next.show(this.injector, input, describe, (error) =>
        this.toasts.show({ severity: "error", message: formatUiError(error) }),
      );
    }
  }

  /** The nearest element with a hint. An empty hint ends the search without one. */
  private anchorOf(elements: readonly TooltipTrigger[]): TooltipTrigger | undefined {
    for (const element of elements) {
      if (element.localName === "iframe") {
        return undefined;
      }
      const hint =
        element.getAttribute("data-file-path") ??
        element.getAttribute("data-tooltip") ??
        (this.active ? this.active.hintOf(element) : element.getAttribute("title"));
      if (hint !== null) {
        return hint ? element : undefined;
      }
    }
    return undefined;
  }
}
