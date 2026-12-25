import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  type Type,
} from "@angular/core";
import {
  clearLazyShellAction,
  persistLazyShellAction,
  readLazyShellAction,
} from "@ui/app/lazy-shell-action.ts";
import { retryStaleChunkReloadWhenReachable } from "@ui/app/stale-chunk-reload.ts";
import { DEBUG_OVERLAY_REQUEST_EVENT } from "@ui/components/panel-toggle-contract.ts";
import { registerDebugEnglish } from "@ui/i18n/locales/en-debug.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import {
  shouldCloseDebugOverlay,
  type DebugOverlayMode,
} from "@ui/pages/debug/debug-overlay-state.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { LazyViewError } from "../../../shared/ui/lazy-view-error";
import { LazyPart } from "../../../shell/outlet/lazy-part";
import { DebugOverlayFrame } from "./debug-overlay-frame";
import { DebugOverlayLoading } from "./debug-overlay-loading";
import { DEBUG_OVERLAY_TAG, DebugOverlayElement } from "./debug-overlay.element";

registerEnglishCatalog(registerDebugEnglish);

const ACTION = { eventType: DEBUG_OVERLAY_REQUEST_EVENT } as const;

/**
 * How busy the system is, in a small window over every page. The shell opens it with the methods
 * of its element. Escape closes it: the large window from everywhere, the small one from inside.
 */
@Component({
  selector: "openclaw-debug-overlay",
  imports: [
    DebugOverlayFrame,
    DebugOverlayLoading,
    LazyViewError,
    NgComponentOutlet,
    TranslatePipe,
  ],
  template: `
    @if (shownMode(); as shown) {
      <app-debug-overlay-frame [mode]="shown" (toggleMode)="toggleMode()" (dismiss)="close()">
        @let state = content.state();
        @if (state.status === "ready") {
          @for (key of [contentKey()]; track key) {
            <ng-container
              [ngComponentOutlet]="state.value"
              [ngComponentOutletInputs]="{ minimized: shown === 'minimized' }"
            />
          }
        } @else if (state.status === "error" && !state.retrying) {
          <app-lazy-view-error
            inline
            [actionLabel]="'common.retry' | t"
            [error]="state.error"
            [stale]="state.stale"
            [subtitle]="'debug.overlay.title' | t"
            (retry)="content.retry()"
          />
        } @else {
          <app-debug-overlay-loading [minimized]="shown === 'minimized'" />
        }
      </app-debug-overlay-frame>
    }
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DebugOverlay {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly mode = signal<DebugOverlayMode | "closed">("closed");
  /** A new number starts the readings again. */
  protected readonly contentKey = signal(0);
  protected readonly shownMode = computed(() => {
    const mode = this.mode();
    return mode === "closed" ? null : mode;
  });
  protected readonly content = new LazyPart<Type<unknown>>({
    load: async () => (await import("./debug-overlay-content")).DebugOverlayContent,
    retryStale: (canReload) =>
      retryStaleChunkReloadWhenReachable({ canReload: () => canReload() && this.remember() }),
  });
  /** The document opens the overlay again when it is loaded anew before the code is there. */
  private remembered = false;
  private focusOrigin: HTMLElement | undefined;

  constructor() {
    const { element } = this;
    if (!(element instanceof DebugOverlayElement)) {
      throw new Error(`The overlay needs the element "${DEBUG_OVERLAY_TAG}".`);
    }
    element.controller = {
      open: (mode) => this.open(mode),
      toggle: () => {
        if (untracked(this.mode) === "expanded") {
          this.close();
        } else {
          this.open("expanded");
        }
      },
    };
    effect((onCleanup) => {
      if (this.shownMode() !== null) {
        onCleanup(listen(document, "keydown", (event) => this.closeOnEscape(event), true));
      }
    });
    effect(() => {
      if (this.content.state().status === "ready") {
        this.forget();
      }
    });
    inject(DestroyRef).onDestroy(() => {
      element.controller = undefined;
      this.forget();
    });
  }

  protected toggleMode(): void {
    this.mode.update((mode) => (mode === "minimized" ? "expanded" : "minimized"));
  }

  protected close(): void {
    const origin = this.focusOrigin;
    this.focusOrigin = undefined;
    const returnsFocus = origin?.isConnected && this.element.contains(document.activeElement);
    this.mode.set("closed");
    if (untracked(this.content.state).status !== "ready") {
      this.content.close();
      this.forget();
    }
    if (returnsFocus) {
      origin.focus({ preventScroll: true });
    }
  }

  private open(mode: DebugOverlayMode): void {
    if (untracked(this.mode) === "closed") {
      const { activeElement } = document;
      if (activeElement instanceof HTMLElement && activeElement !== document.body) {
        this.focusOrigin = activeElement;
      }
      this.contentKey.update((key) => key + 1);
      if (untracked(this.content.state).status !== "ready") {
        this.remember();
        this.content.open();
      }
    }
    this.mode.set(mode);
  }

  private closeOnEscape(event: KeyboardEvent): void {
    if (shouldCloseDebugOverlay(event, untracked(this.mode), this.element)) {
      event.preventDefault();
      this.close();
    }
  }

  private remember(): boolean {
    this.remembered = persistLazyShellAction(ACTION);
    return this.remembered;
  }

  private forget(): void {
    if (this.remembered && readLazyShellAction()?.eventType === DEBUG_OVERLAY_REQUEST_EVENT) {
      clearLazyShellAction();
    }
    this.remembered = false;
  }
}
