import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  untracked,
} from "@angular/core";
import { loadDragPreview, previewDrag } from "@ui/app/drag-preview.ts";
import { cancelLayout, scheduleLayout } from "@ui/lib/layout-frame.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { createResizeObserver } from "../../../core/adapters/observers";
import { createPointerDrag } from "../../../core/adapters/pointer-drag";
import { transcriptColumnWidth, type ComposerWidthOptions } from "./composer-width-options";

const MINIMUM_WIDTH = 480;
const KEY_STEP = 20;
const DRAG_THRESHOLD = 3;

/** The first ancestor with a box. */
function regionOf(shell: HTMLElement): HTMLElement {
  let region = shell.parentElement ?? shell;
  while (region.parentElement && getComputedStyle(region).display === "contents") {
    region = region.parentElement;
  }
  return region;
}

/**
 * The left edge of the composer. Dragging it, or its arrow keys, changes the width of the composer
 * and the messages on both sides. Enter, Home or a double click take back the width from before.
 * Port of ui/src/pages/chat/components/chat-composer-width-edge.tsx.
 */
@Component({
  selector: "div[openclawComposerWidthEdge]",
  template: "",
  styles: `
    :host {
      position: absolute;
      left: -8px;
      width: 8px;
      cursor: ew-resize;
      touch-action: none;
    }

    @media (pointer: coarse) and (max-width: 1100px) {
      :host {
        display: none;
      }
    }
  `,
  host: {
    class: "agent-chat__composer-width-edge",
    role: "separator",
    tabindex: "0",
    "aria-orientation": "vertical",
    "[attr.aria-label]": "label()",
    "(pointerdown)": "startDrag($event)",
    "(dblclick)": "reset($event)",
    "(keydown)": "keydown($event)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerWidthEdge {
  readonly options = input.required<ComposerWidthOptions>();
  readonly shell = input.required<HTMLElement>();
  readonly field = input.required<HTMLElement>();

  protected readonly label = computed(() => t("common.resizeMessageWidth"));
  private readonly edge = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly drag = createPointerDrag();
  private retired = false;
  private dragging = false;
  /** The width from before this edge changed it. */
  private baseline: string | undefined;
  private lastWidth: string | null | undefined = null;
  private minimumWidth = MINIMUM_WIDTH;
  private refreshMinimum = true;

  constructor() {
    const width = computed(() => this.options().chatMessageMaxWidth ?? undefined);
    const transcript = computed(() => this.options().getTranscriptElement?.() ?? null);
    afterRenderEffect(() => {
      const next = width();
      transcript();
      if (next !== this.lastWidth) {
        this.baseline = next;
        this.refreshMinimum = true;
      }
      this.lastWidth = next;
      untracked(() => this.measure());
    });
    createResizeObserver(
      () => {
        const element = transcript();
        const shell = this.shell();
        return [shell, this.field(), regionOf(shell), ...(element ? [element] : [])];
      },
      () => scheduleLayout(this, () => untracked(() => this.measure())),
    );
    inject(DestroyRef).onDestroy(() => {
      this.retired = true;
      cancelLayout(this);
      this.drag.cancel();
    });
  }

  private availableWidth(): number {
    const shell = this.shell();
    const region = regionOf(shell);
    const style = getComputedStyle(region);
    const shellStyle = getComputedStyle(shell);
    const read = (from: CSSStyleDeclaration, name: string) =>
      Number.parseFloat(from.getPropertyValue(name)) || 0;
    const inset =
      read(shellStyle, "--chat-composer-inline-inset") ||
      (read(shellStyle, "--chat-composer-side-inset") || 36) / 2;
    const available =
      region.clientWidth - read(style, "padding-left") - read(style, "padding-right") - 2 * inset;
    const transcript = this.options().getTranscriptElement?.();
    return Math.max(
      0,
      transcript?.isConnected ? Math.min(available, transcriptColumnWidth(transcript)) : available,
    );
  }

  private clamp(width: number): number {
    const available = this.availableWidth();
    const minimum = Math.min(this.minimumWidth, available);
    return Math.round(Math.max(minimum, Math.min(available, width)));
  }

  private measure(): void {
    if (this.retired || !this.edge.isConnected) {
      return;
    }
    const { edge } = this;
    const available = this.availableWidth();
    const field = this.field().getBoundingClientRect();
    const shell = this.shell().getBoundingClientRect();
    edge.style.top = `${field.top - shell.top + 18}px`;
    edge.style.bottom = `${Math.max(0, shell.bottom - field.bottom) + 18}px`;
    const width = Math.round(shell.width);
    if (this.refreshMinimum && available >= MINIMUM_WIDTH) {
      this.minimumWidth = Math.min(MINIMUM_WIDTH, width);
      this.refreshMinimum = false;
    }
    edge.setAttribute("aria-valuenow", String(width));
    edge.setAttribute("aria-valuemin", String(Math.min(this.minimumWidth, available, width)));
    edge.setAttribute("aria-valuemax", String(Math.round(available)));
  }

  private writable(): boolean {
    return !this.retired && this.edge.isConnected && Boolean(this.options().onComposerWidthChange);
  }

  private commit(value: string | undefined): void {
    if (this.writable()) {
      this.lastWidth = value;
      this.options().onComposerWidthChange?.(value);
    }
  }

  protected startDrag(event: PointerEvent): void {
    if (!this.writable() || event.button !== 0 || !event.isPrimary || this.dragging) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    void loadDragPreview();
    const shell = this.shell();
    const root =
      shell.closest<HTMLElement>(".chat, .new-session-page") ?? shell.parentElement ?? shell;
    const start = shell.getBoundingClientRect().width;
    const origin = event.clientX;
    let width = start;
    let moved = false;
    const finish = (save: boolean) => {
      this.dragging = false;
      previewDrag({ thread: undefined });
      if (save && moved && Math.abs(width - start) >= DRAG_THRESHOLD) {
        this.commit(`${width}px`);
      }
    };
    this.dragging = this.drag.start(event, this.edge, {
      move: (next) => {
        const delta = next.clientX - origin;
        if (!moved && Math.abs(delta) < DRAG_THRESHOLD) {
          return;
        }
        moved = true;
        // The composer is centered, so it grows on both sides.
        width = this.clamp(start - 2 * delta);
        previewDrag({ thread: { root, width } });
      },
      end: () => finish(true),
      cancel: () => finish(false),
    });
  }

  protected reset(event: MouseEvent): void {
    if (this.writable()) {
      event.preventDefault();
      event.stopPropagation();
      this.drag.cancel();
      this.commit(this.baseline);
    }
  }

  protected keydown(event: KeyboardEvent): void {
    if (!this.writable() || event.ctrlKey || event.altKey || event.metaKey || this.dragging) {
      return;
    }
    if (event.key === "Enter" || event.key === "Home") {
      event.preventDefault();
      this.commit(this.baseline);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const current = this.shell().getBoundingClientRect().width;
      const next = this.clamp(current + (event.key === "ArrowLeft" ? KEY_STEP : -KEY_STEP));
      if (Math.abs(next - current) >= 1) {
        this.commit(`${next}px`);
      }
    }
  }
}
