import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { loadDragPreview } from "@ui/app/drag-preview.ts";
import type { DockLayout } from "@ui/components/dock-layout.ts";
import type { DockPanelPlacement } from "@ui/components/dock-panel-layout.ts";
import { flag } from "../carbon/carbon-element";
import { PanelDivider } from "./resizable-divider";

export type DockController = DockLayout<DockPanelPlacement>;

/** What a dock looks like at one moment. The controller itself changes in place. */
export type DockView = Readonly<{
  controller: DockController;
  open: boolean;
  placement: DockPanelPlacement;
  /** The CSS height at the bottom, the CSS width at the side. */
  size: string;
  /** The panel lies beside the page whatever its own placement says, like the sidebar of a chat. */
  rightOnly: boolean;
  resizer: DockController["resizer"];
}>;

/**
 * Reads the controller of createDockLayout(). Its `notify` tells when to read again:
 *
 *     private readonly revision = signal(0);
 *     private readonly layout = createDockLayout({
 *       layout: terminalPanelLayout,
 *       reservationPrefix: "terminal",
 *       isAvailable: () => true,
 *       notify: () => this.revision.update((value) => value + 1),
 *     });
 *     readonly dock = computed(() => (this.revision(), readDock(this.layout)));
 *
 * The owner also calls `connect()`, `syncReservation()` and `dispose()`.
 */
export function readDock(controller: DockController): DockView {
  const { dock: placement, size, rightOnly } = controller.frame;
  return {
    controller,
    open: controller.open,
    placement,
    size,
    rightOnly,
    resizer: controller.resizer,
  };
}

/** The movable edge of a dock. It draws nothing where the size is fixed, as in a full window. */
@Component({
  selector: "app-dock-resizer",
  imports: [PanelDivider],
  template: `
    @if (dock().resizer; as resizer) {
      <app-resizable-divider
        [label]="label()"
        [orientation]="resizer.orientation"
        [splitRatio]="resizer.splitRatio"
        [minRatio]="resizer.minRatio"
        [maxRatio]="resizer.maxRatio"
        [measureRatio]="resizer.measureRatio"
        [measureSize]="resizer.measureSize"
        (resizeStarted)="prepare()"
        (resized)="resize($event)"
        (resizeEnded)="dock().controller.finishResize()"
      />
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    app-resizable-divider {
      --resize-handle-line-inline: 0px;

      position: absolute;
      z-index: 2;
      inset-block: 0;
      left: 0;

      /* The dock lies on the right in every language, so its edge is always the left one. */
      &:dir(rtl) {
        --resize-handle-line-inline: calc(100% - var(--resize-handle-line-size, 1px));
      }

      &[aria-orientation="horizontal"] {
        --resize-handle-line-block: 0px;

        inset-block: 0 auto;
        right: 0;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DockResizer {
  readonly dock = input.required<DockView>();
  readonly label = input.required<string>();

  /** Has the preview of the page's new size ready before the first move. */
  protected prepare(): void {
    void loadDragPreview();
  }

  protected resize(splitRatio: number): void {
    this.dock().controller.resize(new CustomEvent("resize", { detail: { splitRatio } }));
  }
}

/**
 * A panel at the bottom, at the right side, over the page or, embedded, in a layout of its owner:
 *
 *     @if (dock().open) {
 *       <app-dock-panel
 *         [dock]="dock()"
 *         [label]="'terminal.title' | t"
 *         [resizeLabel]="'terminal.resize' | t"
 *       >
 *         <app-panel-header withTabs>…</app-panel-header>
 *         …
 *       </app-dock-panel>
 *     }
 *
 * The preview of a drag (app/drag-preview-runtime.ts) finds the docks by the names of the original
 * hosts. Keep those: `openclaw-terminal-panel`, `openclaw-browser-panel`, `openclaw-desktop-panel`,
 * `openclaw-link-reader-panel`, and the class `assistant-panel`.
 */
@Component({
  selector: "app-dock-panel",
  imports: [DockResizer],
  template: `
    @if (!embedded() && resizeLabel()) {
      <app-dock-resizer [dock]="dock()" [label]="resizeLabel()" />
    }
    <ng-content />
  `,
  host: {
    role: "region",
    "[attr.aria-label]": "label()",
    "[attr.data-dock]": "mode()",
    "[style.--dock-size]": "dock().size",
    "[style.--dock-right]": "outerSize('right')",
    "[style.--dock-bottom]": "outerSize('bottom')",
  },
  styles: `
    :host {
      position: fixed;
      z-index: 60;
      display: flex;
      flex-direction: column;
      min-width: 0;
      min-height: 0;
      overflow: hidden;
      background: var(--bg);
      color: var(--text);
    }

    :host([data-dock="bottom"]) {
      right: var(--dock-right);
      bottom: var(--dock-bottom);
      left: var(--shell-nav-width, 0px);
      height: var(--dock-size);
    }

    :host([data-dock="right"]) {
      top: max(
        var(--shell-topbar-height, 0px),
        min(
          var(--openclaw-native-window-controls-width, 0px),
          var(--openclaw-native-titlebar-height, 0px)
        )
      );
      right: var(--dock-right);
      bottom: var(--dock-bottom);
      width: var(--dock-size);
      max-width: 100%;
    }

    :host([data-dock="main"]) {
      top: var(--shell-topbar-height, 0px);
      right: 0;
      bottom: 0;
      left: var(--shell-nav-width, 0px);
    }

    :host([data-dock="fullscreen"]) {
      inset: 0;
    }

    :host([data-dock="embedded"]) {
      position: relative;
      z-index: auto;
      flex: 1 1 0;
      width: 100%;
      height: 100%;
    }

    @media (forced-colors: active) {
      :host([data-dock="bottom"]),
      :host([data-dock="right"]) {
        border: 0 solid CanvasText;
      }

      :host([data-dock="bottom"]) {
        border-block-start-width: 1px;
      }

      :host([data-dock="right"]) {
        border-left-width: 1px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DockPanel {
  readonly dock = input.required<DockView>();
  /** The name of the panel for assistive technology. */
  readonly label = input.required<string>();
  /** The name of the edge that can be moved. Without it the size is fixed. */
  readonly resizeLabel = input("");
  /** Reservation prefixes of the docks between this one and the edge of the window. */
  readonly outerDocks = input<readonly string[]>([]);
  /** Fills its parent, for a panel inside of another. */
  readonly embedded = input(false, { transform: flag });
  /** Fills the window. */
  readonly fullscreen = input(false, { transform: flag });

  protected readonly mode = computed(() =>
    this.embedded() ? "embedded" : this.fullscreen() ? "fullscreen" : this.dock().placement,
  );

  protected outerSize(side: "right" | "bottom"): string {
    const sizes = this.outerDocks().map((prefix) => `var(--oc-${prefix}-reserve-${side}, 0px)`);
    return `calc(${["0px", ...sizes].join(" + ")})`;
  }
}
