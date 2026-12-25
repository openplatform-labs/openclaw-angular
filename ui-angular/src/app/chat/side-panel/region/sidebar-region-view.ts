import { NgComponentOutlet } from "@angular/common";
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  forwardRef,
  inject,
  Injector,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { isNativeMacWebChromeHost } from "@ui/app/native-web-chrome.ts";
import { retryStaleChunkReloadWhenReachable } from "@ui/app/stale-chunk-reload.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { registryFor } from "@ui/components/overlay-registry.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import type { PresentationBinding } from "@ui/lib/presentation.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { MobileSheetScrollFades } from "@ui/pages/chat/chat-mobile-scroll-fades.ts";
import type {
  RegionMethods,
  SidebarRegionCallbacks,
} from "@ui/pages/chat/components/chat-sidebar-region-types.ts";
import type { LinkFaviconFetcher } from "@ui/pages/chat/link-favicon-cache.ts";
import type { SidebarLayout } from "@ui/pages/chat/sidebar-layout-types.ts";
import {
  isSidebarSlotVisible,
  SIDEBAR_NARROW_BREAKPOINT_PX,
  sidebarDock,
  sidebarMainPanel,
} from "@ui/pages/chat/sidebar-layout.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { IconButton } from "../../../shared/ui/icon-button";
import { LazyViewError } from "../../../shared/ui/lazy-view-error";
import type {
  PaneMobileHost,
  PanePanelDefinition,
  PaneRegionView,
  PaneView,
} from "../../contracts";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";
import { afterRender } from "../viewers/after-render";
import { PaneViewOutlet } from "./pane-view-outlet";
import {
  type ConversationTab,
  REGION_CONTEXT,
  type RegionContext,
  type RegionElements,
} from "./region-context";
import { PanelPlaceholder } from "./sidebar-panel";

registerEnglishCatalog(registerChatSessionEnglish);

const runtime = lazyComponent(() =>
  import("./chat-sidebar-region").then((module) => module.ChatSidebarRegion),
);
const mobileHostParts = () => import("./mobile-host");
const backdrop = lazyComponent(() => mobileHostParts().then((m) => m.MobileHostBackdrop));
const chrome = lazyComponent(() => mobileHostParts().then((m) => m.MobileHostChrome));
const page = lazyComponent(() => mobileHostParts().then((m) => m.MobileHostPage));

const TEXT_FIELDS = [
  "textarea:not([readonly]):not([disabled])",
  `input:not([readonly]):not([disabled])${[
    "button",
    "submit",
    "reset",
    "color",
    "checkbox",
    "radio",
    "range",
    "file",
  ]
    .map((type) => `:not([type=${type}])`)
    .join("")}`,
].join(", ");

const isTextField = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.matches(TEXT_FIELDS) || target.isContentEditable);

type ElementCallback = (element: HTMLElement) => void | (() => void);

const NO_REGION: RegionMethods = {
  readMobileChromeHeight: () => 0,
  readPanelHost: () => null,
  awaitPanelCommit: async () => {},
  activateTerminalHost: () => false,
  focusActiveSideTab: () => {},
  deliverPanelEvent: () => false,
};

/**
 * A conversation with its panels: beside it on the left, on the right or below, over it in a
 * narrow pane, and in a sheet on a phone. The owner holds the layout and answers `callbacks`.
 * PaneSidebarRegion is this component for a chat pane.
 *
 *     <app-sidebar-region-view
 *       presentationId="pane-1"
 *       [layout]="layout()"
 *       [panelDefinitions]="definitions()"
 *       [callbacks]="callbacks"
 *       [narrow]="false"
 *       [availableWidth]="width()"
 *       [header]="header"
 *       [primary]="conversation"
 *     />
 *
 * Source: chat-pane-sidebar-view.tsx, with the inputs of SidebarRegionParams.
 */
@Component({
  selector: "app-sidebar-region-view",
  imports: [
    ChatImportBoundary,
    IconButton,
    LazyViewError,
    NgComponentOutlet,
    PanelPlaceholder,
    PaneViewOutlet,
    TranslatePipe,
  ],
  templateUrl: "./sidebar-region-view.html",
  styleUrls: [
    "./styles/region-grid.css",
    "./styles/region-desktop.css",
    "./styles/region-panel-motion.css",
    "./styles/region-native.css",
    "./styles/rail-header.css",
    "./styles/mobile-sheet.css",
    "./styles/mobile-chrome.css",
    "./styles/mobile-scroll.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  providers: [{ provide: REGION_CONTEXT, useExisting: forwardRef(() => SidebarRegionView) }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarRegionView implements RegionContext {
  readonly presentationId = input.required<string>();
  /** Prefix of the ids of the panels. By default made of `presentationId`. */
  readonly idPrefix = input<string>(undefined, { alias: "panelIdPrefix" });
  readonly layout = input.required<SidebarLayout>();
  readonly panelDefinitions = input<readonly PanePanelDefinition[]>([]);
  readonly callbacks = input<SidebarRegionCallbacks | null>(null);
  readonly narrow = input(false, { transform: flag });
  readonly availableWidth = input(0);
  readonly presentation = input<"desktop" | "mobile">();
  readonly mobileHost = input<PaneMobileHost>();
  readonly mobileScrollFades = input<MobileSheetScrollFades>();
  readonly visualPresentation = input<PresentationBinding>();
  /** Draws the button that opens and closes the panels. */
  readonly externalPanelsToggle = input(false, { transform: flag });
  readonly conversationTab = input<ConversationTab>();
  readonly fetchFavicon = input<LinkFaviconFetcher>();
  readonly sideFocusLocked = input(false, { transform: flag });
  readonly sideFocusOrigin = input<() => HTMLElement | null | undefined>();
  readonly canGoBackInFiles = input<() => boolean>(() => true);

  readonly header = input<PaneView>();
  readonly background = input<PaneView>();
  readonly primary = input<PaneView>();

  readonly onPanelReady = input<() => void>();
  readonly onRegionElementRef = input<ElementCallback>();
  readonly onHeaderElementRef = input<ElementCallback>();
  /** Gets another object once the panels can answer. */
  readonly onRegionViewRef = input<(view: PaneRegionView) => void | (() => void)>();

  readonly panelIdPrefix = computed(
    () => this.idPrefix() ?? `chat-panel-${encodeURIComponent(this.presentationId())}`,
  );

  protected readonly macTitlebar = isNativeMacWebChromeHost();
  protected readonly icons = iconData;
  protected readonly parts = { backdrop, chrome, page };
  protected readonly runtime = runtime;
  protected readonly retryRuntime = () => {
    if (runtime.failure()?.stale) {
      void retryStaleChunkReloadWhenReachable();
    } else {
      runtime.load();
    }
  };

  private readonly regionBox = viewChild.required<ElementRef<HTMLElement>>("region");
  private readonly headerBox = viewChild.required<ElementRef<HTMLElement>>("headerBox");
  private readonly primaryBox = viewChild.required<ElementRef<HTMLElement>>("primaryBox");
  private readonly sheetBox = viewChild.required<ElementRef<HTMLElement>>("sheet");
  private readonly detailsBox = viewChild.required<ElementRef<HTMLElement>>("details");
  private readonly attached = signal<{ methods: RegionMethods; outlet: HTMLElement } | undefined>(
    undefined,
  );
  private readonly injector = inject(Injector);
  readonly elements: RegionElements = this.createElements();

  // -------------------------------------------------------------------------------------- Layout

  protected readonly dock = computed(() => sidebarDock(this.layout()));
  protected readonly column = computed(() => this.layout().columns[0]);
  protected readonly collapsed = computed(
    () =>
      this.narrow() ||
      (this.availableWidth() > 0 && this.availableWidth() < SIDEBAR_NARROW_BREAKPOINT_PX),
  );
  protected readonly sideVisible = computed(() => {
    const { open, expanded, expandedSide } = this.layout();
    return open === true && (!expanded || expandedSide === true);
  });
  protected readonly chatVisible = computed(() =>
    isSidebarSlotVisible(this.layout(), "conversation"),
  );
  protected readonly chatMain = computed(
    () => (sidebarMainPanel(this.layout())?.slot ?? "conversation") === "conversation",
  );
  protected readonly headerInert = computed(() => {
    const { expanded, expandedSide } = this.layout();
    return this.presentation() === "desktop" && expanded === true && expandedSide === true;
  });
  protected readonly panelsIcon = computed(() => {
    if (this.dock() === "bottom") {
      return this.sideVisible() ? iconData.panelBottomOpen : iconData.panelBottomClose;
    }
    if (this.macTitlebar) {
      return iconData.macosTitlebarSidebar;
    }
    return this.sideVisible() ? iconData.sessionPanelsActive : iconData.sessionPanels;
  });
  /** The panels on screen while the code that draws them is not there. */
  protected readonly placeholders = computed(() => {
    const layout = this.layout();
    return (this.column()?.panels ?? []).flatMap((panel) => {
      const definition = this.panelDefinitions().find((entry) => entry.slot === panel.slot);
      return definition && panel.slot !== "conversation" && isSidebarSlotVisible(layout, panel.slot)
        ? [{ definition, id: panel.id, main: panel.id === layout.mainPanelId }]
        : [];
    });
  });

  // --------------------------------------------------------------------------------- Phone sheet

  /** The code of the sheet loads with the first pane that uses it. */
  protected readonly mobileActivated = linkedSignal<PaneMobileHost | undefined, boolean>({
    source: this.mobileHost,
    computation: (host, previous) => previous?.value === true || Boolean(host),
  });
  protected readonly mobileVisible = computed(() => {
    const host = this.mobileHost();
    return Boolean(host?.open && !host.suspended);
  });
  protected readonly sheetHidden = computed(
    () => Boolean(this.mobileHost()) && !this.mobileVisible(),
  );
  protected readonly detailsHidden = computed(() => {
    const destination = this.mobileHost()?.destination;
    return (
      destination?.area !== "details" || Boolean(destination.page && !destination.page.details)
    );
  });
  protected readonly panelsHidden = computed(() => {
    const destination = this.mobileHost()?.destination;
    return Boolean(destination && (destination.area !== "panels" || destination.page));
  });
  protected readonly grabberSpace = computed(() => {
    const page = this.mobileHost()?.destination.page;
    return page?.expandable !== false || page.resizable === true;
  });
  /** A step into a page moves the content one way, a step back the other. */
  private readonly navigation = linkedSignal<
    number | undefined,
    { depth: number; push?: 1 | -1 } | undefined
  >({
    source: () => {
      const destination = this.mobileHost()?.destination;
      if (!destination || !this.mobileVisible()) {
        return undefined;
      }
      let depth = destination.page ? 1 : 0;
      for (let entry = destination.backTo; entry; entry = entry.backTo) {
        depth += 1;
      }
      return depth;
    },
    computation: (depth, previous) =>
      depth === undefined
        ? undefined
        : previous?.value && previous.value.depth !== depth
          ? { depth, push: depth > previous.value.depth ? 1 : -1 }
          : { depth },
  });
  protected readonly mobilePush = computed(() => this.navigation()?.push ?? null);
  protected readonly mobileSizes = computed(() => {
    const host = this.mobileHost();
    const height = host?.height === undefined ? null : `${host.height}px`;
    const sheet = host?.destination.page?.presentation === "sheet";
    const panels = host?.destination.area === "panels";
    return {
      dock: host?.mode === "dock" ? height : null,
      sheet: sheet ? height : null,
      expanded: host?.mode === "expanded" ? height : null,
      minimum: panels
        ? `calc(152px + var(--rail-header-height, 40px) + ${host.destination.backTo ? 36 : 0}px)`
        : "152px",
      reserved:
        !host || !this.mobileVisible() || sheet
          ? "0px"
          : host.mode === "expanded"
            ? `${host.reservedHeight}px`
            : "var(--mobile-dock-size)",
    };
  });

  constructor() {
    effect(() => {
      if (this.layout().columns.length > 0 && !runtime.component() && !runtime.failure()) {
        untracked(runtime.load);
      }
    });
    this.report(this.onRegionElementRef, () => this.elements.shell);
    this.report(this.onHeaderElementRef, () => this.elements.header);
    this.report(this.onRegionViewRef, () => this.createView());
    // The details are drawn into the sheet by another component.
    const attach = computed(() => this.mobileHost()?.setDetailsMount);
    afterRenderEffect((onCleanup) => {
      const setMount = attach();
      if (setMount) {
        const element = this.detailsBox().nativeElement;
        untracked(() => setMount(element));
        onCleanup(() => untracked(() => setMount(null)));
      }
    });
  }

  attachRuntime(methods: RegionMethods, outlet: HTMLElement): () => void {
    const entry = { methods, outlet };
    this.attached.set(entry);
    return () => this.attached.update((current) => (current === entry ? undefined : current));
  }

  readMobileChromeHeight(): number {
    return untracked(this.attached)?.methods.readMobileChromeHeight() ?? 0;
  }

  protected closeWithEscape(event: Event): void {
    const host = this.mobileHost();
    if (
      host &&
      event instanceof KeyboardEvent &&
      !event.isComposing &&
      event.keyCode !== 229 &&
      !event.defaultPrevented &&
      event.composedPath().includes(this.elements.sheet) &&
      registryFor(document).stack.length === 0
    ) {
      event.preventDefault();
      host.close();
    }
  }

  /** The keyboard of the phone needs the space that the small sheet leaves free. */
  protected expandForTyping(event: FocusEvent): void {
    const host = this.mobileHost();
    const { sheet } = this.elements;
    if (
      host?.mode === "dock" &&
      event.composedPath().includes(sheet) &&
      isTextField(event.target)
    ) {
      host.toggleExpanded(sheet.getBoundingClientRect().height);
    }
  }

  private createElements(): RegionElements {
    const read = (box: () => ElementRef<HTMLElement>) => untracked(box).nativeElement;
    const { regionBox, headerBox, primaryBox, sheetBox, attached } = this;
    return {
      get shell() {
        return read(regionBox);
      },
      get header() {
        return read(headerBox);
      },
      get primary() {
        return read(primaryBox);
      },
      get sheet() {
        return read(sheetBox);
      },
      get outlet() {
        return untracked(attached)?.outlet;
      },
    };
  }

  private createView(): PaneRegionView {
    const { injector } = this;
    const methods = this.attached()?.methods ?? NO_REGION;
    return {
      readMobileChromeHeight: () => methods.readMobileChromeHeight(),
      readPanelHost: (slot) => methods.readPanelHost(slot),
      awaitPanelCommit: (slot) => methods.awaitPanelCommit(slot),
      activateTerminalHost: () => methods.activateTerminalHost(),
      focusActiveSideTab: (options) => methods.focusActiveSideTab(options),
      deliverPanelEvent: (slot, event) => methods.deliverPanelEvent(slot, event),
      element: this.elements.shell,
      get updateComplete() {
        return afterRender(injector);
      },
    };
  }

  /** Hands a value out once it is on the page, and takes it back with what the owner returned. */
  private report<T>(
    callback: () => ((value: T) => void | (() => void)) | undefined,
    value: () => T,
  ): void {
    afterRenderEffect((onCleanup) => {
      const report = callback();
      const current = value();
      const release = report && untracked(() => report(current));
      if (release) {
        onCleanup(() => untracked(release));
      }
    });
  }
}
