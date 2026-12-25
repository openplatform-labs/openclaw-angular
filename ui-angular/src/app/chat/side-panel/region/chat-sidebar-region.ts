import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  forwardRef,
  inject,
  Injector,
  linkedSignal,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { PANEL_HOSTED_TABS_CHANGE_EVENT } from "@ui/components/panel-hosted-tabs.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { createSidebarRegionGeometry } from "@ui/pages/chat/components/chat-sidebar-region-geometry.ts";
import type { SidebarPanelHost } from "@ui/pages/chat/components/chat-sidebar-panel-host.ts";
import type {
  RegionElement,
  RegionProps,
} from "@ui/pages/chat/components/chat-sidebar-region-types.ts";
import type { SidebarSlotId } from "@ui/pages/chat/sidebar-layout-types.ts";
import {
  isSidebarNewTabActive,
  sidebarActivePanel,
  sidebarMainPanel,
  sidebarSidePanels,
} from "@ui/pages/chat/sidebar-layout.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { PanelTabFocus } from "../../../shared/panel/tab-strip";
import type { PanePanelDefinition } from "../../contracts";
import { afterRender } from "../viewers/after-render";
import { HOSTED_TAB_REQUESTS } from "./hosted-tab-requests";
import { MobilePanelLauncher } from "./mobile-panel-launcher";
import { PanelTypeOption, SidebarPanelLauncher } from "./panel-type-option";
import {
  createRegionClose,
  hasNativeFileBack,
  NATIVE_CLOSE_EVENT,
  NATIVE_FILE_BACK_EVENT,
} from "./region-close";
import {
  REGION_CONTEXT,
  REGION_RUNTIME,
  type RegionContext,
  type RegionRuntime,
} from "./region-context";
import { createRegionFocusLock } from "./region-focus-lock";
import { SidebarPanelView } from "./sidebar-panel";
import { SidebarRegionDivider } from "./sidebar-region-divider";
import { SidebarRegionHeader } from "./sidebar-region-header";

/**
 * Header, panels and divider of the side region. SidebarRegionView loads it when the layout has a
 * side panel, and its element is the place that the panels are drawn in. Source:
 * chat-sidebar-region.runtime.tsx.
 */
@Component({
  selector: "openclaw-chat-sidebar-region",
  imports: [
    IconDirective,
    MobilePanelLauncher,
    PanelTypeOption,
    SidebarPanelLauncher,
    SidebarPanelView,
    SidebarRegionDivider,
    SidebarRegionHeader,
    TranslatePipe,
  ],
  template: `
    @if (column(); as column) {
      @if (divided()) {
        <app-sidebar-region-divider [column]="column" />
      }
      <div #panel class="side-panel">
        @if (headed()) {
          <header #header appSidebarRegionHeader></header>
        }
        @if (localBack(); as host) {
          <div #back class="chat-mobile-host__local-back">
            <button type="button" (click)="host.back()">
              <svg [appIcon]="icons.chevronLeft"></svg>{{ "common.back" | t }}
            </button>
            <span>{{ host.destination.page?.title }}</span>
          </div>
        }
        @if (mounted()) {
          @let covered = pageOpen();
          <div class="side-panel__body" [hidden]="covered" [inert]="covered">
            @for (panel of panels(); track panel.id) {
              <div [appSidebarPanel]="panel"></div>
            }
            @if (emptyBody(); as body) {
              <div class="side-panel__empty-body" data-region="side" [attr.id]="newTabId()">
                @switch (body) {
                  @case ("launcher") {
                    <app-sidebar-panel-launcher (openPanel)="openPanel($event)" />
                  }
                  @case ("mobile") {
                    <app-mobile-panel-launcher (openPanel)="openPanel($event)" />
                  }
                  @case ("selector") {
                    <div class="side-panel-empty side-panel-empty--selector">
                      <div class="side-panel-empty__types">
                        @for (type of availableTypes(); track type.slot) {
                          <button
                            type="button"
                            class="side-panel-empty__type"
                            (click)="openSlot(type)"
                          >
                            <app-panel-type-option [type]="type" />
                          </button>
                        }
                      </div>
                    </div>
                  }
                }
              </div>
            }
          </div>
        }
      </div>
    }
  `,
  styleUrl: "./styles/side-panel.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "sidebar-region__right-runtime" },
  providers: [{ provide: REGION_RUNTIME, useExisting: forwardRef(() => ChatSidebarRegion) }],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSidebarRegion implements RegionRuntime {
  readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly tabFocus = new PanelTabFocus();
  protected readonly icons = { chevronLeft: iconData.chevronLeft };

  private readonly context = inject(REGION_CONTEXT);
  private readonly injector = inject(Injector);
  private readonly panelBox = viewChild<ElementRef<HTMLDivElement>>("panel");
  private readonly header = viewChild<string, ElementRef<HTMLElement>>("header", {
    read: ElementRef,
  });
  private readonly back = viewChild<ElementRef<HTMLElement>>("back");

  private readonly hosts = new Map<SidebarSlotId, SidebarPanelHost>();
  private readonly elements = new Map<string, HTMLDivElement>();
  readonly panelElements: ReadonlyMap<string, HTMLDivElement> = this.elements;
  private readonly revision = signal(0);
  readonly hostedRevision = this.revision.asReadonly();
  private readonly geometry = this.createGeometry();
  private destroyed = false;

  protected readonly column = computed(() => this.context.layout().columns[0]);
  private readonly sideCount = computed(() => sidebarSidePanels(this.context.layout()).length);
  private readonly newTabActive = computed(() => isSidebarNewTabActive(this.context.layout()));
  protected readonly divided = computed(() => {
    const { open, expanded } = this.context.layout();
    return (
      !this.context.mobileHost() &&
      open === true &&
      (this.context.presentation() === "desktop" || (!this.context.narrow() && !expanded))
    );
  });
  protected readonly headed = computed(
    () =>
      this.context.presentation() === "desktop" ||
      Boolean(this.context.mobileHost()) ||
      this.sideCount() > 0,
  );
  protected readonly localBack = computed(() => {
    const host = this.context.mobileHost();
    return host?.destination.area === "panels" &&
      host.destination.backTo &&
      host.destination.slot !== "dashboard" &&
      !hasNativeFileBack(this.context, this)
      ? host
      : null;
  });
  /** A page of the sheet lies over the panels. MobileHostPage draws it. */
  protected readonly pageOpen = computed(() =>
    Boolean(this.context.mobileHost()?.destination.page),
  );
  /** Panels exist from the first time that a side panel was on screen. */
  protected readonly mounted = linkedSignal<ReturnType<RegionContext["layout"]>, boolean>({
    source: this.context.layout,
    computation: (layout, previous) =>
      Boolean(layout.columns[0]) &&
      (previous?.value ||
        (layout.open === true && (!layout.expanded || layout.expandedSide === true)) ||
        (sidebarMainPanel(layout)?.slot ?? "conversation") !== "conversation"),
  });
  /** In the order of the definitions: moving a panel in the document would restart its frames. */
  protected readonly panels = computed(() => {
    const panels = this.column()?.panels ?? [];
    return this.context
      .panelDefinitions()
      .flatMap(({ slot }) =>
        panels.filter((panel) => panel.slot === slot && slot !== "conversation"),
      );
  });
  protected readonly availableTypes = computed(() =>
    this.context.panelDefinitions().filter((type) => type.available),
  );
  protected readonly emptyBody = computed(() => {
    if (this.sideCount() > 0 && !this.newTabActive()) {
      return null;
    }
    if (this.context.mobileHost()) {
      return "mobile";
    }
    return this.newTabActive() || this.context.presentation() === "desktop"
      ? "launcher"
      : "selector";
  });
  protected readonly newTabId = computed(() =>
    this.context.mobileHost() && this.newTabActive()
      ? `${this.context.panelIdPrefix()}-new-tab`
      : null,
  );

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(this.context.attachRuntime(this, this.element));
    createRegionFocusLock(this.context, this.tabFocus);
    this.listenForClose(destroyRef);
    this.followTransitions(destroyRef);

    effect((onCleanup) => {
      this.context.visualPresentation();
      this.geometry.bindPresentation();
      onCleanup(() => this.geometry.dispose());
    });
    afterRenderEffect(() => {
      this.context.layout();
      this.context.panelDefinitions();
      this.context.visualPresentation()?.isPresented();
      this.revision();
      this.geometry.schedule();
    });
    afterNextRender(() => this.notifyReady());
    destroyRef.onDestroy(() => (this.destroyed = true));
  }

  updateComplete(): Promise<void> {
    return afterRender(this.injector);
  }

  // --------------------------------------------------------------------------------------- Panels

  readonly sideHeader = (): HTMLElement | undefined => untracked(this.header)?.nativeElement;

  refreshHostedTabs(): void {
    this.revision.update((value) => value + 1);
  }

  registerPanelHost(slot: SidebarSlotId, element: SidebarPanelHost): () => void {
    this.hosts.set(slot, element);
    this.refreshHostedTabs();
    this.notifyReady();
    return () => {
      if (this.hosts.get(slot) === element) {
        this.hosts.delete(slot);
        if (!this.destroyed) {
          this.refreshHostedTabs();
        }
      }
    };
  }

  registerPanelElement(panelId: string, element: HTMLDivElement): () => void {
    this.elements.set(panelId, element);
    return () => {
      if (this.elements.get(panelId) === element) {
        this.elements.delete(panelId);
      }
    };
  }

  /** The owner delivers what waits for a panel once the panel can answer. */
  private notifyReady(): void {
    void this.updateComplete().then(() => {
      if (!this.destroyed && this.element.isConnected) {
        untracked(this.context.onPanelReady)?.();
      }
    });
  }

  openPanel(slot: SidebarSlotId): void {
    untracked(() => {
      const wasOpen = this.column()?.panels.some((panel) => panel.slot === slot);
      const callbacks = this.context.callbacks();
      if (callbacks?.newTab) {
        callbacks.newTab.openPanel(slot);
      } else {
        callbacks?.openSlot(slot);
      }
      this.catchFocus(slot);
      const request = HOSTED_TAB_REQUESTS.find(([panel]) => panel === slot);
      if (!wasOpen || !request) {
        return;
      }
      const event = new CustomEvent(request[1], { detail: { ...request[2] } });
      if (slot !== "browser") {
        this.deliverPanelEvent(slot, event);
        return;
      }
      // The browser creates a tab only while it is on screen.
      const host = this.readPanelHost(slot);
      void this.awaitPanelCommit(slot).then(() => {
        if (
          host &&
          this.element.isConnected &&
          this.readPanelHost(slot) === host &&
          sidebarActivePanel(untracked(this.context.layout))?.slot === slot
        ) {
          this.deliverPanelEvent(slot, event);
        }
      });
    });
  }

  protected openSlot(type: PanePanelDefinition): void {
    type.prepare?.();
    this.context.callbacks()?.openSlot(type.slot);
    this.catchFocus(type.slot);
  }

  openMobileLauncher(): void {
    this.context
      .callbacks()
      ?.newTab?.open({ returnPanelId: this.context.layout().columns[0]?.activePanelId });
    this.catchFocus();
  }

  /**
   * A button that opens a tab often goes away with it. Then the tab takes the focus, but not for a
   * side chat, which opens beside the panels and focuses its message box itself.
   */
  private catchFocus(slot?: SidebarSlotId): void {
    void this.updateComplete().then(() => {
      if (
        !this.destroyed &&
        document.activeElement === document.body &&
        (!slot || sidebarActivePanel(untracked(this.context.layout))?.slot === slot)
      ) {
        this.focusActiveSideTab({ preventScroll: true });
      }
    });
  }

  // ------------------------------------------------------------------------------- For the owner

  readPanelHost(slot: SidebarSlotId): SidebarPanelHost | null {
    return (
      this.hosts.get(slot) ??
      this.context.panelDefinitions().find((definition) => definition.slot === slot)?.panelHost ??
      null
    );
  }

  readMobileChromeHeight(): number {
    return untracked(() => {
      const header =
        this.context.mobileHost()?.destination.area === "panels" ? this.sideHeader() : undefined;
      const back = this.back()?.nativeElement;
      return [header, back].reduce(
        (height, element) => height + (element?.getBoundingClientRect().height ?? 0),
        0,
      );
    });
  }

  async awaitPanelCommit(slot: SidebarSlotId): Promise<void> {
    await this.updateComplete();
    await untracked(() => this.readPanelHost(slot))?.updateComplete;
  }

  activateTerminalHost(): boolean {
    const terminal = untracked(() => this.readPanelHost("terminal"));
    if (!terminal?.isConnected || !terminal.activateTerminalHost) {
      return false;
    }
    terminal.activateTerminalHost();
    return true;
  }

  focusActiveSideTab(options?: FocusOptions): void {
    this.tabFocus.focusActive(options);
  }

  deliverPanelEvent(slot: SidebarSlotId, event: Event): boolean {
    const panel = untracked(() => this.readPanelHost(slot));
    if (!panel?.handleToggleRequest) {
      return false;
    }
    panel.handleToggleRequest(event);
    return true;
  }

  // -------------------------------------------------------------------------------------- Events

  private listenForClose(destroyRef: DestroyRef): void {
    const { trackFocus, close, forget } = createRegionClose(this.context, this);
    const stops = [
      listen(document, "pointerdown", trackFocus, { capture: true }),
      listen(document, "focusin", trackFocus, { capture: true }),
      listen(window, NATIVE_CLOSE_EVENT, close, { capture: true }),
      listen(window, NATIVE_FILE_BACK_EVENT, close, { capture: true }),
    ];
    destroyRef.onDestroy(() => {
      stops.forEach((stop) => stop());
      forget();
    });
  }

  /** Terminals and charts in the panels take a new size when a transition of the region ends. */
  private followTransitions(destroyRef: DestroyRef): void {
    const { shell } = this.context.elements;
    const ended = (event: TransitionEvent) => {
      const { target } = event;
      if (
        untracked(this.context.presentation) === "desktop" &&
        target instanceof HTMLElement &&
        (target === shell || target.matches("[data-region], [data-region-header]")) &&
        target.closest(".sidebar-region") === shell
      ) {
        this.geometry.schedule();
      }
    };
    const stops = [
      listen(shell, PANEL_HOSTED_TABS_CHANGE_EVENT, () => this.refreshHostedTabs()),
      listen(shell, "transitionend", ended),
      listen(shell, "transitioncancel", ended),
    ];
    destroyRef.onDestroy(() => stops.forEach((stop) => stop()));
  }

  private createGeometry() {
    const { context, element, elements } = this;
    const props: Pick<RegionProps, "visualPresentation" | "elements" | "layout"> = {
      get visualPresentation() {
        return untracked(context.visualPresentation);
      },
      get elements() {
        return { ...boxes(context), outlet: element };
      },
      get layout() {
        return untracked(context.layout);
      },
    };
    return createSidebarRegionGeometry(
      // SAFETY: of the host it only reads `isConnected`, and uses it as a key.
      element as unknown as RegionElement,
      // SAFETY: of the properties it reads the three from above.
      props as RegionProps,
      elements,
      () => untracked(this.panelBox)?.nativeElement,
    );
  }
}

const boxes = ({ elements }: RegionContext) => ({
  shell: elements.shell,
  header: elements.header,
  primary: elements.primary,
});
