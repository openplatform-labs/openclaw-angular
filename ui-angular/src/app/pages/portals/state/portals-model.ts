import {
  computed,
  DestroyRef,
  effect,
  linkedSignal,
  signal,
  untracked,
  type Injector,
} from "@angular/core";
import type {
  ClosedPermanentPortal,
  EnvironmentSummary,
  PortalCloseResult,
  PortalListResult,
  PortalSummary,
  UiPortalPresentation,
} from "@openclaw/gateway-protocol";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import type { PortalPanelToggleDetail } from "@ui/components/panel-toggle-contract.ts";
import { registerPortalsEnglish } from "@ui/i18n/locales/en-portals.ts";
import { copyToClipboard } from "@ui/lib/clipboard.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { isLocalPortalHostname } from "@ui/lib/gateway-locality.ts";
import { canCallGatewayMethod, isGatewayMethodAdvertised } from "@ui/lib/gateway-methods.ts";
import {
  findClosedPermanentPortal,
  findPortal,
  permanentPortalKey,
  portalPinKey,
  portalSidebarEntry,
} from "@ui/lib/portals/portal-directory.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  probePortalReachable,
  type PortalReachability,
} from "@ui/pages/portals/portal-reachability.ts";
import { portalsRouteSearch, readPortalsRoute } from "@ui/pages/portals/portals-route-search.ts";
import { createGatewayPage } from "../../../core/adapters/gateway-page";
import {
  adapterInjector,
  sameScope,
  type AdapterOptions,
} from "../../../core/adapters/owner-context";
import { createVisiblePoll } from "../../../core/adapters/visible-poll";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { APPLICATION_GATEWAY, GatewayService } from "../../../core/gateway/gateway.service";
import { NavigationService } from "../../../core/routing/navigation.service";
import { SettingsService } from "../../../core/settings/settings.service";
import { ToastService } from "../../../core/toasts/toast.service";
import { trackInventoryScroll } from "./inventory-scroll";
import { PortalsSectionMemory } from "./portals-section-memory.service";

/** Where and for what the portals are shown. Usually the inputs of the component. */
export type PortalsPresentation = {
  /** In the session side panel rather than on the Portals page. */
  embedded: boolean;
  /** False while an embedded panel is hidden. */
  presented: boolean;
  requestedPortalId: string | null;
  requestedEnvironmentId: string | null;
  routePortalId: string | null;
  expanded: boolean;
};

export type PortalProbeStatus =
  "probing" | "ingress-required" | "new-tab-required" | PortalReachability;

export type PortalProbe = {
  /** Changes when the frame has to be created again, not when the status does. */
  id: number;
  key: string;
  status: PortalProbeStatus;
};

/** What the page shows. `empty` is explained by `emptyReason`. */
export type PortalsPhase = "environment" | "loading" | "failed" | "portal" | "closed" | "empty";

export type PortalsEmptyReason =
  | "read-denied"
  | "loading"
  | "unsupported"
  /** The addressed or requested portal is not open. */
  | "unavailable"
  | "none";

export type PendingEnvironmentView = {
  state: "starting" | "waiting-for-app" | "stopping" | "unavailable" | "status-failed";
  detail: string | null;
  /** Offer "Check again". */
  canCheckAgain: boolean;
};

export type PortalPreview = {
  portal: PortalSummary;
  /** False without write access: there is no address to open. */
  canLaunch: boolean;
  url: string;
  /** The address without its access token. */
  displayUrl: string;
  origin: string;
  status: PortalProbeStatus;
  /** Identity of the iframe element: keep it while this value stays the same. */
  frameKey: string | null;
  /** Show this instead of the frame. */
  notice: "new-tab-required" | "ingress-required" | "unreachable" | null;
  error: string | null;
  closeDisabled: boolean;
  pinned: boolean;
};

registerEnglishCatalog(registerPortalsEnglish);

const probeKey = (portal: PortalSummary) => `${portal.id}\u0000${portal.url ?? ""}`;

export type PortalsModel = ReturnType<typeof createPortals>;

/**
 * State of one Portals page or panel. Call it in the component that receives the presentation;
 * it stops with that component. A standalone page registers it with PortalsSidebarSource.
 */
export function createPortals(presentation: () => PortalsPresentation, options?: AdapterOptions) {
  const injector: Injector = adapterInjector(createPortals, options);
  const gateway = injector.get(APPLICATION_GATEWAY);
  const gatewayService = injector.get(GatewayService);
  const dialogs = injector.get(DialogService);
  const toasts = injector.get(ToastService);
  const navigation = injector.get(NavigationService);
  const settings = injector.get(SettingsService);
  const memory = injector.get(PortalsSectionMemory);
  const destroyRef = injector.get(DestroyRef);

  // A panel toggle replaces the requested target until the host asks for another one.
  const requestedPortalId = linkedSignal(() => presentation().requestedPortalId);
  const requestedEnvironmentId = linkedSignal(() => presentation().requestedEnvironmentId);
  const current = computed<PortalsPresentation>(
    () => {
      const { embedded, presented, routePortalId, expanded } = presentation();
      return {
        embedded,
        presented,
        requestedPortalId: requestedPortalId(),
        requestedEnvironmentId: requestedEnvironmentId(),
        routePortalId,
        expanded,
      };
    },
    { equal: sameScope },
  );

  const portals = signal<readonly PortalSummary[]>([]);
  const closedPermanent = signal<readonly ClosedPermanentPortal[]>([]);
  const selectedPortalId = signal<string | null>(null);
  const loading = signal(false);
  const loaded = signal(false);
  const listReady = signal(false);
  const error = signal<string | null>(null);
  const closeFailures = signal<ReadonlyMap<string, string>>(new Map());
  const closingPortalIds = signal<ReadonlySet<string>>(new Set());
  const reopeningName = signal<string | null>(null);
  const reopenFailure = signal<string | null>(null);
  const previewEpoch = signal(1);
  const probe = signal<PortalProbe | null>(null);
  const pendingEnvironment = signal<EnvironmentSummary | null>(null);
  const environmentLoading = signal(false);
  const environmentFailure = signal<{ environmentId: string; message: string } | null>(null);

  const reachability = new Map<string, PortalReachability>();
  let presentationRequest: { requestId: string; portalId?: string } | null = null;
  let restoreLanding = true;
  let nextProbeId = 0;
  let listRead: object | null = null;
  let environmentRead: object | null = null;

  const page = createGatewayPage({
    injector,
    onIdentityChange: () => resetGatewayState(),
    invalidateRequests: () => retireGatewayRequests(),
    onSnapshot: () => {
      if (page.connected() && (!canRead() || !supported())) {
        page.invalidate();
        resetGatewayState();
      }
      reportPresentation();
    },
    ensureInitialData: () => void loadPresentation(),
  });
  const snapshot = computed(() => page.snapshot() ?? gateway.snapshot);
  const pendingEnvironmentId = computed(() =>
    current().requestedPortalId ? null : current().requestedEnvironmentId,
  );
  const supported = computed(() => isGatewayMethodAdvertised(snapshot(), "portal.list") !== false);
  const canRead = computed(() =>
    canCallGatewayMethod(
      snapshot(),
      pendingEnvironmentId() ? "environments.status" : "portal.list",
      "operator.read",
      { requireAdvertisement: false },
    ),
  );
  const canClose = computed(() =>
    canCallGatewayMethod(snapshot(), "portal.close", "operator.write"),
  );
  const canOpen = computed(() => canCallGatewayMethod(snapshot(), "portal.open", "operator.write"));

  const environmentPoll = createVisiblePoll(2_000, () => void loadPendingEnvironment(), {
    injector,
  });
  const pollEnvironment = (enabled: boolean) => {
    if (enabled) {
      environmentPoll.start();
    } else {
      environmentPoll.stop();
    }
  };

  gatewayService.onEvent(
    "portal.changed",
    () => {
      if (page.connected()) {
        void loadPresentation();
      }
    },
    { destroyRef },
  );
  destroyRef.onDestroy(() => untracked(resetGatewayState));

  let previousPresentation: PortalsPresentation | undefined;
  effect(
    () => {
      const next = current();
      untracked(() => presentationChanged(next));
    },
    { injector },
  );

  function presentationChanged(next: PortalsPresentation) {
    const previous = previousPresentation;
    previousPresentation = next;
    if (!previous) {
      return;
    }
    if (
      previous.requestedPortalId !== next.requestedPortalId ||
      previous.requestedEnvironmentId !== next.requestedEnvironmentId
    ) {
      resetPendingEnvironment();
      loading.set(false);
      probe.set(null);
      applyPortalSet(portals(), closedPermanent());
      void loadPresentation();
    } else if (previous.routePortalId !== next.routePortalId && loaded()) {
      applyPortalSet(portals(), closedPermanent());
    } else if (next.presented && !previous.presented) {
      void loadPresentation();
    } else if (!next.presented) {
      pollEnvironment(false);
      environmentLoading.set(false);
    }
    reportPresentation();
  }

  /** Answers a command that asked to see a portal, once, when its outcome is known. */
  function reportPresentation() {
    const request = presentationRequest;
    if (!request || !page.connected() || !current().presented) {
      return;
    }
    const portalId = request.portalId ?? selectedPortalId() ?? undefined;
    const outcome = presentationOutcome(request.portalId, portalId);
    if (!outcome) {
      return;
    }
    presentationRequest = null;
    void gateway.snapshot.client
      ?.request("ui.command.result", {
        requestId: request.requestId,
        presentation: { ...(portalId ? { portalId } : {}), ...outcome },
      })
      .catch(() => {});
  }

  function presentationOutcome(
    requested: string | undefined,
    portalId: string | undefined,
  ): Pick<UiPortalPresentation, "status" | "reason"> | null {
    if (!canRead()) {
      return { status: "blocked", reason: "access-required" };
    }
    if (pendingEnvironmentId() && !requested) {
      return { status: "unverified", reason: "waiting-for-app" };
    }
    if (!loaded() || loading() || (requested && current().requestedPortalId !== requested)) {
      return null;
    }
    const portal = portals().find((entry) => entry.id === portalId);
    if (!portal || error()) {
      return { status: "blocked", reason: "portal-unavailable" };
    }
    if (!portal.url || !portal.tokenQuery) {
      return { status: "blocked", reason: "access-required" };
    }
    const checked = probe();
    if (checked?.key !== probeKey(portal)) {
      return null;
    }
    switch (checked.status) {
      case "probing":
        return null;
      case "ingress-required":
        return { status: "blocked", reason: "remote-ingress-required" };
      case "new-tab-required":
        return { status: "new-tab-required", reason: "new-tab-required" };
      case "unreachable":
        return { status: "blocked", reason: "network-unreachable" };
      case "reachable":
        return { status: "unverified", reason: "network-reachable" };
      case "blocked":
        return { status: "unverified", reason: "probe-blocked" };
    }
  }

  function loadPresentation(): Promise<void> {
    return untracked(() => (pendingEnvironmentId() ? loadPendingEnvironment() : loadPortals()));
  }

  const isParked = () => current().embedded && !current().presented;

  async function loadPendingEnvironment(): Promise<void> {
    const environmentId = pendingEnvironmentId();
    const scope = page.capture();
    if (!environmentId || !scope || !canRead() || environmentLoading() || isParked()) {
      return;
    }
    const read = (environmentRead = {});
    const isCurrent = () =>
      page.isCurrent(scope) && pendingEnvironmentId() === environmentId && environmentRead === read;
    environmentLoading.set(true);
    environmentFailure.set(null);
    reportPresentation();
    try {
      const environment = await scope.client.request<EnvironmentSummary>("environments.status", {
        environmentId,
      });
      if (!isCurrent()) {
        return;
      }
      if (environment.id !== environmentId) {
        throw new Error("Environment status returned a different target");
      }
      pendingEnvironment.set(environment);
      pollEnvironment(environment.status === "starting");
    } catch (failure) {
      if (isCurrent()) {
        environmentFailure.set({ environmentId, message: formatUiError(failure) });
        pollEnvironment(false);
      }
    } finally {
      if (isCurrent()) {
        environmentLoading.set(false);
      }
      reportPresentation();
    }
  }

  async function loadPortals(afterClose = false): Promise<void> {
    const scope = page.capture();
    if (
      !scope ||
      pendingEnvironmentId() ||
      !canRead() ||
      !supported() ||
      (loading() && !afterClose) ||
      isParked()
    ) {
      return;
    }
    const read = (listRead = {});
    const isCurrent = () => page.isCurrent(scope) && listRead === read;
    loading.set(true);
    error.set(null);
    reportPresentation();
    try {
      const result = await scope.client.request<PortalListResult>("portal.list", {});
      if (isCurrent()) {
        listReady.set(true);
        applyPortalSet(result.portals, result.closedPermanent ?? []);
      }
    } catch (failure) {
      if (isCurrent() && supported()) {
        error.set(t("portalsPage.loadFailed", { error: formatUiError(failure) }));
        loaded.set(true);
      }
    } finally {
      if (isCurrent()) {
        loading.set(false);
      }
      reportPresentation();
    }
  }

  function resetPendingEnvironment() {
    environmentRead = null;
    environmentLoading.set(false);
    pendingEnvironment.set(null);
    environmentFailure.set(null);
    pollEnvironment(false);
  }

  function resetGatewayState() {
    retireGatewayRequests();
    resetPendingEnvironment();
    previewEpoch.update((epoch) => epoch + 1);
    portals.set([]);
    closedPermanent.set([]);
    reopenFailure.set(null);
    selectedPortalId.set(null);
    loaded.set(false);
    listReady.set(false);
    error.set(null);
    reachability.clear();
    closeFailures.set(new Map());
    probe.set(null);
  }

  function retireGatewayRequests() {
    listRead = null;
    environmentRead = null;
    presentationRequest = null;
    environmentLoading.set(false);
    pollEnvironment(false);
    loading.set(false);
    closingPortalIds.set(new Set());
    reopeningName.set(null);
    if (probe()?.status === "probing") {
      probe.set(null);
    }
  }

  /** The address the section was left with, if it still names something. */
  function rememberedAddress(
    nextPortals: readonly PortalSummary[],
    nextClosed: readonly ClosedPermanentPortal[],
  ) {
    const remembered = memory.search();
    const key = remembered ? readPortalsRoute({ search: remembered }).portalId : null;
    return findPortal(nextPortals, key) || findClosedPermanentPortal(nextClosed, key) ? key : null;
  }

  function applyPortalSet(
    nextPortals: readonly PortalSummary[],
    nextClosed: readonly ClosedPermanentPortal[],
  ) {
    const { embedded, routePortalId: address, requestedPortalId: requested } = current();
    const restoredAddress =
      restoreLanding && !embedded && !address ? rememberedAddress(nextPortals, nextClosed) : null;
    restoreLanding = false;
    const previousPortalId = selectedPortalId();
    const previouslyOpen = findPortal(portals(), address ?? previousPortalId);
    // Closing the shown portal leaves its address, unless it can be reopened there.
    const closedCurrent = Boolean(
      !embedded &&
      previouslyOpen &&
      !previouslyOpen.permanent &&
      closingPortalIds().has(previouslyOpen.id) &&
      !findPortal(nextPortals, previouslyOpen.id),
    );
    const nextAddress = closedCurrent ? null : (address ?? restoredAddress);
    const fallback = () =>
      nextAddress
        ? findPortal(nextPortals, nextAddress)?.id
        : (nextPortals.find((portal) => portal.id === previousPortalId)?.id ?? nextPortals[0]?.id);
    const nextId = pendingEnvironmentId() ? null : (requested ?? fallback() ?? null);
    const selected = nextPortals.find((portal) => portal.id === nextId);
    portals.set([...nextPortals]);
    closedPermanent.set([...nextClosed]);
    selectedPortalId.set(nextId);
    loaded.set(true);
    error.set(null);
    if (!embedded) {
      const closed = findClosedPermanentPortal(nextClosed, nextAddress);
      const key = selected ? portalPinKey(selected) : closed ? nextAddress : null;
      const search = portalsRouteSearch({ portalId: key, expanded: false });
      if (key) {
        memory.remember(search);
      } else if (!nextAddress) {
        memory.forget();
      }
      if (closedCurrent || restoredAddress) {
        void navigation.replace("portals", { search });
      }
    }
    closeFailures.update((failures) =>
      [...failures.keys()].every((id) => nextPortals.some((portal) => portal.id === id))
        ? failures
        : new Map([...failures].filter(([id]) => nextPortals.some((portal) => portal.id === id))),
    );
    if (selected) {
      checkPortal(selected, nextId !== previousPortalId);
    } else {
      probe.set(null);
      reportPresentation();
    }
  }

  function setProbe(key: string, status: PortalProbeStatus): PortalProbe {
    const next = { id: ++nextProbeId, key, status };
    probe.set(next);
    reportPresentation();
    return next;
  }

  /** Decides whether the portal can be shown in a frame. `force` checks and loads it again. */
  function checkPortal(portal: PortalSummary, force = false): void {
    const { url } = portal;
    if (!portal.tokenQuery || !url) {
      probe.set(null);
      reportPresentation();
      return;
    }
    const key = probeKey(portal);
    if (!force && probe()?.key === key) {
      reportPresentation();
      return;
    }
    const address = new URL(url);
    if (
      isLocalPortalHostname(address.hostname) &&
      !isLocalPortalHostname(new URL(gateway.connection.gatewayUrl).hostname)
    ) {
      setProbe(key, "ingress-required");
      return;
    }
    if (
      address.protocol === "http:" &&
      (location.protocol !== address.protocol || location.hostname !== address.hostname)
    ) {
      setProbe(key, "new-tab-required");
      return;
    }
    const cached = force ? undefined : reachability.get(key);
    if (cached !== undefined) {
      setProbe(key, cached);
      return;
    }
    const scope = page.capture();
    if (!scope) {
      return;
    }
    const { id } = setProbe(key, "probing");
    void probePortalReachable(url).then((status) => {
      if (page.isCurrent(scope) && probe()?.id === id) {
        reachability.set(key, status);
        probe.set({ id, key, status });
        reportPresentation();
      }
    });
  }

  const selectedPortal = computed(() => {
    const id = current().requestedPortalId ?? selectedPortalId();
    return portals().find((portal) => portal.id === id) ?? null;
  });
  const selectedClosed = computed(() => {
    if (selectedPortal()) {
      return null;
    }
    const address = current().routePortalId;
    return (
      (address ? findClosedPermanentPortal(closedPermanent(), address) : closedPermanent()[0]) ??
      null
    );
  });
  const isPinned = (portal: PortalSummary) =>
    settings.settings().sidebarEntries.includes(portalSidebarEntry(portalPinKey(portal)));

  const phase = computed<PortalsPhase>(() => {
    if (pendingEnvironmentId() && (!page.connected() || canRead())) {
      return "environment";
    }
    if (!listReady() && error() !== null) {
      return "failed";
    }
    if (!listReady() && loading()) {
      return "loading";
    }
    if (selectedPortal()) {
      return "portal";
    }
    return !current().embedded && selectedClosed() ? "closed" : "empty";
  });

  const emptyReason = computed<PortalsEmptyReason>(() => {
    if (page.connected() && !canRead()) {
      return "read-denied";
    }
    if (!supported()) {
      return "unsupported";
    }
    if (!loaded()) {
      return "loading";
    }
    return current().requestedPortalId || current().routePortalId ? "unavailable" : "none";
  });

  const preview = computed<PortalPreview | null>(() => {
    const portal = selectedPortal();
    if (!portal) {
      return null;
    }
    const url = portal.url ?? "";
    let displayUrl = "";
    if (url) {
      const address = new URL(url);
      address.search = "";
      displayUrl = address.href;
    }
    const canLaunch = Boolean(portal.tokenQuery && url);
    const checked = probe();
    const matching = checked?.key === probeKey(portal) ? checked : null;
    const status = matching?.status ?? "probing";
    return {
      portal,
      canLaunch,
      url,
      displayUrl,
      origin: new URL(portal.publicUrl).origin,
      status,
      frameKey:
        canLaunch && (status === "reachable" || status === "blocked")
          ? `${previewEpoch()}:${matching?.id}`
          : null,
      notice:
        status === "new-tab-required" || status === "ingress-required" || status === "unreachable"
          ? status
          : null,
      error: error() ?? closeFailures().get(portal.id) ?? null,
      closeDisabled: !canClose() || closingPortalIds().has(portal.id),
      pinned: isPinned(portal),
    };
  });

  const environment = computed<PendingEnvironmentView | null>(() => {
    const id = pendingEnvironmentId();
    if (!id) {
      return null;
    }
    const failure = environmentFailure();
    if (failure?.environmentId === id) {
      return { state: "status-failed", detail: failure.message, canCheckAgain: true };
    }
    const summary = pendingEnvironment();
    const reported = summary?.id === id ? summary : null;
    const detail = reported?.worker?.error ?? null;
    switch (reported?.status) {
      case undefined:
      case "starting":
        return { state: "starting", detail, canCheckAgain: false };
      case "available":
        return { state: "waiting-for-app", detail, canCheckAgain: false };
      case "stopping":
        return { state: "stopping", detail, canCheckAgain: true };
      default:
        return { state: "unavailable", detail, canCheckAgain: true };
    }
  });

  const showPortal = (portal: PortalSummary, expanded: boolean, push = false) => {
    const target = {
      search: portalsRouteSearch({ portalId: portalPinKey(portal), expanded }),
    };
    void (push ? navigation.navigate("portals", target) : navigation.replace("portals", target));
  };

  /** Opens the shown portal over the whole Portals page as a history entry, or restores the list. */
  const setExpanded = (expanded: boolean) => {
    const portal = selectedPortal();
    if (portal) {
      showPortal(portal, expanded, expanded);
    }
  };

  return {
    presentation: current,
    connected: page.connected,
    phase,
    emptyReason,
    /** The list failure, or a failed refresh behind portals that stay visible. */
    error: error.asReadonly(),
    loading: loading.asReadonly(),
    loaded: loaded.asReadonly(),
    supported,
    canRead,
    canClose,
    canOpen,
    portals: portals.asReadonly(),
    /** Permanent portals that were closed and can be reopened. */
    closedPermanent: closedPermanent.asReadonly(),
    selectedPortalId: selectedPortalId.asReadonly(),
    selectedPortal,
    selectedClosed,
    preview,
    probe: probe.asReadonly(),
    reopeningName: reopeningName.asReadonly(),
    reopenFailure: reopenFailure.asReadonly(),
    environment,
    environmentLoading: environmentLoading.asReadonly(),
    isPinned,

    /** Use for Retry. */
    loadPresentation,
    checkAgain: () => untracked(loadPendingEnvironment),
    /** Checks the portal again and reloads its frame. */
    refreshPortal: (portal: PortalSummary) => untracked(() => checkPortal(portal, true)),

    /** Selects a list row and puts it in the address. */
    selectPortal(portal: PortalSummary) {
      untracked(() => {
        if (portal.id !== selectedPortalId()) {
          selectedPortalId.set(portal.id);
          checkPortal(portal, true);
        }
      });
      showPortal(portal, false);
    },
    selectClosed(entry: ClosedPermanentPortal) {
      void navigation.replace("portals", {
        search: portalsRouteSearch({ portalId: permanentPortalKey(entry.name), expanded: false }),
      });
    },
    setExpanded,
    /** Drops an address that names nothing. */
    showAll: () => void navigation.replace("portals", { search: "" }),
    /** Escape restores the list. A pinned portal has no way out, so it ignores the key. */
    handleKeydown(event: KeyboardEvent) {
      const { embedded, expanded } = current();
      const portal = selectedPortal();
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        !embedded &&
        expanded &&
        phase() === "portal" &&
        portal &&
        !isPinned(portal)
      ) {
        event.preventDefault();
        setExpanded(false);
      }
    },

    /** Handles the side panel's portal toggle, which may expect an answer about the outcome. */
    handleToggle(detail: PortalPanelToggleDetail | null) {
      if (detail?.open === false) {
        return;
      }
      untracked(() => {
        if (detail?.requestId) {
          presentationRequest = { requestId: detail.requestId, portalId: detail.portalId };
          reportPresentation();
        }
        const { portalId, environmentId } = detail ?? {};
        if (portalId && (portalId !== requestedPortalId() || requestedEnvironmentId() !== null)) {
          requestedPortalId.set(portalId);
          requestedEnvironmentId.set(null);
        } else if (
          environmentId &&
          (environmentId !== requestedEnvironmentId() || requestedPortalId() !== null)
        ) {
          requestedEnvironmentId.set(environmentId);
          requestedPortalId.set(null);
        } else {
          void loadPresentation();
        }
      });
    },

    async closePortal(portal: PortalSummary): Promise<void> {
      const scope = page.capture();
      if (!scope || !canClose() || closingPortalIds().has(portal.id)) {
        return;
      }
      const confirmed = await dialogs.confirm({
        title: t("portalsPage.closePromptTitle", { title: portal.title }),
        message: t(
          portal.permanent ? "portalsPage.closePermanentPromptBody" : "portalsPage.closePromptBody",
        ),
        confirmLabel: t("portalsPage.closeConfirm"),
        danger: true,
        canConfirm: () => canClose(),
        destroyRef,
      });
      if (
        !confirmed ||
        !page.isCurrent(scope) ||
        !canClose() ||
        closingPortalIds().has(portal.id)
      ) {
        return;
      }
      closingPortalIds.update((ids) => new Set(ids).add(portal.id));
      error.set(null);
      closeFailures.update((failures) => {
        const next = new Map(failures);
        next.delete(portal.id);
        return next;
      });
      try {
        await scope.client.request<PortalCloseResult>("portal.close", { id: portal.id });
        if (page.isCurrent(scope)) {
          await loadPortals(true);
        }
      } catch (failure) {
        if (page.isCurrent(scope)) {
          const message = t("portalsPage.closeFailed", { error: formatUiError(failure) });
          closeFailures.update((failures) => new Map(failures).set(portal.id, message));
        }
      } finally {
        if (page.isCurrent(scope)) {
          closingPortalIds.update((ids) => {
            const next = new Set(ids);
            next.delete(portal.id);
            return next;
          });
        }
        reportPresentation();
      }
    },

    async reopenPortal(entry: ClosedPermanentPortal): Promise<void> {
      const scope = page.capture();
      if (!scope || !canOpen() || reopeningName()) {
        return;
      }
      reopeningName.set(entry.name);
      reopenFailure.set(null);
      try {
        await scope.client.request("portal.open", { port: entry.port });
        if (page.isCurrent(scope)) {
          await loadPortals(true);
        }
      } catch (failure) {
        if (page.isCurrent(scope)) {
          reopenFailure.set(t("portalsPage.reopenFailed", { error: formatUiError(failure) }));
        }
      } finally {
        if (page.isCurrent(scope)) {
          reopeningName.set(null);
        }
        reportPresentation();
      }
    },

    togglePin(portal: PortalSummary) {
      const entry = portalSidebarEntry(portalPinKey(portal));
      const entries = settings.settings().sidebarEntries;
      settings.patch({
        sidebarEntries: entries.includes(entry)
          ? entries.filter((value) => value !== entry)
          : [...entries, entry],
      });
    },

    /** Copies the address without its access token. */
    async copyLink(portal: PortalSummary): Promise<void> {
      const copied = await copyToClipboard(portal.publicUrl);
      toasts.show({
        severity: copied ? "success" : "error",
        message: t(copied ? "portalsPage.embeddedCopied" : "portalsPage.embeddedCopyFailed"),
      });
    },

    /** Restores the list's scroll position in browser history. Returns a release function. */
    trackInventoryScroll: (rail: HTMLElement): (() => void) | undefined =>
      trackInventoryScroll(
        rail,
        () => ({ portals: portals(), closedPermanent: closedPermanent() }),
        () => gatewayPresentationScope(gateway).key,
      ),
  };
}
