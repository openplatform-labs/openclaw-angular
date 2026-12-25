import "@ui/app/app-shell-locale-recovery.ts";
import {
  afterNextRender,
  afterRenderEffect,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injectable,
  linkedSignal,
  signal,
  untracked,
} from "@angular/core";
import { isSettingsTakeover } from "@ui/app-navigation.ts";
import { navigationUsesSessionRoster, type RouteId } from "@ui/app-route-paths.ts";
import { equalShellRouteState } from "@ui/app/app-host-route-state.ts";
import { ShellChromeOwner, type ShellChromeHost } from "@ui/app/app-shell-chrome.ts";
import type { ShellOwnedElements } from "@ui/app/app-shell-components.ts";
import {
  ShellGatewayOwner,
  type OutboxStoreRuntime,
  type ShellGatewayHost,
  type StoredOutboxScopeHost,
} from "@ui/app/app-shell-gateway.ts";
import { ShellNavigationOwner, type ShellNavigationHost } from "@ui/app/app-shell-navigation.ts";
import { createShellViewCallbacks } from "@ui/app/app-shell-view-callbacks.ts";
import { readShellView, type ShellView, type ShellViewHost } from "@ui/app/app-shell-view-state.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { syncControlUiSystemChrome } from "@ui/app/control-ui-presentation.ts";
import type { ControlUiReadinessOutlet } from "@ui/app/control-ui-readiness.ts";
import { createGatewayControlUiReloadOptions } from "@ui/app/gateway-control-ui-reload.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { usesBrowserDrawer } from "@ui/app/mobile-nav-layout.ts";
import { postNativeNavState, type NativeNavState } from "@ui/app/native-nav-state.ts";
import { isNativeEmbedHost } from "@ui/app/native-web-chrome.ts";
import { resolveOnboardingMode } from "@ui/app/onboarding-mode.ts";
import { RouteElements, type RouteElementEvent } from "@ui/app/route-elements.ts";
import { changedServerUiPrefs } from "@ui/app/server-prefs-intent.ts";
import { isApplyingServerUiPrefs, pushServerUiPrefs } from "@ui/app/server-prefs.ts";
import { setSettingsChangeListener } from "@ui/app/settings.ts";
import { ShellLayoutOwner } from "@ui/app/shell-layout-owner.ts";
import { retryStaleChunkReloadWhenReachable } from "@ui/app/stale-chunk-reload.ts";
import type { CommandPaletteTargetDetail } from "@ui/components/command-palette-contract.ts";
import { registerModalSurface } from "@ui/components/overlay-registry.ts";
import { createIdleImport } from "@ui/lib/idle-import.ts";
import { subscribeI18n } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { setShellSidebarWidth } from "@ui/lib/right-dock-width.ts";
import { registerToastContainer } from "@ui/lib/toast.ts";
import { observeResize } from "../../core/adapters/observers";
import { APPLICATION_CONTEXT_OWNER } from "../../core/runtime/application-context.token";
import { APPLICATION_RUNTIME } from "../../core/runtime/application-runtime.token";
import { ShellRegistration } from "../root/shell-registration.service";
import type { SidebarInputs } from "../sidebar/session-data/sidebar-properties";
import { shellDocumentTitle } from "./document-title";
import { FramePresentation } from "./frame-presentation";
import { createFrameRuntime } from "./frame-runtime";
import { createMountedShell } from "./mounted-shell";
import {
  requireElementTag,
  type ShellElementName,
  type ShellElements,
  type ShellSidebarElement,
  type TerminalPanelElement,
} from "./shell-elements";
import { createShellRouteSource } from "./shell-route-source";

/** ui/src looks for these on the shell itself, and for the others in `elements`. */
const OWN_ELEMENTS: ReadonlySet<ShellElementName> = new Set([
  "shellElement",
  "navDrawerElement",
  "navBackdropElement",
  "contentElement",
  "toastElement",
  "terminalPanel",
  "routeOutlet",
]);

type Source = { subscribe(listener: () => void): () => unknown };

/**
 * The shell around the pages: navigation, its drawer and automatic collapse, panels, shortcuts,
 * and what the gateway sends to it. The rules are those of the owner classes in ui/src/app, which
 * run here unchanged.
 *
 * Provide it in the component of the shell, whose element must be `<openclaw-app-shell>`. The
 * component draws `view()`, and registers the elements that the rules measure and focus with
 * mountElement() or the shellElement directive.
 */
@Injectable()
export class ShellFrame
  extends FramePresentation
  implements ShellChromeHost, ShellGatewayHost, ShellNavigationHost, ShellViewHost
{
  readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly #contextOwner = inject(APPLICATION_CONTEXT_OWNER);
  readonly context: ApplicationContext = this.#contextOwner.context;
  readonly runtime = createFrameRuntime(inject(APPLICATION_RUNTIME), this.#contextOwner);
  readonly #registration = inject(ShellRegistration);
  readonly #destroyRef = inject(DestroyRef);
  readonly #route = createShellRouteSource(this.context.router, this.#contextOwner.foregroundChat);
  readonly #opensOnboarding = resolveOnboardingMode(window.location.search);

  readonly elements: ShellOwnedElements = {};
  shellElement?: HTMLElement;
  navDrawerElement?: HTMLElement;
  navBackdropElement?: HTMLElement;
  contentElement?: HTMLElement;
  toastElement?: HTMLElement;
  terminalPanel?: TerminalPanelElement;
  routeOutlet?: ControlUiReadinessOutlet;
  /** Pages and shell parts report themselves with the event openclaw-route-element. */
  readonly #renderedElements = new RouteElements();
  readonly #sidebar = signal<ShellSidebarElement | null>(null);
  readonly #noSidebar: ShellSidebarElement = document.createElement("div");
  readonly shellLayout = new ShellLayoutOwner();

  commandPaletteTarget: CommandPaletteTargetDetail | undefined;
  navDrawerTrigger: HTMLElement | null = null;
  lastWorkspaceLocation: ShellNavigationHost["lastWorkspaceLocation"] = null;
  lastConcreteRouteId: RouteId | undefined;
  custodianMinimizeRequestId = 0;
  firstUse = false;
  didConsiderNativeRouteRestore = false;
  pendingNativeNewSession = false;
  lastLocalePrefSignature: string | null = null;
  #lastNativeNavState: NativeNavState | undefined;

  readonly shellNavigation: ShellNavigationOwner = new ShellNavigationOwner(this);
  readonly #chrome: ShellChromeOwner = new ShellChromeOwner(this);
  readonly #gateway: ShellGatewayOwner = new ShellGatewayOwner(this);
  readonly viewCallbacks = createShellViewCallbacks(this);

  #outboxStore: OutboxStoreRuntime | null = null;
  #stopOutboxStore: (() => void) | undefined;
  readonly outboxStoreImport = createIdleImport(
    () =>
      import("@ui/lib/chat/outbox-store-projection.ts").then((module) =>
        module.createStoredChatOutboxReader(),
      ),
    (store) => this.#useOutboxStore(store),
  );

  readonly toggleNavigationSurface = this.#chrome.toggleNavigationSurface;
  readonly closeNavDrawer: ShellChromeOwner["closeNavDrawer"] = this.#chrome.closeNavDrawer;
  readonly showNavigation = this.#chrome.showNavigation;
  readonly fitNavigationToContent = this.#chrome.fitNavigationToContent;
  readonly nativeNavCollapsed = this.#chrome.nativeNavCollapsed;
  readonly handleNativeNewSession = this.#chrome.handleNativeNewSession;
  readonly isShellComponentRequested = this.#chrome.isShellComponentRequested;
  readonly cancelShellComponentRequest = this.#chrome.cancelShellComponentRequest;
  readonly openPalette = this.#chrome.openPalette;
  readonly closePendingPalette = this.#chrome.closePendingPalette;
  readonly handleCommandPaletteSlashCommand = this.#chrome.handleCommandPaletteSlashCommand;
  readonly #stops: (() => unknown)[] = [];

  /** Everything the shell shows. The members about the drawer are read live. */
  readonly view = computed<ShellView>(() => {
    this.trackRevisions();
    return readShellView(this);
  });

  /** False while the code of the sidebar loads. */
  readonly sidebarMounted = computed(() => this.#sidebar() !== null);

  /** For the sidebar component. They stay as they were while the sidebar is not on screen. */
  readonly sidebarInputs = linkedSignal<SidebarInputs | null, SidebarInputs>({
    source: () => this.#readSidebarInputs(),
    computation: (inputs, previous) => inputs ?? previous?.value ?? {},
  }).asReadonly();

  /** For the Chat and New session pages, which draw the drawer toggle themselves. */
  readonly pageChrome = computed(() => {
    const view = this.view();
    return { navDrawerOpen: view.navDrawerOpen, gatewayStatus: view.mobileGatewayStatus };
  });

  constructor() {
    super();
    const stopElements = listen(this.element, "openclaw-route-element", (event) =>
      // SAFETY: registerRouteElement() alone dispatches this event.
      this.#renderedElements.register(event as RouteElementEvent),
    );
    afterNextRender({ mixedReadWrite: () => this.#connect() });
    afterRenderEffect(() => {
      const view = this.view();
      this.navigationRevision();
      untracked(() => {
        setShellSidebarWidth(
          view.mobileNavLayout || view.nativeEmbed || view.onboarding
            ? 0
            : view.navCollapsed
              ? view.railWidth
              : view.expandedNavWidth,
          view.browserRestoreWidth,
        );
        this.commitRendered(view);
      });
    });
    this.#destroyRef.onDestroy(() => {
      stopElements();
      this.#disconnect();
    });
  }

  get isConnected(): boolean {
    return this.element.isConnected;
  }

  get navigationSidebar(): ShellSidebarElement {
    return untracked(this.#sidebar) ?? this.#noSidebar;
  }

  get onboardingMode(): boolean {
    const search = this.routeState.location?.search;
    return search === undefined ? this.#opensOnboarding : resolveOnboardingMode(search);
  }

  /** The first connection is still being made, so the pages have nothing to show. */
  get initialConnectionPending(): boolean {
    const { gateway } = this.context;
    return (
      this.routeState.routeId === undefined &&
      !isNativeEmbedHost() &&
      !this.runtime.warmBoot &&
      !gatewayPresentationScope(gateway).readyOnce &&
      gateway.snapshot.phase !== "connected"
    );
  }

  /** False for the settings, which bring their own navigation, and while onboarding. */
  get workspaceChromeVisible(): boolean {
    const { routeId, location } = this.routeState;
    const { gateway, basePath } = this.context;
    return (
      !isSettingsTakeover(routeId, gateway.snapshot.hello?.controlUiTabs, location, basePath) &&
      !this.onboardingMode
    );
  }

  get storedOutboxes() {
    return this.#outboxStore?.read(this.storedOutboxScopeHost());
  }

  get browserRestoreWidth(): number {
    return this.#chrome.panels.browserRestoreWidth;
  }

  get pendingShellAction() {
    return this.#chrome.pendingShellAction;
  }

  get pendingDebugOverlayMode() {
    return this.#chrome.pendingDebugOverlayMode;
  }

  get commandPaletteLoading() {
    return this.#chrome.commandPaletteLoading;
  }

  get terminalActivationReady(): boolean {
    return this.#chrome.terminalActivationReady;
  }

  readonly togglePendingDebugOverlayMode = (): void => this.#chrome.togglePendingDebugOverlayMode();

  readonly retryPendingLazyAction = (canReload: () => boolean): Promise<boolean> =>
    this.#chrome.retryPendingLazyAction(canReload);

  /** The browser panel could not load, so nothing has to keep its place free any more. */
  readonly finishBrowserRestore = (): void => {
    this.#chrome.panels.finishBrowserRestore();
    this.invalidate();
  };

  readonly refreshControlUi = (): Promise<boolean> => {
    const { gateway, overlays } = this.context;
    return retryStaleChunkReloadWhenReachable({
      timeoutMs: 0,
      ...createGatewayControlUiReloadOptions(
        gateway,
        () => this.isConnected && overlays.snapshot.controlUiRefreshRequired,
      ),
    });
  };

  readonly queryRenderedElement = (tagName: string): Element | null =>
    [...Object.values(this.elements), this.terminalPanel].find(
      (element) => element?.isConnected && element.localName === tagName,
    ) ??
    this.#renderedElements.renderedElement(tagName) ??
    this.routeOutlet?.renderedElement?.(tagName) ??
    null;

  queryRenderedElements<K extends keyof HTMLElementTagNameMap>(tag: K): HTMLElementTagNameMap[K][];
  queryRenderedElements(tag: string): HTMLElement[];
  queryRenderedElements(tag: string): HTMLElement[] {
    return this.#renderedElements
      .renderedElements(tag)
      .concat(this.routeOutlet?.renderedElements?.(tag) ?? []);
  }

  readonly shellComponentMounted = (element: HTMLElement): void => {
    queueMicrotask(() => {
      if (this.isConnected && element.isConnected) {
        if (element === this.elements.browserPanel) {
          this.#chrome.panels.finishBrowserRestore();
        }
        this.invalidate();
      }
    });
  };

  /** Registers a rendered element. The returned function takes it back when it is destroyed. */
  mountElement<K extends ShellElementName>(
    name: K,
    element: NonNullable<ShellElements[K]>,
  ): () => void {
    requireElementTag(name, element);
    const target: ShellElements = OWN_ELEMENTS.has(name) ? this : this.elements;
    target[name] = element;
    const stops = this.#observeElement(name, element);
    this.shellComponentMounted(element);
    return () => {
      for (const stop of stops) {
        stop();
      }
      if (target[name] === element) {
        delete target[name];
      }
    };
  }

  /** The sidebar component calls it once it is rendered. */
  mountSidebar(element: ShellSidebarElement): () => void {
    this.#sidebar.set(element);
    this.shellComponentMounted(element);
    return () => this.#sidebar.update((mounted) => (mounted === element ? null : mounted));
  }

  storedOutboxScopeHost(): StoredOutboxScopeHost {
    const { gateway, agents } = this.context;
    const { client, phase, assistantAgentId, hello } = gateway.snapshot;
    return {
      client,
      connected: phase === "connected",
      settings: { gatewayUrl: gateway.connection.gatewayUrl },
      assistantAgentId,
      agentsList: agents.state.agentsList,
      hello,
    };
  }

  ensureAgentsList(
    snapshot: ApplicationContext["gateway"]["snapshot"],
    agents = this.context.agents,
  ): void {
    void this.#gateway.ensureAgentsList(snapshot, agents).catch(() => undefined);
  }

  protected override afterCommit(): void {
    // The pages registered their elements while they were rendered, which the view depends on.
    const view = readShellView(this);
    this.syncConnectionFeedback(view.gatewayStatus.kind);
    this.#syncNavigation(view);
    this.#syncDocumentTitle();
    this.#chrome.restorePendingLazyAction();
    if (this.workspaceChromeVisible) {
      this.#chrome.panels.restore();
    }
    if (this.context.overlays.snapshot.approvalQueue.length > 0) {
      this.#chrome.requestShellComponent("approvals");
    }
  }

  protected override afterNavigationCommit(view: ShellView): void {
    this.#syncNavigation(view);
  }

  #syncNavigation(view: ShellView): void {
    if (this.routeState.routeId !== undefined) {
      this.context.sessions.setNavigationRosterVisible(
        navigationUsesSessionRoster(view.activeRoute) &&
          (!usesBrowserDrawer(view.mobileNavLayout) || !view.navigationSurfaceHidden),
      );
    }
    this.mobileGatewayStatus = view.mobileGatewayStatus;
    // Without the shell, for example while the first connection is made, the page has no canvas.
    const drawn = this.shellElement?.isConnected === true;
    syncControlUiSystemChrome(false, {
      contentCanvas: drawn && view.chatLikeRoute && !view.workbenchRoute,
      navScrim: drawn && view.mobileNavLayout && view.navDrawerOpen,
    });
    const native = {
      collapsed: this.nativeNavCollapsed(),
      width: this.context.navigation.snapshot.navWidth,
    } satisfies NativeNavState;
    const last = this.#lastNativeNavState;
    if (native.collapsed !== last?.collapsed || native.width !== last.width) {
      this.#lastNativeNavState = native;
      postNativeNavState(native);
    }
  }

  #syncDocumentTitle(): void {
    const title = shellDocumentTitle(this.context, this.routeState, this.activeSessionKey);
    if (title !== null && document.title !== title) {
      document.title = title;
    }
  }

  #readSidebarInputs(): SidebarInputs | null {
    const view = this.view();
    this.navigationRevision();
    if ((view.settingsTakeover && !view.railAvailable) || view.nativeEmbed) {
      return null;
    }
    const inputs: SidebarInputs = {
      ...view.sidebarProperties,
      gatewayStatus: view.chromeGatewayStatus,
      connectionRecovery: this.connectionRecovery,
      connectionFlagVisible: this.connectionFlagVisible,
      connectionFlagAllowed: view.navCollapsed && !view.mobileNavLayout,
    };
    // See frame-runtime.ts: the sidebar reads the router of the context.
    delete inputs.router;
    return inputs;
  }

  #observeElement(name: ShellElementName, element: HTMLElement): (() => void)[] {
    switch (name) {
      case "shellElement":
        return [registerToastContainer(element, "shell")];
      case "navDrawerElement":
        return [registerToastContainer(element, "drawer"), registerModalSurface(element)];
      case "contentElement":
        this.shellLayout.contentRef(element);
        return [
          observeResize(
            [element],
            (entries) => {
              const size = entries.at(-1)?.borderBoxSize[0];
              if (size) {
                this.fitNavigationToContent(size.inlineSize);
              }
            },
            { box: "border-box" },
          ),
          () => this.shellLayout.contentRef(undefined),
        ];
      default:
        return [];
    }
  }

  #connect(): void {
    const { context } = this;
    this.#registration.mount(createMountedShell(this), this.#destroyRef);
    this.resumePresentation();
    this.#watch(context.gateway, () => {
      this.#chrome.synchronizeCommandPaletteScope();
      this.#gateway.synchronizeGateway(context.gateway.snapshot);
      this.#publishOutboxFacts();
    });
    this.#watch(context.config);
    this.#watch(context.navigation);
    this.#watch(context.agentSelection);
    this.#watch(context.settingsAgentSelection);
    this.#watch(context.agents, () => {
      this.#publishOutboxFacts();
      this.ensureAgentsList(context.gateway.snapshot);
    });
    this.#watch(context.overlays);
    this.#watch({ subscribe: subscribeI18n });
    this.#watch(context.theme);
    this.#watch(context.runtimeConfig, () => {
      const { runtimeConfig, gateway } = context;
      void this.#gateway
        .ensureRuntimeConfig(gateway.snapshot, runtimeConfig)
        .catch(() => undefined);
      void this.#gateway.reconcileServerUiPrefs(runtimeConfig);
    });
    this.#stops.push(this.#route.subscribe(() => this.#updateRoute()));
    this.shellNavigation.updateRouteState(this.#route.read());
    for (const source of [context.plugins, context.agentIdentity, context.nativeDeviceSettings]) {
      if (source) {
        this.#stops.push(source.subscribe(() => this.invalidate()));
      }
    }
    this.#stops.push(
      context.gateway.subscribeEvents((event) => this.#gateway.handleGatewayEvent(event)),
      this.#gateway.observeSessions(context.sessions, () => this.#syncDocumentTitle()),
      context.placementStartup.subscribe(() => this.shellNavigation.recoverDeletedActiveSession()),
    );
    if (this.pendingNativeNewSession) {
      this.pendingNativeNewSession = false;
      this.handleNativeNewSession();
    }
    this.outboxStoreImport.schedule();
    this.#chrome.connect();
    this.fitNavigationToContent(this.contentElement?.offsetWidth ?? 0);
    this.#saveSettingsOnServer();
  }

  #disconnect(): void {
    this.suspendPresentation();
    for (const stop of this.#stops.splice(0).toReversed()) {
      stop();
    }
    this.shellLayout.dispose();
    this.#chrome.disconnect();
    syncControlUiSystemChrome(false, { contentCanvas: false, navScrim: false });
    setShellSidebarWidth(0);
    this.outboxStoreImport.dispose();
    this.#stopOutboxStore?.();
    setSettingsChangeListener(null);
    this.#chrome.preservePendingLazyActionForReload();
    this.resetPresentation();
    this.#outboxStore?.invalidate();
    this.#gateway.reset();
  }

  /** Runs `synchronize` now and on every publication, and then draws the shell again. */
  #watch(source: Source, synchronize?: () => void): void {
    const publish = () => {
      synchronize?.();
      this.invalidate();
    };
    this.#stops.push(source.subscribe(publish));
    publish();
  }

  #updateRoute(): void {
    const next = this.#route.read();
    if (!equalShellRouteState(this.routeState, next)) {
      this.shellNavigation.updateRouteState(next);
    } else if (this.routeState.sessionUrlPending !== next.sessionUrlPending) {
      this.routeState = next;
      this.shellNavigation.synchronizeSessionUrl();
    }
  }

  /** Changes of synchronized settings go to the profile of the user. */
  #saveSettingsOnServer(): void {
    const { gateway, runtimeConfig } = this.context;
    setSettingsChangeListener((previous, next) => {
      const prefs = isApplyingServerUiPrefs() ? null : changedServerUiPrefs(previous, next);
      if (!prefs) {
        return;
      }
      pushServerUiPrefs(runtimeConfig, prefs, {
        profile: gateway.snapshot,
        afterCommit: ({ needsRefresh, retainedLocal }) => {
          void this.#gateway.reconcileCommittedServerUiPrefs(
            runtimeConfig,
            needsRefresh,
            retainedLocal,
          );
        },
      });
    });
  }

  #useOutboxStore(store: OutboxStoreRuntime): void {
    this.#outboxStore = store;
    store.invalidate();
    const refresh = () => {
      this.#publishOutboxFacts();
      this.invalidate();
    };
    this.#stopOutboxStore?.();
    this.#stopOutboxStore = store.subscribe(refresh);
    refresh();
  }

  #publishOutboxFacts(): void {
    this.context.nativeConversation?.publishSessionFacts(this.storedOutboxes?.sessions ?? null);
  }
}
