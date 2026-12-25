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
  output,
  signal,
  viewChild,
} from "@angular/core";
import close from "@carbon/icons/es/close/20.js";
import maximize from "@carbon/icons/es/maximize/20.js";
import minimize from "@carbon/icons/es/minimize/20.js";
import { registerDebugEnglish } from "@ui/i18n/locales/en-debug.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { createDebugOverlayLayout } from "@ui/pages/debug/debug-overlay-layout.runtime.ts";
import type { DebugOverlayMode } from "@ui/pages/debug/debug-overlay-state.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconButton } from "../../../shared/ui/icon-button";

registerEnglishCatalog(registerDebugEnglish);

type Layout = ReturnType<typeof createDebugOverlayLayout>;

/**
 * The window of the overlay, over every page. The pointer and the arrow keys move it by its header,
 * and its place is kept in the browser. The content is its body.
 */
@Component({
  selector: "app-debug-overlay-frame",
  imports: [IconButton, TranslatePipe],
  template: `
    <aside
      #frame
      class="debug-overlay"
      [class.debug-overlay--minimized]="minimized()"
      [attr.aria-label]="'debug.overlay.title' | t"
    >
      <header
        class="debug-overlay__header"
        role="group"
        tabindex="0"
        [attr.aria-label]="'debug.overlay.move' | t"
      >
        <div>
          @if (!minimized()) {
            <div class="debug-overlay__eyebrow">{{ "debug.overlay.eyebrow" | t }}</div>
          }
          <h2>{{ "debug.overlay.title" | t }}</h2>
        </div>
        <div class="debug-overlay__controls">
          <button
            appIconButton
            class="debug-overlay__control"
            [size]="28"
            [icon]="minimized() ? maximize : minimize"
            [label]="(minimized() ? 'debug.overlay.expand' : 'debug.overlay.minimize') | t"
            [style.--icon-button-size]="minimized() ? '24px' : null"
            (click)="toggleMode.emit()"
          ></button>
          <button
            appIconButton
            class="debug-overlay__control debug-overlay__close"
            [size]="28"
            [icon]="close"
            [label]="'common.close' | t"
            [style.--icon-button-size]="minimized() ? '24px' : null"
            (click)="dismiss.emit()"
          ></button>
        </div>
      </header>
      <div class="debug-overlay__body"><ng-content /></div>
    </aside>
  `,
  styleUrl: "./debug-overlay-frame.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DebugOverlayFrame {
  readonly mode = input.required<DebugOverlayMode>();
  readonly toggleMode = output();
  readonly dismiss = output();

  protected readonly minimized = computed(() => this.mode() === "minimized");
  protected readonly close = close;
  protected readonly maximize = maximize;
  protected readonly minimize = minimize;
  private readonly frame = viewChild.required<ElementRef<HTMLElement>>("frame");
  private readonly layout = signal<Layout | undefined>(undefined);

  constructor() {
    let destroyed = false;
    afterNextRender(() => {
      const element = this.frame().nativeElement;
      import("@ui/pages/debug/debug-overlay-layout.runtime.ts").then(
        ({ createDebugOverlayLayout }) => {
          if (!destroyed && element.isConnected) {
            this.layout.set(createDebugOverlayLayout(element));
          }
        },
        (error: unknown) =>
          console.error(
            "System busyness position controls could not load. Reload to retry.",
            error,
          ),
      );
    });
    // Before the new size is drawn: the layout measures the old one, and moves from there.
    effect(() => this.layout()?.update(this.mode()));
    inject(DestroyRef).onDestroy(() => {
      destroyed = true;
      this.layout()?.disconnect();
    });
  }
}
