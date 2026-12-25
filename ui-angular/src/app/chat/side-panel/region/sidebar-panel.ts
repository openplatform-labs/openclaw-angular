import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  InjectionToken,
  input,
  linkedSignal,
  type OnInit,
  type Signal,
  untracked,
} from "@angular/core";
import type { SidebarPanel as LayoutPanel } from "@ui/pages/chat/sidebar-layout-types.ts";
import { isSidebarSlotVisible } from "@ui/pages/chat/sidebar-layout.ts";
import type { LazyComponent } from "../../../shared/content-views/lazy-component";
import { PanelEmptyState } from "../../../shared/panel/empty-state";
import { PanelLoadingSkeleton, type PanelSkeletonVariant } from "../../../shared/panel/loading-skeleton";
import { iconFor } from "../../../shared/ui/icons";
import type { PanePanelDefinition, PaneView } from "../../contracts";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";
import { PaneViewOutlet } from "./pane-view-outlet";
import { REGISTER_PANEL_HOST, type RegisterPanelHost } from "./panel-host";
import { REGION_CONTEXT, REGION_RUNTIME, sidebarPanelType } from "./region-context";

/** The definition of the panel around a view. */
export const PANEL_DEFINITION = new InjectionToken<Signal<PanePanelDefinition>>(
  "SidebarPanelDefinition",
);

/** Board, files and context read much when they are created: only once they were on screen. */
const WAITS_FOR_READER: readonly string[] = ["dashboard", "workspace", "context"];

/** What a panel looks like while its code loads. */
@Component({
  selector: "app-panel-placeholder",
  imports: [PanelLoadingSkeleton],
  template: `<app-panel-loading-skeleton [variant]="variant()" [label]="loading().label" />`,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PanelPlaceholder {
  readonly loading = input.required<PanePanelDefinition["loading"]>();
  protected readonly variant = computed(
    // SAFETY: the definitions take their variants from the skeleton of ui/src, which has the same.
    () => this.loading().variant as PanelSkeletonVariant,
  );
}

/** See `lazyPaneView`. */
@Component({
  selector: "app-lazy-pane-view",
  imports: [ChatImportBoundary, PanelPlaceholder],
  template: `
    <app-chat-import-boundary [source]="source()" [inputs]="inputs()" [fallback]="placeholder" />
    <ng-template #placeholder>
      @if (definition?.(); as panel) {
        <app-panel-placeholder [loading]="panel.loading" />
      }
    </ng-template>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class LazyPaneView {
  readonly source = input.required<LazyComponent<unknown>>();
  readonly inputs = input<Record<string, unknown>>();
  protected readonly definition = inject(PANEL_DEFINITION, { optional: true });
}

/**
 * A view for PANE_PANEL_VIEWS whose code loads when the panel is first shown. Until then the region
 * draws the placeholder of the panel, and an error with a retry when the code cannot be loaded.
 *
 *     const panel = lazyComponent(() => import("./processes-panel").then((m) => m.ProcessesPanel));
 *     { slot: "processes", view: (data) => lazyPaneView(panel, { data }) }
 */
export function lazyPaneView(
  source: LazyComponent<unknown>,
  inputs?: Record<string, unknown>,
): PaneView {
  return { component: LazyPaneView, inputs: { source, inputs } };
}

/**
 * One panel of the side region. It stays in the document while another one is shown, hidden and
 * without focus, since it may hold a terminal, an app or unsaved text.
 */
@Component({
  selector: "div[appSidebarPanel]",
  imports: [PaneViewOutlet, PanelEmptyState],
  template: `
    @let type = definition();
    @if (!type.view) {
      <app-panel-empty-state
        [presentation]="context.presentation()"
        [icon]="icon()"
        [heading]="type.label"
        [description]="type.empty.description"
      />
    } @else if (activated()) {
      <ng-container [appPaneView]="type.view" />
    }
  `,
  host: {
    class: "side-panel__panel",
    role: "region",
    "[id]": "id()",
    "[attr.aria-label]": "definition().label",
    "[attr.data-panel-slot]": "panel().slot",
    "[attr.data-region]": "panel().id === context.layout().mainPanelId ? 'main' : 'side'",
    "[hidden]": "!visible()",
    "[inert]": "!visible()",
  },
  providers: [
    {
      provide: PANEL_DEFINITION,
      useFactory: () => inject(SidebarPanelView).definition,
    },
    {
      provide: REGISTER_PANEL_HOST,
      useFactory: (): RegisterPanelHost => {
        const panel = inject(SidebarPanelView);
        const runtime = inject(REGION_RUNTIME);
        return (element) => runtime.registerPanelHost(untracked(panel.panel).slot, element);
      },
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarPanelView implements OnInit {
  readonly panel = input.required<LayoutPanel>({ alias: "appSidebarPanel" });

  protected readonly context = inject(REGION_CONTEXT);
  private readonly runtime = inject(REGION_RUNTIME);
  private readonly element = inject<ElementRef<HTMLDivElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);

  readonly definition = computed(() =>
    sidebarPanelType(this.context.panelDefinitions(), this.panel().slot),
  );
  protected readonly id = computed(
    () => `${this.context.panelIdPrefix()}-${encodeURIComponent(this.panel().slot)}`,
  );
  protected readonly icon = computed(() => iconFor(this.definition().icon));
  protected readonly visible = computed(() =>
    isSidebarSlotVisible(this.context.layout(), this.panel().slot),
  );
  protected readonly activated = linkedSignal<boolean, boolean>({
    source: this.visible,
    computation: (visible, previous) =>
      previous?.value || visible || !WAITS_FOR_READER.includes(untracked(this.panel).slot),
  });

  constructor() {
    // Remembers the first showing also when nothing reads it.
    effect(() => void this.activated());
  }

  ngOnInit(): void {
    this.destroyRef.onDestroy(
      this.runtime.registerPanelElement(this.panel().id, this.element),
    );
  }
}
