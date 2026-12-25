import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
} from "@angular/core";
import { cancelLayout, scheduleLayout } from "@ui/lib/layout-frame.ts";
import type { SidebarColumn } from "@ui/pages/chat/sidebar-layout-types.ts";
import {
  SIDEBAR_MIN_HEIGHT_PX,
  SIDEBAR_MIN_WIDTH_PX,
  sidebarDock,
} from "@ui/pages/chat/sidebar-layout.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { PanelDivider } from "../../../shared/panel/resizable-divider";
import { REGION_CONTEXT, REGION_RUNTIME } from "./region-context";

/** At most this part of the pane, so that the conversation keeps a usable size. */
const LARGEST_PART = 0.6;

/**
 * Moves the line between conversation and side panel. The size is stored once the reader lets go.
 * Source: chat-sidebar-region-divider.tsx.
 */
@Component({
  selector: "app-sidebar-region-divider",
  imports: [PanelDivider, TranslatePipe],
  template: `
    <app-resizable-divider
      class="sidebar-column__divider"
      [label]="'chat.sidePanel.resize' | t"
      [orientation]="dock() === 'bottom' ? 'horizontal' : 'vertical'"
      [splitRatio]="0.5"
      [minRatio]="0.05"
      [maxRatio]="0.95"
      [measureRatio]="measureRatio"
      [measureSize]="measureSize"
      (resizeStarted)="begin()"
      (resized)="resize($event)"
      (resizeEnded)="finish()"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarRegionDivider {
  readonly column = input.required<SidebarColumn>();

  private readonly context = inject(REGION_CONTEXT);
  private readonly runtime = inject(REGION_RUNTIME);
  protected readonly dock = computed(() => sidebarDock(this.context.layout()));
  private readonly dimension = computed(() => (this.dock() === "bottom" ? "height" : "width"));
  private readonly commit = {};
  private pending: { columnId: string; size: number } | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      cancelLayout(this.commit);
      this.context.elements.shell.removeAttribute("data-sidebar-resizing");
    });
  }

  private measure() {
    const { shell, primary } = this.context.elements;
    const dimension = this.dimension();
    const surfaces = [primary, ...this.runtime.panelElements.values()];
    const main = surfaces.find((element) => element.dataset["region"] === "main");
    const panel = surfaces.find(
      (element) => element.dataset["region"] === "side" && !element.hidden,
    );
    const mainSize = main?.getBoundingClientRect()[dimension] ?? 0;
    const panelSize = panel?.getBoundingClientRect()[dimension] ?? this.column()[dimension];
    const panelFirst =
      this.dock() !== "bottom" &&
      (this.dock() === "left") !== (getComputedStyle(shell).direction === "rtl");
    return { mainSize, panelSize, panelFirst, total: mainSize + panelSize };
  }

  protected readonly measureRatio = (): number => {
    const { mainSize, panelSize, panelFirst, total } = this.measure();
    return total > 0 ? (panelFirst ? panelSize : mainSize) / total : 0.5;
  };
  protected readonly measureSize = (): number => this.measure().total;

  /** Turns off the transitions of a wide pane, which would lag behind the pointer. */
  protected begin(): void {
    const { shell } = this.context.elements;
    if (shell.classList.contains("sidebar-region--desktop")) {
      shell.setAttribute("data-sidebar-resizing", "");
    }
  }

  protected resize(splitRatio: number): void {
    this.begin();
    const dimension = this.dimension();
    const availableWidth = this.context.availableWidth();
    const regionSize =
      dimension === "width" && availableWidth > 0
        ? availableWidth
        : this.context.elements.shell.getBoundingClientRect()[dimension];
    const { panelFirst, total } = this.measure();
    const requested = (total || regionSize) * (panelFirst ? splitRatio : 1 - splitRatio);
    const minimum = dimension === "height" ? SIDEBAR_MIN_HEIGHT_PX : SIDEBAR_MIN_WIDTH_PX;
    const maximum = Math.max(minimum, regionSize * LARGEST_PART);
    const pending = {
      columnId: this.column().id,
      size: Math.max(minimum, Math.min(requested, maximum)),
    };
    this.pending = pending;
    this.context.callbacks()?.resizePanel(pending.columnId, pending.size, { persist: false });
  }

  protected finish(): void {
    if (this.pending) {
      const { columnId, size } = this.pending;
      this.pending = undefined;
      this.context.callbacks()?.resizePanel(columnId, size);
    }
    const { shell } = this.context.elements;
    scheduleLayout(this.commit, () => {
      shell.getBoundingClientRect();
      return () => shell.removeAttribute("data-sidebar-resizing");
    });
  }
}
