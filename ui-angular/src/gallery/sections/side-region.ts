import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  Directive,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
  type TemplateRef,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import {
  notifyPanelHostedTabsChanged,
  type PanelHostedTab,
} from "@ui/components/panel-hosted-tabs.ts";
import { sidebarPanelDefinitions } from "@ui/pages/chat/chat-pane-embedded-panels.ts";
import type {
  SidebarPanelDefinition,
  SidebarRegionCallbacks,
} from "@ui/pages/chat/components/chat-sidebar-region-types.ts";
import type { SidebarLayout, SidebarSlotId } from "@ui/pages/chat/sidebar-layout-types.ts";
import {
  activatePanel,
  closeSidebarNewTab,
  closeSlot,
  finishSidebarCloseAll,
  fitSidebarLayout,
  isSidebarNewTabActive,
  openSidebarNewTab,
  openSlot,
  presentNarrowSidebarLayout,
  promoteSidebarPanel,
  reorderPanel,
  replaceSidebarNewTab,
  resizeSidebarPanel,
  setSidebarDock,
  setSidebarOpen,
  SIDEBAR_NARROW_BREAKPOINT_PX,
  sidebarActivePanel,
  toggleSidebarPanelExpanded,
} from "@ui/pages/chat/sidebar-layout.ts";
import type {
  PaneMobileDestination,
  PaneMobileHost,
  PanePanelDefinition,
  PaneView,
} from "../../app/chat/contracts";
import { SidebarPanelHostDirective, SidebarRegionView } from "../../app/chat/side-panel/region";
import { GalleryState } from "../gallery-state";

const PAGES: readonly PanelHostedTab[] = (
  [
    ["page:1", "Harbour master", "https://harbour.example/"],
    ["page:2", "A page with a very long name that does not fit in its tab", ""],
    ["page:3", "Tides", "https://tides.example/"],
  ] as const
).map(([id, label, url]) => ({
  id,
  label,
  url: url || undefined,
  // SAFETY: the panels of this package put icon data here. See RegionHostedTab.
  icon: iconData.globe as unknown as PanelHostedTab["icon"],
}));

/** A panel with tabs of its own, like the browser and the terminal. */
@Directive({ selector: "[galleryPages]" })
class HostedPages {
  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const pages = signal([...PAGES]);
    const active = signal("page:1");
    const changed = () => notifyPanelHostedTabsChanged(element, [pages(), active()]);
    Object.defineProperties(element, {
      hostedTabs: { get: pages },
      activeHostedTabId: { get: active },
      selectHostedTab: {
        value: (id: string) => {
          active.set(id);
          changed();
        },
      },
      closeHostedTab: {
        value: async (id: string) => {
          pages.update((all) => all.filter((page) => page.id !== id));
          active.set(pages()[0]?.id ?? "");
          changed();
        },
      },
      handleToggleRequest: { value: () => {} },
    });
  }
}

const BUILDER: Record<string, (layout: SidebarLayout) => SidebarLayout> = {
  closed: (layout) => layout,
  open: (layout) => openSlot(openSlot(openSlot(layout, "workspace"), "terminal"), "detail"),
  pages: (layout) => openSlot(openSlot(layout, "detail"), "browser"),
  left: (layout) => setSidebarDock(openSlot(layout, "detail"), "left"),
  bottom: (layout) => setSidebarDock(openSlot(layout, "terminal"), "bottom"),
  expanded: (layout) => {
    const open = openSlot(layout, "detail");
    return toggleSidebarPanelExpanded(open, sidebarActivePanel(open)?.id ?? "");
  },
  main: (layout) =>
    promoteSidebarPanel(openSlot(openSlot(layout, "conversation"), "detail"), "detail"),
  launcher: (layout) => openSidebarNewTab(openSlot(layout, "detail")),
  empty: (layout) => openSlot(layout, "dashboard"),
  loading: (layout) => openSlot(layout, "workspace"),
};

const AVAILABLE: readonly SidebarSlotId[] = [
  "conversation",
  "detail",
  "workspace",
  "terminal",
  "dashboard",
  "subagents",
  "processes",
  "browser",
  "companion",
];

/** A chat with its side panel. The layout is that of ui/src, held here instead of in a pane. */
@Component({
  selector: "gallery-region",
  imports: [HostedPages, SidebarPanelHostDirective, SidebarRegionView],
  template: `
    <app-sidebar-region-view
      [presentationId]="name()"
      [layout]="shown()"
      [panelDefinitions]="definitions()"
      [callbacks]="callbacks"
      [narrow]="narrow()"
      [availableWidth]="width()"
      [presentation]="phone() ? 'mobile' : narrow() ? undefined : 'desktop'"
      [mobileHost]="phone() ? host() : undefined"
      [conversationTab]="conversation"
      [header]="header"
      [primary]="chat"
      [externalPanelsToggle]="!narrow()"
    />
    <ng-template #header>
      <div class="head"><strong>Mend the harbour wall</strong></div>
    </ng-template>
    <ng-template #chat>
      <div class="chat">
        <p class="own">Which stones are loose?</p>
        <p>Four of them, all on the north side. The list is in the side panel.</p>
        @if (phone()) {
          <button type="button" (click)="open()">Panels</button>
        }
      </div>
    </ng-template>
    <ng-template #detail>
      <div class="panel">
        <p>Four stones are loose.</p>
        <p>North side, below the light.</p>
      </div>
    </ng-template>
    <ng-template #terminal>
      <pre class="panel">$ ls stones{{ "\\n" }}north  south</pre>
    </ng-template>
    <ng-template #browser>
      <div class="panel" galleryPages data-sidebar-panel-host>The page of the harbour master</div>
    </ng-template>
    <ng-template #page>
      <div class="panel">
        <p>What the page of the sheet shows.</p>
        <textarea rows="2" aria-label="Note"></textarea>
      </div>
    </ng-template>
  `,
  styles: `
    :host {
      display: grid;
      position: relative;
      height: 400px;
      overflow: hidden;
      border: 1px solid var(--border);
      background: var(--bg);
      container: chat-pane / inline-size;
    }

    :host(.phone) {
      width: min(100%, 390px);
      height: 640px;
    }

    .head {
      display: flex;
      align-items: center;
      min-height: 40px;
      padding-inline: var(--space-3);
    }

    .chat,
    .panel {
      margin: 0;
      padding: var(--space-3);
    }

    .chat {
      flex: 1;
      min-width: 0;
    }

    .own {
      width: fit-content;
      margin-inline-start: auto;
      padding: var(--space-2) var(--space-3);
      background: var(--bg-elevated);
    }
  `,
  host: { "[class.phone]": "phone()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class GalleryRegion {
  readonly name = input.required<string>();
  readonly start = input.required<string>();
  readonly narrow = input(false);
  readonly phone = input<"panels" | "details" | "page" | "expanded" | "closed">();

  protected readonly layout = linkedSignal(() =>
    BUILDER[this.start()]!({ columns: [] } satisfies SidebarLayout),
  );
  protected readonly width = signal(0);
  /** What fits, as the panes of the chat page decide it. */
  protected readonly shown = computed(() => {
    const layout = this.layout();
    if (this.phone() || this.narrow()) {
      return layout;
    }
    if (this.width() >= SIDEBAR_NARROW_BREAKPOINT_PX) {
      return fitSidebarLayout(layout, this.width()) ?? layout;
    }
    // A chat page this narrow has the sheet instead, where a new tab has the width too.
    const cover = { ...layout, expanded: true, expandedSide: true };
    return isSidebarNewTabActive(layout)
      ? cover
      : presentNarrowSidebarLayout(layout, { allPanels: true });
  });
  protected readonly conversation = {
    label: "Conversation",
    avatar: { id: "main", name: "Molty" },
  };

  private readonly detail = viewChild.required<TemplateRef<unknown>>("detail");
  private readonly terminal = viewChild.required<TemplateRef<unknown>>("terminal");
  private readonly browser = viewChild.required<TemplateRef<unknown>>("browser");
  private readonly page = viewChild.required<TemplateRef<unknown>>("page");

  protected readonly definitions = computed((): PanePanelDefinition[] => {
    const views: Partial<Record<SidebarSlotId, PaneView>> = {
      detail: this.detail(),
      terminal: this.terminal(),
      browser: this.browser(),
    };
    return sidebarPanelDefinitions().map((definition: SidebarPanelDefinition) => {
      const { content: _content, panelHost: _host, view: _view, ...rest } = definition;
      return {
        ...rest,
        available: AVAILABLE.includes(definition.slot),
        view: views[definition.slot],
        empty: { description: definition.empty.description },
      };
    });
  });

  private readonly update = (next: (layout: SidebarLayout) => SidebarLayout) =>
    this.layout.update(next);
  protected readonly callbacks: SidebarRegionCallbacks = {
    newTab: {
      open: (options) => this.update((layout) => openSidebarNewTab(layout, options)),
      close: () => this.update(closeSidebarNewTab),
      openPanel: (slot) =>
        this.update((layout) => replaceSidebarNewTab(layout, openSlot(layout, slot), slot)),
      finishCloseAll: () => {
        const next = finishSidebarCloseAll(this.layout());
        if (next) {
          this.layout.set(next);
        }
        return next !== null;
      },
    },
    activatePanel: (id) => this.update((layout) => activatePanel(layout, id)),
    promotePanel: (id) => this.update((layout) => promoteSidebarPanel(layout, id)),
    togglePanelExpanded: (id) => this.update((layout) => toggleSidebarPanelExpanded(layout, id)),
    setDock: (dock) => this.update((layout) => setSidebarDock(layout, dock)),
    closeSlot: (slot) => this.update((layout) => closeSlot(layout, slot)),
    openSlot: (slot) => this.update((layout) => openSlot(layout, slot)),
    reorderPanel: (id, target, place) =>
      this.update((layout) => reorderPanel(layout, id, target, place)),
    resizePanel: (column, size) =>
      this.update((layout) => resizeSidebarPanel(layout, column, size)),
    setOpen: (open) => this.update((layout) => setSidebarOpen(layout, open)),
  };

  // ------------------------------------------------------------------------------------ The sheet

  private readonly sheet = linkedSignal(() => {
    const state = this.phone();
    return {
      open: state !== "closed",
      mode: state === "expanded" ? ("expanded" as const) : ("dock" as const),
      height: undefined as number | undefined,
      reservedHeight: 0,
      destination: this.destination(state),
    };
  });
  protected readonly host = computed((): PaneMobileHost => {
    const change = (next: Partial<ReturnType<typeof this.sheet>>) =>
      this.sheet.update((sheet) => ({ ...sheet, ...next }));
    const { destination } = this.sheet();
    return {
      ...this.sheet(),
      scopeKey: this.name(),
      exiting: false,
      suspended: false,
      detailsMount: null,
      setDetailsMount: this.mountDetails,
      navigate: (next) => change({ destination: next, open: true }),
      reveal: () => change({ open: true }),
      close: () => change({ open: false }),
      back: () => change({ destination: destination.backTo ?? { area: "panels" } }),
      toggleExpanded: () => change({ mode: this.sheet().mode === "dock" ? "expanded" : "dock" }),
      resize: (height, mode, reservedHeight) => change({ height, mode, reservedHeight }),
      keyboardVisible: undefined,
      onComposerEditingChange: () => {},
    };
  });

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterRenderEffect((onCleanup) => {
      const observer = new ResizeObserver(() =>
        this.width.set(this.narrow() ? SIDEBAR_NARROW_BREAKPOINT_PX - 1 : element.clientWidth),
      );
      observer.observe(element);
      onCleanup(() => observer.disconnect());
    });
  }

  protected open(): void {
    this.sheet.update((sheet) => ({ ...sheet, open: true }));
  }

  private destination(state: string | undefined): PaneMobileDestination {
    if (state === "details") {
      return { area: "details" };
    }
    return state === "page"
      ? {
          area: "panels",
          page: { key: "note", title: "A page of the sheet", view: this.page() },
          backTo: { area: "panels" },
        }
      : { area: "panels" };
  }

  /** The details of the session are drawn by their own component. */
  private readonly mountDetails = (mount: HTMLElement | null) => {
    mount?.replaceChildren(
      Object.assign(document.createElement("p"), {
        className: "gallery-details",
        textContent: "The details of the session",
      }),
    );
  };
}

@Component({
  selector: "gallery-side-region",
  imports: [GalleryRegion, GalleryState],
  template: `
    @for (state of states; track state.name) {
      <gallery-state [label]="state.label">
        <gallery-region
          [attr.data-region-state]="state.name"
          [name]="state.name"
          [start]="state.start ?? state.name"
          [narrow]="state.narrow ?? false"
        />
      </gallery-state>
    }
    <div class="phones">
      @for (state of phones; track state.name) {
        <gallery-state [label]="state.label">
          <gallery-region
            [attr.data-region-state]="'phone-' + state.name"
            [name]="'phone-' + state.name"
            [start]="state.start"
            [phone]="state.name"
            [narrow]="true"
          />
        </gallery-state>
      }
    </div>
  `,
  styles: `
    .phones {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 390px), 1fr));
      gap: 0 var(--space-4);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class SideRegionSection {
  protected readonly states: readonly {
    name: string;
    label: string;
    start?: string;
    narrow?: boolean;
  }[] = [
    { name: "closed", label: "Closed" },
    { name: "open", label: "Three panels on the right" },
    { name: "pages", label: "A panel with tabs of its own" },
    { name: "left", label: "On the left" },
    { name: "bottom", label: "Below" },
    { name: "expanded", label: "Over the whole width" },
    { name: "main", label: "The panel is the main part, the conversation is beside it" },
    { name: "launcher", label: "New tab" },
    { name: "empty", label: "Nothing to show" },
    { name: "narrow", label: "Narrow dock: below the conversation", start: "open", narrow: true },
  ];
  protected readonly phones = [
    { name: "panels", label: "Phone: panels", start: "open" },
    { name: "details", label: "Phone: details", start: "open" },
    { name: "page", label: "Phone: a page", start: "open" },
    { name: "expanded", label: "Phone: the whole height", start: "pages" },
    { name: "closed", label: "Phone: closed", start: "open" },
  ] as const;
}
