import {
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  Injector,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import type {
  EnvironmentsListResult,
  EnvironmentSummary,
  SystemInfoResult,
} from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { PresenceEntry } from "@ui/api/types.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import {
  hasOperatorAdminAccess,
  hasOperatorPairingAccess,
  hasOperatorReadAccess,
} from "@ui/app/operator-access.ts";
import { isDesktopPanelAvailable } from "@ui/app/panel-availability.ts";
import { readPresenceEntries } from "@ui/app/user-profile.ts";
import {
  currentConfigConnectionEpoch,
  currentConfigObject,
  currentConfigRead,
} from "@ui/lib/config/config-state-model.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { isMissingOperatorReadScopeError } from "@ui/lib/gateway-errors.ts";
import { presenceConnectivitySignature } from "@ui/lib/nodes/inventory.ts";
import {
  approveDevicePairing,
  approveNodePairingRequest,
  createInitialDevicesState,
  loadDevices,
  loadExecApprovals,
  loadNodes,
  removeExecApprovalsFormValue,
  rotateDeviceToken,
  saveExecApprovals,
  updateExecApprovalsFormValue,
  type DevicesPageDataState,
  type ExecApprovalsTarget,
  type InventoryRemovalRequest,
} from "@ui/lib/nodes/page-operations.ts";
import { createPageRequest } from "@ui/lib/page-request.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { canReadSystemInfo, readSystemInfo } from "@ui/lib/system-info.ts";
import { GATEWAY_EVENT_DEVICE_PAIR_CHANGED } from "@openclaw-src/gateway/events.ts";
import { createGatewayPage, type GatewayPageChange } from "../../../core/adapters/gateway-page";
import { createVisiblePoll } from "../../../core/adapters/visible-poll";
import { GatewayService, type GatewayEvent } from "../../../core/gateway/gateway.service";
import { NavigationService } from "../../../core/routing/navigation.service";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { APPLICATION_RUNTIME } from "../../../core/runtime/application-runtime.token";
import { DevicesDialogs, type DeviceRef } from "./devices-dialogs";
import { loadDevicesRouteData, type DevicesRouteData } from "./devices-route-data";
import { resolveExecApprovals } from "./exec-approval-rows";
import { describeInventory } from "./inventory-rows";
import { resolveNodeBindings } from "./node-bindings";
import { listPendingRequests } from "./pending-requests";
import { PendingWork } from "./pending-work";
import { changeSshMachine, confirmedConfig, type SshMachine } from "./ssh-machines";

export type { DeviceRef, InventoryRemovalRequest, SshMachine };
export type DevicesExecApprovals = Readonly<
  Pick<
    DevicesPageDataState,
    | "execApprovalsLoading"
    | "execApprovalsSaving"
    | "execApprovalsDirty"
    | "execApprovalsSnapshot"
    | "execApprovalsForm"
    | "execApprovalsError"
    | "execApprovalsSavedNotice"
    | "gatewayHostDefaults"
  >
>;

type FormPath = Array<string | number>;
type SshEditor = {
  readonly machine: SshMachine;
  readonly saving: boolean;
  readonly error: string | null;
};

const INVENTORY_POLL_MS = 30_000;
const SYSTEM_INFO_POLL_MS = 60_000;
const SAVED_NOTICE_MS = 2400;
const DEVICE_EVENTS = new Set<string>([
  GATEWAY_EVENT_DEVICE_PAIR_CHANGED,
  "device.pair.requested",
  "device.pair.resolved",
]);
const NODE_EVENTS = new Set([
  "node.pair.requested",
  "node.pair.resolved",
  "node.runnerInventory.changed",
  "node.hostStats",
]);

/**
 * State of the devices page: inventory, host details, exec approvals and node bindings. Provide
 * it in the page component and call `load()`, or `setRouteData()` with data read by a resolver.
 */
@Injectable()
export class DevicesPageStore {
  readonly #gateway = inject(GatewayService);
  readonly #navigation = inject(NavigationService);
  readonly #runtimeConfig = inject(APPLICATION_RUNTIME).runtimeConfig;
  readonly #destroyRef = inject(DestroyRef);
  readonly #injector = inject(Injector);

  #data = createInitialDevicesState();
  readonly #revision = signal(0);
  readonly #configRevision = signal(0);
  readonly #routeReady = signal(false);
  readonly #canRead = signal(true);
  readonly #canAdmin = signal(false);
  readonly #canManagePairing = signal(false);
  readonly #roleAllowsAdmin = signal<boolean | undefined>(undefined);
  readonly #presence = signal<readonly PresenceEntry[]>([]);
  readonly #systemInfo = signal<SystemInfoResult | null>(null);
  readonly #desktopEnvironments = signal<readonly EnvironmentSummary[] | undefined>(undefined);
  readonly #approvalsTarget = signal<ExecApprovalsTarget | { kind: "node"; nodeId: null }>({
    kind: "gateway",
  });
  readonly #sshEditor = signal<SshEditor | null>(null);
  readonly #sshFailures = signal<ReadonlyMap<string, string>>(new Map());
  readonly #configFailure = signal<string | null>(null);
  /** Reads of the current inventory. Until the first ones settle there is nothing to show. */
  readonly #inventoryReads = signal({ pending: 0, settled: false });
  #inventoryScope = {};
  #connectivity = presenceConnectivitySignature([]);
  #systemInfoDenied = false;
  /** The connection whose config was seen, so its draft survives a reconnect. */
  #configClient: GatewayBrowserClient | null = null;
  #savedConfigHash: string | undefined;
  #observedConfigRead: ReturnType<typeof currentConfigRead>;
  #savedNotice: { state: DevicesPageDataState; timer: ReturnType<typeof setTimeout> } | null = null;

  readonly #inventoryWork = new PendingWork();
  readonly #policyWork = new PendingWork();
  readonly #dialogs = new DevicesDialogs({
    canManagePairing: () => this.connected() && this.#canManagePairing(),
    canEditSsh: () => this.canEditSsh(),
    gatewayClient: () => this.#page.client(),
    gatewayUrl: () => this.#gateway.store.connection.gatewayUrl,
    runPageTask: (task) => this.#run(task),
    runInventoryTask: (task) => this.#mutateInventory(this.#run(task)),
    rotateDevice: (params) => {
      const outcome = this.#run((state) => rotateDeviceToken(state, params));
      void this.#mutateInventory(outcome);
      return outcome;
    },
  });
  readonly #presenceRequest = createPageRequest<void, PresenceEntry[] | undefined>(() => {}, {
    task: async (_, { signal: abort }) =>
      this.#page.connected() && this.#canRead()
        ? this.#page.client()?.request<PresenceEntry[]>("system-presence", {}, { signal: abort })
        : undefined,
    onComplete: (entries) => {
      if (entries) {
        this.#setPresence(entries);
      }
    },
    onError: (error) => {
      if (isMissingOperatorReadScopeError(error)) {
        this.#setPresence([]);
      }
    },
  });
  readonly #systemInfoRequest = createPageRequest<void, SystemInfoResult | undefined>(() => {}, {
    task: async (_, { signal: abort }) => {
      const gateway = this.#page.gateway();
      return gateway && this.#canLoadSystemInfo()
        ? (await readSystemInfo(gateway, abort)).value
        : undefined;
    },
    onComplete: (info) => {
      if (info) {
        this.#systemInfo.set(info);
        this.#systemInfoPoll.stop();
        this.#systemInfoPoll.start();
      }
    },
    onError: (error) => {
      if (isMissingOperatorReadScopeError(error)) {
        this.#systemInfo.set(null);
        this.#systemInfoDenied = true;
        this.#systemInfoPoll.stop();
      }
    },
  });
  readonly #environmentsRequest = createPageRequest<void, EnvironmentsListResult | undefined>(
    () => {},
    {
      task: async (_, { signal: abort }) =>
        this.#canLoadEnvironments()
          ? this.#page
              .client()
              ?.request<EnvironmentsListResult>("environments.list", {}, { signal: abort })
          : undefined,
      onComplete: (result) => {
        if (result) {
          this.#desktopEnvironments.set(result.environments);
        }
      },
      onError: () => this.#desktopEnvironments.set(undefined),
    },
  );
  readonly #systemInfoPoll = createVisiblePoll(SYSTEM_INFO_POLL_MS, () =>
    this.#refreshSystemInfo(),
  );
  readonly #inventoryPoll = createVisiblePoll(INVENTORY_POLL_MS, () => {
    this.#refreshNodes(true);
    this.#refreshDevices(true);
  });
  readonly #page = createGatewayPage({
    onIdentityChange: ({ snapshot }) => {
      this.#configClient = null;
      this.#reset(snapshot);
    },
    invalidateRequests: () => this.#invalidateRequests(),
    onSnapshot: (change) => this.#applySnapshot(change),
    ensureInitialData: () => {
      this.#ensureInitialData();
      this.#settleInventory();
    },
  });

  readonly connected: Signal<boolean> = this.#page.connected;
  readonly canAdmin = this.#canAdmin.asReadonly();
  readonly canManagePairing = this.#canManagePairing.asReadonly();
  readonly canPairDevice = computed(() => this.connected() && this.#canAdmin());
  /** Why some actions are missing, or null. */
  readonly readOnlyNotice = computed(() => {
    const canPair = this.#canManagePairing();
    if (!this.connected() || (canPair && this.#canAdmin())) {
      return null;
    }
    return t(
      this.#roleAllowsAdmin() === true
        ? "devices.readOnly.browserPairingRequired"
        : canPair
          ? "devices.readOnly.adminRequired"
          : this.#canAdmin()
            ? "devices.readOnly.pairingRequired"
            : "devices.readOnly.pairingAndAdminRequired",
    );
  });

  /** False until the first inventory was read. Everything below it waits too. */
  readonly inventoryReady = computed(() => this.#routeReady() && this.#inventoryReads().settled);
  readonly inventoryPending = computed(() => this.#inventoryReads().pending > 0);
  /** An inventory change was submitted: disable the other inventory actions. */
  readonly inventorySaving = this.#inventoryWork.active;
  readonly nodes = this.#read((state) => state.nodes);
  readonly devicesList = this.#read((state) => state.devicesList);
  readonly decidingRequestIds = this.#read(
    (state): ReadonlySet<string> =>
      new Set(state.devicesDeciding.map(({ requestId }) => requestId)),
  );
  readonly nodesLoading = this.#read((state) => state.nodesLoading);
  readonly nodesLoadError = this.#read((state) => state.nodesLoadError);
  readonly devicesLoading = this.#read((state) => state.devicesLoading);
  readonly devicesLoadError = this.#read((state) => state.devicesLoadError);
  /** The last pairing, alias, token or removal failure. */
  readonly devicesError = this.#read((state) => state.devicesError);
  readonly lastError = this.#read((state) => state.lastError);
  readonly presence = this.#presence.asReadonly();
  readonly systemInfo = this.#systemInfo.asReadonly();
  /** Undefined while desktops are not available on this connection. */
  readonly desktopEnvironments = this.#desktopEnvironments.asReadonly();
  readonly gatewayVersion = computed(
    () => this.#page.snapshot()?.hello?.server?.version?.trim() || null,
  );

  readonly execApprovals = this.#read((state): DevicesExecApprovals => ({
    execApprovalsLoading: state.execApprovalsLoading,
    execApprovalsSaving: state.execApprovalsSaving || this.#policyWork.active(),
    execApprovalsDirty: state.execApprovalsDirty,
    execApprovalsSnapshot: state.execApprovalsSnapshot,
    execApprovalsForm: state.execApprovalsForm,
    execApprovalsError: state.execApprovalsError,
    execApprovalsSavedNotice: state.execApprovalsSavedNotice,
    gatewayHostDefaults: state.gatewayHostDefaults,
  }));
  /** A node target without an id still has to be chosen. */
  readonly execApprovalsTarget = this.#approvalsTarget.asReadonly();

  readonly #config = computed(() => {
    this.#configRevision();
    return { ...this.#runtimeConfig.state };
  });
  readonly configLoading = computed(() => this.#config().configLoading);
  readonly configSaving = computed(() => this.#config().configSaving);
  readonly configFormMode = computed(() => this.#config().configFormMode);
  /** Editable config. Keeps an unsaved draft while the same connection reads again. */
  readonly configForm = computed<Record<string, unknown> | null>(() => {
    this.#configRevision();
    this.#revision();
    return this.#canRead() ? this.#editableConfig() : null;
  });
  /** Config the gateway is known to run, or null when that is uncertain. */
  readonly savedConfig = computed<Record<string, unknown> | null>(() => {
    this.#configRevision();
    return this.connected() && this.#canRead() ? confirmedConfig(this.#runtimeConfig.state) : null;
  });
  /** Only when there is no config to show. */
  readonly configError = computed(() => (this.configForm() ? null : this.#configFailure()));
  readonly canBindNodes = computed(
    () =>
      this.#canAdmin() &&
      !this.configLoading() &&
      !this.configSaving() &&
      this.configFormMode() !== "raw",
  );
  readonly canEditSsh = computed(() => {
    this.#configRevision();
    this.#page.snapshot();
    return this.#canAdmin() && this.connected() && this.#runtimeConfig.canPatch === true;
  });
  /** The machine in the open editor. Closed when the gateway or admin access is lost. */
  readonly sshEditing = computed(() => this.#sshEditor()?.machine ?? null);
  readonly sshSaving = computed(() => this.#sshEditor()?.saving ?? false);
  readonly sshError = computed(() => this.#sshEditor()?.error ?? null);
  /** False while the saved config is uncertain, because the change could overwrite another one. */
  readonly canSaveSsh = computed(
    () => this.canEditSsh() && this.savedConfig() !== null && !this.sshSaving(),
  );
  /** Failed removals by machine name. */
  readonly sshRemoveErrors = this.#sshFailures.asReadonly();

  /** Rows of the page, ready to show. */
  readonly pendingRequests = computed(() =>
    listPendingRequests({
      devicesList: this.devicesList(),
      nodes: this.nodes(),
      decidingRequestIds: this.decidingRequestIds(),
    }),
  );
  readonly inventory = computed(() =>
    describeInventory({
      paired: this.devicesList()?.paired ?? [],
      nodes: this.nodes(),
      presence: this.presence(),
      gatewayVersion: this.gatewayVersion(),
      systemInfo: this.systemInfo(),
      desktopEnvironments: this.desktopEnvironments(),
      savedConfig: this.#canAdmin() ? this.savedConfig() : null,
    }),
  );
  readonly bindings = computed(() => resolveNodeBindings(this.configForm(), this.nodes()));
  readonly execPolicy = computed(() =>
    resolveExecApprovals({
      approvals: this.execApprovals(),
      target: this.execApprovalsTarget(),
      nodes: this.nodes(),
      config: this.configForm(),
      savedConfig: this.savedConfig(),
      connected: this.connected(),
      canAdmin: this.#canAdmin(),
    }),
  );

  constructor() {
    this.#gateway.onEvent("*", (event) => this.#handleEvent(event));
    const stopConfig = this.#runtimeConfig.subscribe(() => this.#syncConfig());
    this.#syncConfig();
    let location = untracked(this.#navigation.location);
    effect(() => {
      const next = this.#navigation.location();
      if (next !== location) {
        location = next;
        const routeId = this.#navigation.routeId();
        untracked(() => this.#handleNavigation(routeId === "devices"));
      }
    });
    this.#destroyRef.onDestroy(() => {
      stopConfig();
      this.#retirePolicyWork();
      this.#inventoryWork.retire();
      this.#dialogs.cancel();
      this.#cancelRequests();
      this.#canAdmin.set(false);
      this.#canManagePairing.set(false);
    });
  }

  /** First read, for a page without a resolver. */
  async load(): Promise<void> {
    const data = await loadDevicesRouteData(this.#gateway.store);
    if (!this.#destroyRef.destroyed) {
      this.setRouteData(data);
    }
  }

  setRouteData(data: DevicesRouteData): void {
    untracked(() => {
      const current = this.#page.isRouteDataCurrent(data);
      const { snapshot } = this.#gateway.store;
      this.#routeReady.set(true);
      if (current) {
        this.#retirePolicyWork();
        this.#replaceData({ ...data.devices });
        this.#syncAccess(snapshot);
      } else {
        this.#reset(snapshot);
        this.#syncAccess(snapshot);
        this.#clearSamples();
      }
      const presence = readPresenceEntries(snapshot.hello?.snapshot);
      if (presence && this.#canRead()) {
        this.#setPresence(presence);
      }
      void this.#presenceRequest.run();
      if (current && snapshot.phase === "connected") {
        this.#runtimeConfig.refresh({ background: true }).catch(() => undefined);
      }
      this.#ensureInitialData();
      this.#settleInventory();
      this.#publish();
    });
  }

  reloadInventory(): void {
    this.#refreshNodes();
    this.#refreshDevices();
  }

  approveDevice(requestId: string): void {
    this.#pair((state) => approveDevicePairing(state, requestId));
  }

  approveNode(requestId: string): void {
    this.#pair((state) => approveNodePairingRequest(state, requestId));
  }

  /** The actions below ask for confirmation first. */
  rejectDevice(requestId: string): Promise<void> {
    return this.#dialogs.rejectPairing("device", requestId);
  }

  rejectNode(requestId: string): Promise<void> {
    return this.#dialogs.rejectPairing("node", requestId);
  }

  removeEntry(entry: InventoryRemovalRequest): Promise<void> {
    return this.#dialogs.removeEntry(entry);
  }

  removeStaleEntries(entries: InventoryRemovalRequest[]): Promise<void> {
    return this.#dialogs.removeStale(entries);
  }

  revokeToken(device: DeviceRef, role: string): Promise<void> {
    return this.#dialogs.revokeToken(device, role);
  }

  /** The new token appears in SecretRevealService. */
  rotateToken(device: DeviceRef, role: string): Promise<void> {
    return this.#dialogs.rotateToken(device, role);
  }

  editAlias(device: DeviceRef): Promise<void> {
    return this.#dialogs.editAlias(device);
  }

  reloadExecApprovals(): void {
    const target = this.#approvalsTarget();
    if (
      !this.#canAdmin() ||
      this.#data.execApprovalsLoading ||
      (target.kind === "node" && !target.nodeId)
    ) {
      return;
    }
    void this.#run((state) => loadExecApprovals(state, this.#rpcTarget()));
  }

  /** Asks before unsaved rules are dropped. Resolves to false when the target stays. */
  async selectExecApprovalsTarget(
    kind: ExecApprovalsTarget["kind"],
    nodeId: string | null = null,
  ): Promise<boolean> {
    const state = this.#data;
    // A running read or save would apply its rules to the new target.
    const blocked = () =>
      this.#data !== state || state.execApprovalsLoading || state.execApprovalsSaving;
    if (
      blocked() ||
      (state.execApprovalsDirty && !(await this.#dialogs.confirmExecApprovalsDiscard())) ||
      blocked()
    ) {
      return false;
    }
    this.#retirePolicyWork();
    this.#approvalsTarget.set(kind === "gateway" ? { kind } : nodeTarget(nodeId));
    clearExecApprovals(state);
    this.#publish();
    this.reloadExecApprovals();
    return true;
  }

  patchExecApprovals(path: FormPath, value: unknown): void {
    if (this.#canAdmin()) {
      updateExecApprovalsFormValue(this.#data, path, value);
      this.#publish();
    }
  }

  removeExecApprovalsValue(path: FormPath): void {
    if (this.#canAdmin()) {
      removeExecApprovalsFormValue(this.#data, path);
      this.#publish();
    }
  }

  saveExecApprovals(): Promise<void> {
    const state = this.#data;
    if (!this.#canAdmin() || !this.connected() || state.execApprovalsSaving) {
      return Promise.resolve();
    }
    const saving = this.#run((current) => saveExecApprovals(current, this.#rpcTarget()));
    saving.then(
      () => this.#fadeSavedNotice(state),
      () => undefined,
    );
    return this.#policyWork.track(saving, (error) => {
      state.execApprovalsError = formatUiError(error);
      this.#publish();
    });
  }

  reloadConfig(): void {
    this.#runtimeConfig.discardDraft({ reloadOnly: true }).catch(() => undefined);
  }

  /** Runs commands on a node, by default or for one agent. Null removes the binding. */
  bindNode(nodeId: string | null, agentId?: string): void {
    if (!this.#canAdmin()) {
      return;
    }
    const config = this.#runtimeConfig;
    const target =
      agentId === undefined
        ? { path: [] }
        : config.agentEntry(agentId, { ensure: Boolean(nodeId) });
    if (!target) {
      return;
    }
    const path = [...target.path, "tools", "exec", "node"];
    if (nodeId) {
      config.patchForm(path, nodeId);
    } else {
      config.removeFormValue(path);
    }
  }

  /** Opens the setup dialog of the shell, which shows a code for a new device. */
  openPairing(): void {
    if (this.canPairDevice()) {
      void this.#injector.get(APPLICATION_CONTEXT).overlays.openDevicePairSetup();
    }
  }

  editSsh(machine: SshMachine): void {
    if (this.canEditSsh()) {
      this.#sshEditor.set({ machine, saving: false, error: null });
    }
  }

  closeSshEditor(): void {
    this.#sshEditor.set(null);
  }

  /** Saves the machine in the editor and closes it. On failure it stays open with `sshError`. */
  async saveSsh(next: SshMachine): Promise<boolean> {
    const open = this.#sshEditor();
    if (!open || !this.canSaveSsh()) {
      return false;
    }
    const saving: SshEditor = { machine: open.machine, saving: true, error: null };
    this.#sshEditor.set(saving);
    try {
      await changeSshMachine(this.#runtimeConfig, open.machine, {
        name: next.name.trim(),
        host: next.host.trim(),
        user: next.user.trim(),
        port: next.port,
      });
      if (this.#sshEditor() === saving) {
        this.#sshEditor.set(null);
      }
      return true;
    } catch (error) {
      if (this.#sshEditor() === saving) {
        this.#sshEditor.set({ machine: open.machine, saving: false, error: formatUiError(error) });
      }
      return false;
    }
  }

  /** Asks first. A failure appears in `sshRemoveErrors`. */
  async removeSsh(machine: SshMachine): Promise<void> {
    if (!(await this.#dialogs.confirmSshRemoval(machine.name)) || !this.canEditSsh()) {
      return;
    }
    const data = this.#data;
    this.#setSshFailure(machine.name, null);
    try {
      await changeSshMachine(this.#runtimeConfig, machine, undefined);
    } catch (error) {
      if (this.#data === data) {
        this.#setSshFailure(machine.name, formatUiError(error));
      }
    }
  }

  #setSshFailure(name: string, message: string | null): void {
    this.#sshFailures.update((current) => {
      const failures = new Map(current);
      if (message === null) {
        failures.delete(name);
      } else {
        failures.set(name, message);
      }
      return failures;
    });
  }

  #publish(): void {
    this.#revision.update((value) => value + 1);
  }

  #read<T>(select: (state: DevicesPageDataState) => T): Signal<T> {
    return computed(() => {
      this.#revision();
      return select(this.#data);
    });
  }

  async #run<T>(task: (state: DevicesPageDataState) => T | Promise<T>): Promise<T> {
    const state = this.#data;
    try {
      const result = task(state);
      this.#publish();
      return await result;
    } finally {
      if (this.#data === state) {
        this.#publish();
      }
    }
  }

  #pair(task: (state: DevicesPageDataState) => Promise<unknown>): void {
    if (this.#canManagePairing()) {
      void this.#run(task);
    }
  }

  #mutateInventory(work: Promise<unknown>): Promise<void> {
    const state = this.#data;
    return this.#inventoryWork.track(work, (error) => {
      state.devicesError = formatUiError(error);
      this.#publish();
    });
  }

  #replaceData(data: DevicesPageDataState): void {
    const { client, phase } = this.#gateway.store.snapshot;
    this.#data = {
      ...data,
      client,
      connected: phase === "connected",
      requestGeneration: this.#page.epoch(),
    };
    this.#inventoryScope = {};
    this.#inventoryReads.set({ pending: 0, settled: false });
  }

  #reset(snapshot: ApplicationGatewaySnapshot): void {
    this.#sshEditor.set(null);
    this.#sshFailures.set(new Map());
    this.#retirePolicyWork();
    this.#inventoryWork.retire();
    this.#dialogs.cancel();
    this.#data.requestGeneration += 1;
    this.#replaceData(
      createInitialDevicesState({
        client: snapshot.client,
        connected: snapshot.phase === "connected",
      }),
    );
    this.#cancelRequests();
    this.#systemInfoPoll.stop();
    this.#systemInfoDenied = false;
    this.#canRead.set(false);
    this.#canAdmin.set(false);
    this.#canManagePairing.set(false);
    this.#approvalsTarget.set({ kind: "gateway" });
  }

  #cancelRequests(): void {
    this.#presenceRequest.cancel();
    this.#systemInfoRequest.cancel();
    this.#environmentsRequest.cancel();
  }

  #invalidateRequests(): void {
    this.#retirePolicyWork();
    this.#inventoryWork.retire();
    Object.assign(this.#data, {
      requestGeneration: this.#page.epoch(),
      devicesDeciding: [],
      nodesLoading: false,
      nodesQueuedRefresh: "none",
      devicesLoading: false,
      devicesQueuedRefresh: "none",
      execApprovalsLoading: false,
      execApprovalsSaving: false,
      gatewayHostDefaults: null,
    } satisfies Partial<DevicesPageDataState>);
    this.#inventoryScope = {};
    this.#inventoryReads.update(({ settled }) => ({ pending: 0, settled }));
    this.#cancelRequests();
    this.#publish();
  }

  #applySnapshot(change: GatewayPageChange): void {
    const { snapshot } = change;
    const connected = snapshot.phase === "connected";
    this.#data.client = snapshot.client;
    this.#data.connected = connected;
    this.#data.requestGeneration = this.#page.epoch();
    if (change.becameConnected) {
      this.#systemInfoDenied = false;
    }
    this.#syncAccess(snapshot);
    this.#syncConfig();
    if (change.identityChanged) {
      this.#clearSamples();
    }
    if (connected && !this.#canLoadSystemInfo()) {
      this.#systemInfoRequest.cancel();
      this.#systemInfo.set(null);
    }
    if (connected && !this.#canLoadEnvironments()) {
      this.#environmentsRequest.cancel();
      this.#desktopEnvironments.set(undefined);
    }
    const replaced = change.identityChanged || change.connectionChanged;
    if (this.#routeReady() && connected && snapshot.client && replaced) {
      const presence = readPresenceEntries(snapshot.hello?.snapshot);
      if (presence && this.#canRead()) {
        this.#setPresence(presence);
      }
      void this.#presenceRequest.run();
      // A failure may only stay quiet when there is a list to go on with.
      this.#refreshNodes(this.#data.nodes.length > 0);
      if (
        change.becameConnected &&
        this.#approvalsTarget().kind === "gateway" &&
        this.#data.execApprovalsSnapshot
      ) {
        this.reloadExecApprovals();
      }
      this.#refreshDevices(this.#data.devicesList !== null);
    }
    if (change.initial || replaced) {
      this.#refreshSystemInfo();
      if (this.#canLoadEnvironments()) {
        void this.#environmentsRequest.run();
      }
    }
    this.#syncPolling();
    if (!connected) {
      this.#settleInventory();
    }
    this.#publish();
  }

  #syncAccess(snapshot: ApplicationGatewaySnapshot): void {
    if (snapshot.phase !== "connected") {
      return;
    }
    const auth = snapshot.hello?.auth ?? null;
    const canRead = hasOperatorReadAccess(auth);
    const canAdmin = hasOperatorAdminAccess(auth);
    const canManagePairing = !auth || hasOperatorPairingAccess(auth);
    if (
      (this.#canRead() && !canRead) ||
      (this.#canAdmin() && !canAdmin) ||
      (this.#canManagePairing() && !canManagePairing)
    ) {
      this.#page.invalidate();
      this.#invalidateRequests();
    }
    this.#roleAllowsAdmin.set(auth?.roleAllowsAdmin);
    this.#canRead.set(canRead);
    this.#canAdmin.set(canAdmin);
    this.#canManagePairing.set(canManagePairing);
    const state = this.#data;
    if (!canRead) {
      state.nodes = [];
      state.nodesLoadError = null;
      this.#clearSamples();
    }
    if (!canManagePairing) {
      state.devicesList = null;
      state.devicesError = null;
      state.devicesLoadError = null;
      this.#dialogs.cancel();
    }
    if (!canAdmin) {
      this.#sshEditor.set(null);
      clearExecApprovals(state);
      state.execApprovalsSavedNotice = false;
    }
  }

  #ensureInitialData(): void {
    const state = this.#data;
    if (!state.connected || !state.client || !this.#routeReady()) {
      return;
    }
    if (!state.nodes.length && !state.nodesLoading) {
      this.#refreshNodes();
    }
    if (!state.devicesList && !state.devicesLoading) {
      this.#refreshDevices();
    }
    this.#runtimeConfig.ensureLoaded().catch(() => undefined);
    if (!state.execApprovalsSnapshot) {
      this.reloadExecApprovals();
    }
  }

  #handleEvent({ event, payload }: GatewayEvent): void {
    if (!this.#page.gateway()) {
      return;
    }
    const presence = event === "presence" ? readPresenceEntries(payload) : null;
    if (presence && this.#canRead()) {
      this.#presenceRequest.cancel();
      if (this.#setPresence(presence)) {
        this.#refreshDevices(true);
        this.#refreshNodes(true);
      }
    } else if (DEVICE_EVENTS.has(event)) {
      this.#refreshDevices(true);
    } else if (NODE_EVENTS.has(event)) {
      this.#refreshNodes(true);
    }
  }

  #handleNavigation(onPage: boolean): void {
    this.#inventoryWork.retire();
    this.#data.devicesDeciding = [];
    if (!onPage) {
      this.#retirePolicyWork();
    }
    this.#publish();
  }

  /** Returns whether a device came online or went away. */
  #setPresence(entries: PresenceEntry[]): boolean {
    const connectivity = presenceConnectivitySignature(entries);
    const changed = connectivity !== this.#connectivity;
    this.#connectivity = connectivity;
    this.#presence.set(entries);
    return changed;
  }

  #clearSamples(): void {
    this.#setPresence([]);
    this.#systemInfo.set(null);
    this.#desktopEnvironments.set(undefined);
  }

  #canLoadSystemInfo(): boolean {
    return (
      this.#page.connected() && !this.#systemInfoDenied && canReadSystemInfo(this.#page.snapshot())
    );
  }

  #canLoadEnvironments(): boolean {
    const snapshot = this.#page.snapshot();
    return this.#page.connected() && snapshot !== null && isDesktopPanelAvailable(snapshot);
  }

  #syncPolling(): void {
    if (this.#canLoadSystemInfo()) {
      this.#systemInfoPoll.start();
    } else {
      this.#systemInfoPoll.stop();
    }
    if (this.#page.connected() && this.#page.client() && this.#canRead()) {
      this.#inventoryPoll.start();
    } else {
      this.#inventoryPoll.stop();
    }
  }

  #refreshSystemInfo(): void {
    if (this.#canLoadSystemInfo() && !this.#systemInfoRequest.pending) {
      void this.#systemInfoRequest.run();
    }
  }

  #refreshNodes(quiet = false): void {
    if (!this.#canRead()) {
      return;
    }
    this.#refreshSystemInfo();
    if (this.#canLoadEnvironments() && !this.#environmentsRequest.pending) {
      void this.#environmentsRequest.run();
    }
    void this.#readInventory("nodes", quiet);
  }

  #refreshDevices(quiet = false): void {
    if (this.#canManagePairing()) {
      void this.#readInventory("devices", quiet);
    }
  }

  async #readInventory(kind: "nodes" | "devices", quiet: boolean): Promise<void> {
    const queued = kind === "nodes" ? this.#data.nodesLoading : this.#data.devicesLoading;
    const work = this.#run((state) =>
      kind === "nodes" ? loadNodes(state, { quiet }) : loadDevices(state, { quiet }),
    );
    // A queued read is awaited by the one that is running.
    if (queued) {
      return work;
    }
    const scope = this.#inventoryScope;
    this.#inventoryReads.update((reads) => ({ ...reads, pending: reads.pending + 1 }));
    try {
      await work;
    } finally {
      if (this.#inventoryScope === scope) {
        this.#inventoryReads.update((reads) => ({ ...reads, pending: reads.pending - 1 }));
        this.#settleInventory();
      }
    }
  }

  /** Nothing is being read, so what is there can be shown. */
  #settleInventory(): void {
    if (this.#routeReady() && this.#inventoryReads().pending === 0) {
      this.#inventoryReads.update((reads) => ({ ...reads, settled: true }));
    }
  }

  #rpcTarget(): ExecApprovalsTarget {
    const target = this.#approvalsTarget();
    return target.kind === "node" && target.nodeId ? target : { kind: "gateway" };
  }

  #retirePolicyWork(): void {
    this.#clearSavedNotice();
    this.#policyWork.retire();
  }

  #clearSavedNotice(): void {
    if (this.#savedNotice) {
      clearTimeout(this.#savedNotice.timer);
      this.#savedNotice.state.execApprovalsSavedNotice = false;
      this.#savedNotice = null;
    }
  }

  #fadeSavedNotice(state: DevicesPageDataState): void {
    if (this.#data !== state || this.#destroyRef.destroyed) {
      return;
    }
    clearTimeout(this.#savedNotice?.timer);
    this.#savedNotice = {
      state,
      timer: setTimeout(() => {
        this.#clearSavedNotice();
        this.#publish();
      }, SAVED_NOTICE_MS),
    };
  }

  #editableConfig(): Record<string, unknown> | null {
    const { state } = this.#runtimeConfig;
    const client = this.#page.client();
    return (
      currentConfigObject(state) ??
      (client !== null && this.#configClient === client ? (state.configForm ?? null) : null)
    );
  }

  #syncConfig(): void {
    const { state } = this.#runtimeConfig;
    const hash = state.configSnapshot?.hash;
    if (hash && hash !== this.#savedConfigHash) {
      if (this.#savedConfigHash && this.#page.connected()) {
        this.#refreshNodes(true);
      }
      this.#savedConfigHash = hash;
    }
    if (currentConfigObject(state)) {
      this.#configClient = this.#page.client();
    }
    this.#observeConfigRead();
    this.#configRevision.update((value) => value + 1);
  }

  #observeConfigRead(): void {
    const { state } = this.#runtimeConfig;
    const read = currentConfigRead(state);
    if (read === this.#observedConfigRead) {
      return;
    }
    this.#observedConfigRead = read;
    this.#configFailure.set(null);
    if (read && read.connectionEpoch === currentConfigConnectionEpoch(state)) {
      void read.settled.then((result) => {
        if (!result.ok && this.#observedConfigRead === read && currentConfigRead(state) === read) {
          this.#configFailure.set(result.error);
        }
      });
    }
  }
}

function nodeTarget(nodeId: string | null) {
  return nodeId ? { kind: "node" as const, nodeId } : { kind: "node" as const, nodeId: null };
}

function clearExecApprovals(state: DevicesPageDataState): void {
  state.execApprovalsSnapshot = null;
  state.gatewayHostDefaults = null;
  state.execApprovalsForm = null;
  state.execApprovalsDirty = false;
  state.execApprovalsError = null;
}
