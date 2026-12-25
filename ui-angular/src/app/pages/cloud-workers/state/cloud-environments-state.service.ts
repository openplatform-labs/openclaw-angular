import { computed, DestroyRef, inject, Injectable, signal, untracked } from "@angular/core";
import { ErrorCodes, isGatewayProtocolResponseError } from "@openclaw/gateway-client/browser";
import type { EnvironmentsListResult, EnvironmentSummary } from "@openclaw/gateway-protocol";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import { GatewayRequestError, resolveGatewayErrorDetailCode } from "@ui/api/gateway.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { resolveEditableSnapshotConfig } from "@ui/lib/config/config-state-model.ts";
import { formatUiError, UserFacingError } from "@ui/lib/format-error.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import {
  cloudEnvironments,
  environmentReadyAt,
  environmentState,
  isUnassignedPreparation,
  showPreparationRow,
  type SnapshotImage,
  type SnapshotPinPreview,
  type SnapshotPinTarget,
  type SnapshotsResult,
} from "@ui/pages/cloud-workers/cloud-worker-environment-model.ts";
import { readCloudWorkerRepositories } from "@ui/pages/cloud-workers/cloud-worker-repositories-config.ts";
import {
  createGatewayPage,
  type GatewayConnectionScope,
} from "../../../core/adapters/gateway-page";
import { createTimeout } from "../../../core/adapters/timers";
import type { ConfirmDialogOptions } from "../../../core/dialogs/dialog-ref";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { APPLICATION_RUNTIME } from "../../../core/runtime/application-runtime.token";
import { storeSignal } from "../../../core/state/store-signal";
import {
  cloudBuildRow,
  cloudEnvironmentSheet,
  isRepositoryImage,
  snapshotActions,
  snapshotDeleteReason,
  type SnapshotAction,
  type SnapshotActionId,
} from "./cloud-environment-rows";
import {
  createCloudMachinePool,
  createRepositoryMachine,
  createSnapshotPolicy,
} from "./cloud-environment-settings";

const POLL_MS = 10_000;
const PREPARATION_ERRORS = new Map<string, "capacity" | "invalidProject" | "invalidProfile">([
  ["capacity", "capacity"],
  ["invalid_project", "invalidProject"],
  ["invalid_profile", "invalidProfile"],
  ["profile_not_found", "invalidProfile"],
]);
const BUILDING = ["requested", "provisioning", "bootstrapping", "ready"];

type MutationKind = "preparing" | "mutating" | "recovering" | "destroying";
/** Operations of one slot exclude each other. */
type MutationSlot = "preparing" | "image" | "destroying";
type Operation = { pin?: SnapshotPinPreview };
type PinReceipt = SnapshotPinTarget & { pinned: SnapshotImage["pinned"] };
type InventoryRead = { images?: { pinReceipt?: PinReceipt } };

const NO_OPERATIONS: Readonly<Record<MutationSlot, Operation | undefined>> = {
  preparing: undefined,
  image: undefined,
  destroying: undefined,
};

registerEnglishCatalog(registerSettingsEnglish);

function isUnreadableEnvironment(environment: EnvironmentSummary): boolean {
  return environment.type === "worker" && environment.status === "error" && !environment.worker;
}

function applyPinReceipt(
  result: SnapshotsResult | null,
  { profileKey, checkpointId, previous, pinned }: PinReceipt,
): SnapshotsResult | null {
  return (
    result && {
      ...result,
      images: result.images.map((image) => {
        if (image.profileKey !== profileKey) {
          return image;
        }
        if (!previous) {
          return image.checkpointId === checkpointId ? { ...image, pinned } : image;
        }
        return image.previous?.checkpointId === checkpointId
          ? { ...image, previous: { ...image.previous, pinned } }
          : image;
      }),
    }
  );
}

/** The gateway answered that it had not begun, so trying again is all there is to say. */
function didNotStart(error: unknown): boolean {
  return (
    isGatewayProtocolResponseError(error) &&
    error.gatewayCode === ErrorCodes.UNAVAILABLE &&
    error.retryable &&
    asNullableRecord(error.details)?.["reason"] === "request-start-timeout"
  );
}

/**
 * Cloud environments of the cloud workers settings: repositories with their snapshots and
 * builds, machine images, the device pool and the retention policy. Provide it on the page
 * component. From ui/src/pages/cloud-workers/cloud-worker-environments.tsx.
 */
@Injectable()
export class CloudEnvironmentsState {
  readonly #dialogs = inject(DialogService);
  readonly #gateway = inject(APPLICATION_GATEWAY);
  readonly #runtimeConfig = inject(APPLICATION_RUNTIME).runtimeConfig;
  readonly #destroyRef = inject(DestroyRef);

  readonly #inventory = signal<EnvironmentsListResult | null>(null);
  readonly #snapshots = signal<SnapshotsResult | null>(null);
  readonly #environments = computed(() => this.#inventory()?.environments ?? []);
  readonly #inventorySettled = signal(false);
  readonly #selected = signal<string | null>(null);
  readonly #operations = signal(NO_OPERATIONS);
  readonly #refreshing = signal(false);
  readonly #notice = signal<string | null>(null);
  readonly #error = signal<string | null>(null);
  readonly #dismissed = new Set<string>();
  readonly #polling = createTimeout(() => void this.#load(), POLL_MS);
  #activeRead: InventoryRead | undefined;
  #readAgain = false;
  #feedback: Promise<unknown> | undefined;
  #confirmation: AbortController | null = null;
  #inputs: readonly [string | null | undefined, boolean] | undefined;

  readonly #page = createGatewayPage({
    onIdentityChange: () => this.#clear(),
    onSnapshot: ({ snapshot }) => {
      if (
        snapshot.phase === "connected" &&
        !canCallGatewayMethod(snapshot, "environments.list", "operator.admin")
      ) {
        this.#page.invalidate();
        this.#retireRequests();
        this.#clear();
      }
      this.#syncInputs();
    },
    invalidateRequests: () => this.#retireRequests(),
    ensureInitialData: () => queueMicrotask(() => void this.#load()),
    onPageActivation: () => void this.#load(),
  });
  readonly #config = storeSignal(this.#runtimeConfig, () =>
    resolveEditableSnapshotConfig(this.#runtimeConfig.state.configSnapshot),
  );
  /** Whether this operator may call it now. Tracked; the fields below use it. */
  readonly canCall = (method: string): boolean =>
    canCallGatewayMethod(this.#page.snapshot() ?? this.#gateway.snapshot, method, "operator.admin");

  readonly #canList = computed(() => this.canCall("environments.list"));

  readonly connected = this.#page.connected;
  /** Neither the inventory nor its first failure is known yet. */
  readonly loading = computed(() => this.#canList() && !this.#inventorySettled());
  /** False while there is nothing the operator may see, or nothing yet while disconnected. */
  readonly visible = computed(() => this.#canList() || this.#inventory() !== null);
  /** The operator may not see the environments. Ask for an admin instead of showing them. */
  readonly adminRequired = computed(
    () => this.connected() && !this.#canList() && this.#inventory() === null,
  );
  /** The failure of the last read, build or recovery. */
  readonly error = this.#error.asReadonly();
  readonly notice = this.#notice.asReadonly();
  readonly refreshing = this.#refreshing.asReadonly();
  readonly destroying = computed(() => this.#operations().destroying !== undefined);
  /** False until the snapshots were read, or while they are not available at all. */
  readonly snapshotsKnown = computed(
    () => this.#snapshots() !== null || (this.connected() && !this.canCall("crabbox.images.list")),
  );
  /** Devices the gateway could not read. Show their label, or id, as an alert. */
  readonly unreadable = computed(() => this.#environments().filter(isUnreadableEnvironment));

  readonly #groups = computed(() =>
    cloudEnvironments(
      this.#snapshots()?.images ?? [],
      this.#inventory(),
      readCloudWorkerRepositories(this.#config()),
    ),
  );
  /** The repositories, for the list. */
  readonly repositories = computed(() =>
    this.#groups().map((environment) => {
      const state = environmentState(environment, this.snapshotsKnown());
      return {
        key: environment.key,
        label: environment.label,
        state,
        stateLabel: state && t(`cloudWorkersPage.environments.${state}`),
        /** When it became ready; only while it is. */
        readyAt: state === "ready" ? environmentReadyAt(environment) : undefined,
      };
    }),
  );
  /** The inventory was read and holds no repository. */
  readonly empty = computed(() => this.#inventory() !== null && this.#groups().length === 0);
  /** The selected repository, or the first one until a choice is made. */
  readonly current = computed(() => {
    const key = this.#selected();
    const groups = this.#groups();
    const environment = key === null ? groups[0] : groups.find((entry) => entry.key === key);
    return environment
      ? cloudEnvironmentSheet(environment, this.#snapshots()?.profiles ?? [], this.canCall)
      : null;
  });
  /** The chosen repository when it no longer exists. */
  readonly missing = computed(() => (this.current() ? null : this.#selected()));
  readonly rebuild = computed(() => {
    const sheet = this.current();
    const { image, preparing } = this.#operations();
    const disabled = Boolean(image || preparing || !sheet || sheet.rebuild.blocked);
    return {
      disabled,
      /** Would be possible, but waits for a running read. Keep the control focusable. */
      waiting: this.#refreshing() && !disabled,
      reason: this.snapshotsKnown() ? (sheet?.rebuild.blocked ?? null) : null,
    };
  });

  readonly machineImages = computed(() =>
    (this.#snapshots()?.images ?? [])
      .filter((image) => !isRepositoryImage(image))
      .toSorted((a, b) => (a.profileId ?? a.profileKey).localeCompare(b.profileId ?? b.profileKey)),
  );
  /** Builds that belong to no repository. */
  readonly machineBuilds = computed(() =>
    this.#environments()
      .filter(
        (environment) =>
          isUnassignedPreparation(environment) &&
          !environment.preparation?.details?.project?.label &&
          showPreparationRow(environment),
      )
      .map((environment) =>
        cloudBuildRow(environment, this.canCall, environment.worker?.profileId ?? environment.id),
      ),
  );
  readonly legacyLeases = computed(() => this.#snapshots()?.legacyLeases ?? []);

  readonly pool = createCloudMachinePool(this.#inventory);
  readonly policy = createSnapshotPolicy();
  readonly machine = createRepositoryMachine(() => {
    const sheet = this.current();
    return sheet && { ...sheet, repository: sheet.label };
  });

  constructor() {
    this.#destroyRef.onDestroy(this.#runtimeConfig.subscribe(() => this.#syncInputs()));
    this.#syncInputs();
  }

  select(key: string): void {
    this.#selected.set(key);
  }

  /** Reads everything again. */
  refresh(): void {
    void this.#load();
  }

  /** The menu of a snapshot. Empty when nothing can be done with it. */
  snapshotActions(image: SnapshotImage): SnapshotAction[] {
    return snapshotActions(image, {
      busy: this.#imageBusy(image),
      canCall: this.canCall,
      pinPreview: this.#operations().image?.pin,
    });
  }

  canRecover(image: SnapshotImage): boolean {
    return (
      image.capture?.phase === "uncertain" &&
      !this.#imageBusy(image) &&
      this.canCall("crabbox.images.recover")
    );
  }

  /** Builds a new snapshot of the shown repository. */
  async rebuildCurrent(): Promise<void> {
    const sheet = untracked(this.current);
    const { disabled, waiting } = untracked(this.rebuild);
    const projectPath = sheet?.rebuild.projectRoot;
    if (sheet?.profileId && projectPath && !disabled && !waiting) {
      await this.#prepare(sheet.profileId, projectPath);
    }
  }

  async runSnapshotAction(image: SnapshotImage, action: SnapshotActionId): Promise<void> {
    if (action === "pin" || action === "pinPrevious") {
      await this.#mutateImage(image, "pin", action === "pinPrevious");
    } else {
      await this.#mutateImage(image, action, action === "rollback");
    }
  }

  /** Cancels a running build, or dismisses a failed one. */
  async endBuild(environment: EnvironmentSummary): Promise<void> {
    const scope = this.#page.capture();
    const environmentId = environment.id;
    const dismiss = environment.worker?.state === "failed";
    if (
      !scope ||
      this.#running("destroying") ||
      this.#confirmation ||
      !this.#canCallNow("environments.destroy")
    ) {
      return;
    }
    const confirmed = await this.#confirm({
      title: t(`cloudWorkersPage.snapshots.${dismiss ? "dismissBuild" : "cancelBuildTitle"}`),
      message: t(
        `cloudWorkersPage.snapshots.${dismiss ? "dismissBuildMessage" : "cancelBuildMessage"}`,
      ),
      details: environmentId,
      confirmLabel: t(`cloudWorkersPage.snapshots.${dismiss ? "dismiss" : "cancelBuild"}`),
      danger: !dismiss,
    });
    if (!confirmed || !this.#page.isCurrent(scope) || !this.#canCallNow("environments.destroy")) {
      return;
    }
    this.#notice.set(null);
    await this.#run(scope, "destroying", async () => {
      await scope.client.request("environments.destroy", { environmentId });
      if (!this.#page.isCurrent(scope)) {
        return;
      }
      if (dismiss) {
        this.#dismissed.add(environmentId);
        this.#inventory.update(
          (inventory) =>
            inventory && {
              ...inventory,
              environments: inventory.environments.filter(({ id }) => id !== environmentId),
            },
        );
      }
      this.#notice.set(
        t(`cloudWorkersPage.snapshots.${dismiss ? "buildDismissed" : "buildCancelled"}`),
      );
      await this.#load();
    });
  }

  /** Releases a capture whose outcome the provider did not report. */
  async recoverCapture(image: SnapshotImage): Promise<void> {
    const scope = this.#page.capture();
    const selector = image.capture?.selector;
    if (
      !scope ||
      !selector ||
      image.capture?.phase !== "uncertain" ||
      this.#running("image") ||
      this.#confirmation ||
      !this.#canCallNow("crabbox.images.recover")
    ) {
      return;
    }
    const confirmed = await this.#confirm({
      title: t("cloudWorkersPage.snapshots.recoverTitle"),
      message: t("cloudWorkersPage.snapshots.recoverMessage"),
      details: selector,
      confirmLabel: t("cloudWorkersPage.snapshots.recover"),
      requiredAcknowledgement: t("cloudWorkersPage.snapshots.acknowledgement"),
    });
    if (!confirmed) {
      return;
    }
    if (!this.#page.isCurrent(scope) || !this.#canCallNow("crabbox.images.recover")) {
      if (!this.#destroyRef.destroyed) {
        this.#fail(t("cloudWorkersPage.snapshots.recoveryChanged"));
      }
      return;
    }
    this.#notice.set(null);
    await this.#run(scope, "recovering", async () => {
      await scope.client.request("crabbox.images.recover", {
        selector,
        acknowledgeProviderCleanup: true,
      });
      if (this.#page.isCurrent(scope)) {
        this.#notice.set(t("cloudWorkersPage.snapshots.recovered"));
        await this.#load();
      }
    });
  }

  async #prepare(profileId: string, projectPath: string): Promise<void> {
    const scope = this.#page.capture();
    if (
      !scope ||
      this.#activeRead ||
      this.#running("preparing") ||
      !this.#canCallNow("environments.prepare")
    ) {
      return;
    }
    this.#notice.set(null);
    await this.#run(scope, "preparing", async () => {
      const { reused } = await scope.client.request<{ reused: boolean }>("environments.prepare", {
        profileId,
        projectPath,
      });
      if (this.#page.isCurrent(scope)) {
        this.#notice.set(
          t(`cloudWorkersPage.snapshots.${reused ? "buildReused" : "buildStarted"}`),
        );
        await this.#load();
      }
    });
  }

  async #mutateImage(
    image: SnapshotImage,
    operation: "pin" | "delete" | "rollback",
    previous: boolean,
  ): Promise<void> {
    const scope = this.#page.capture();
    const checkpoint = previous ? image.previous : image;
    const checkpointId = checkpoint?.checkpointId;
    const method = `crabbox.images.${operation}`;
    if (
      !scope ||
      !checkpointId ||
      this.#running("image") ||
      this.#activeRead ||
      !this.#canCallNow(method) ||
      (operation === "delete"
        ? snapshotDeleteReason(image) !== null
        : image.capture || image.retirement)
    ) {
      return;
    }
    const target: SnapshotPinTarget = { profileKey: image.profileKey, checkpointId, previous };
    const pinned = !checkpoint.pinned;
    const mutate = async () => {
      if (
        operation !== "pin" &&
        !(await this.#confirm({
          title: t(`cloudWorkersPage.snapshots.${operation}Title`),
          message: t(`cloudWorkersPage.snapshots.${operation}Message`),
          details: checkpointId,
          confirmLabel: t(`cloudWorkersPage.snapshots.${operation}`),
          danger: operation === "delete",
        }))
      ) {
        return;
      }
      if (!this.#page.isCurrent(scope) || !this.#canCallNow(method)) {
        return;
      }
      let notice: string | null = null;
      if (operation === "pin") {
        const receipt = await scope.client.request<SnapshotImage>(method, { checkpointId, pinned });
        const written = previous ? receipt.previous : receipt;
        if (
          this.#page.isCurrent(scope) &&
          receipt.profileKey === image.profileKey &&
          written?.checkpointId === checkpointId
        ) {
          const confirmed = { ...target, pinned: written.pinned };
          this.#snapshots.update((result) => applyPinReceipt(result, confirmed));
          // A read that began before the write may still answer with the old state.
          if (this.#activeRead?.images) {
            this.#activeRead.images.pinReceipt = confirmed;
          }
        }
      } else {
        const result = await scope.client.request<{ status?: string } | null>(method, {
          checkpointId,
        });
        if (operation === "delete" && result?.status === "retiring") {
          notice = t("cloudWorkersPage.snapshots.deletionRetiring");
        }
      }
      if (this.#page.isCurrent(scope)) {
        this.#notice.set(notice);
        await this.#load();
      }
    };
    await this.#run(
      scope,
      "mutating",
      mutate,
      operation === "pin" ? { ...target, pinned } : undefined,
    );
  }

  /** Runs one operation of a slot. Its failure is shown only while the connection still holds. */
  async #run(
    scope: GatewayConnectionScope,
    kind: MutationKind,
    mutate: () => Promise<void>,
    pin?: SnapshotPinPreview,
  ): Promise<void> {
    const slot = kind === "mutating" || kind === "recovering" ? "image" : kind;
    if (this.#running(slot)) {
      return;
    }
    const operation: Operation = { pin };
    this.#operations.update((running) => ({ ...running, [slot]: operation }));
    const pending = (async () => {
      try {
        await mutate();
      } catch (error) {
        if (!this.#page.isCurrent(scope)) {
          return;
        }
        if (kind === "mutating" || (kind === "preparing" && didNotStart(error))) {
          showToast({ severity: "error", message: formatUiError(error) });
          return;
        }
        const code =
          error instanceof GatewayRequestError ? resolveGatewayErrorDetailCode(error) : null;
        const key = kind === "preparing" && code ? PREPARATION_ERRORS.get(code) : undefined;
        throw new UserFacingError(
          key ? t(`cloudWorkersPage.snapshots.${key}`) : formatUiError(error),
          { cause: error },
        );
      } finally {
        if (this.#running(slot) === operation) {
          this.#operations.update((running) => ({ ...running, [slot]: undefined }));
        }
      }
    })();
    if (kind !== "mutating") {
      this.#report(pending);
    }
    await pending.catch(() => {});
  }

  /** Reads the inventory, then the snapshots. A call during a read makes it run once more. */
  #load(): Promise<void> {
    const scope = this.#page.capture();
    if (this.#activeRead) {
      this.#readAgain = true;
      return Promise.resolve();
    }
    if (!scope || !this.#canCallNow("environments.list") || document.visibilityState === "hidden") {
      return Promise.resolve();
    }
    const read: InventoryRead = {};
    this.#activeRead = read;
    this.#refreshing.set(true);
    const pending = this.#read(scope, read);
    this.#report(pending);
    return pending.catch(() => {});
  }

  async #read(scope: GatewayConnectionScope, read: InventoryRead): Promise<void> {
    const isCurrent = () => this.#page.isCurrent(scope);
    try {
      const inventory = await scope.client.request<EnvironmentsListResult>("environments.list", {
        includePreparedDetails: true,
      });
      if (!isCurrent()) {
        return;
      }
      const environments = inventory.environments.filter(
        (environment) =>
          isUnreadableEnvironment(environment) || !this.#dismissed.has(environment.id),
      );
      this.#inventory.set({ ...inventory, environments });
      this.#inventorySettled.set(true);
      if (
        environments.some(
          (environment) =>
            isUnassignedPreparation(environment) &&
            ["failed", "orphaned"].includes(environment.worker?.state ?? ""),
        )
      ) {
        this.#notice.set(null);
      }
      let result: SnapshotsResult | null = null;
      if (this.#canCallNow("crabbox.images.list")) {
        read.images = {};
        result = await scope.client.request<SnapshotsResult>("crabbox.images.list", {});
      }
      if (!isCurrent()) {
        return;
      }
      const receipt = read.images?.pinReceipt;
      this.#snapshots.set(receipt ? applyPinReceipt(result, receipt) : result);
      if (result?.images.some((image) => image.recipePreparation?.failure)) {
        this.#notice.set(null);
      }
    } catch (error) {
      if (isCurrent()) {
        this.#inventorySettled.set(true);
        throw error;
      }
    } finally {
      if (isCurrent() && this.#activeRead === read) {
        this.#activeRead = undefined;
        this.#refreshing.set(false);
        this.#polling.cancel();
        queueMicrotask(() => {
          if (isCurrent()) {
            this.#continueReading();
          }
        });
      }
    }
  }

  #continueReading(): void {
    if (this.#readAgain) {
      this.#readAgain = false;
      void this.#load();
    } else if (
      untracked(this.#environments).some(
        (environment) =>
          isUnassignedPreparation(environment) &&
          BUILDING.includes(environment.worker?.state ?? ""),
      ) ||
      untracked(this.#snapshots)?.images.some(
        ({ capture }) => capture && capture.phase !== "uncertain",
      )
    ) {
      this.#polling.schedule();
    }
  }

  /** Shows a failure of the newest read or operation; an older one no longer counts. */
  #report(pending: Promise<unknown>): void {
    this.#feedback = pending;
    this.#error.set(null);
    pending.catch((error: unknown) => {
      if (this.#feedback === pending) {
        this.#error.set(formatUiError(error));
      }
    });
  }

  #fail(message: string): void {
    this.#feedback = undefined;
    this.#error.set(message);
  }

  async #confirm(options: ConfirmDialogOptions): Promise<boolean> {
    const confirmation = new AbortController();
    this.#confirmation = confirmation;
    try {
      return await this.#dialogs.confirm({
        ...options,
        signal: confirmation.signal,
        destroyRef: this.#destroyRef,
      });
    } finally {
      if (this.#confirmation === confirmation) {
        this.#confirmation = null;
      }
    }
  }

  #retireRequests(): void {
    this.#readAgain = false;
    this.#activeRead = undefined;
    this.#feedback = undefined;
    this.#operations.set(NO_OPERATIONS);
    this.#refreshing.set(false);
    this.#error.set(null);
    this.#notice.set(null);
    this.#polling.cancel();
    this.#confirmation?.abort();
  }

  #clear(): void {
    this.#selected.set(null);
    this.#dismissed.clear();
    this.#inventory.set(null);
    this.#snapshots.set(null);
  }

  /** Reads again when the applied configuration or the access to snapshots changed. */
  #syncInputs(): void {
    const next = [
      this.#runtimeConfig.state.configSnapshot?.appliedConfigHash,
      this.#canCallNow("crabbox.images.list"),
    ] as const;
    const changed = this.#inputs?.some((value, index) => value !== next[index]);
    this.#inputs = next;
    if (changed) {
      queueMicrotask(() => void this.#load());
    }
  }

  #running(slot: MutationSlot): Operation | undefined {
    return untracked(this.#operations)[slot];
  }

  /** The gateway itself, not the copy of this page, which may be one publication behind. */
  #canCallNow(method: string): boolean {
    return canCallGatewayMethod(this.#gateway.snapshot, method, "operator.admin");
  }

  /** A build also blocks the snapshots of repositories, but not the machine images. */
  #imageBusy(image: SnapshotImage): boolean {
    const { image: mutating, preparing } = this.#operations();
    return Boolean(mutating || this.#refreshing() || (preparing && isRepositoryImage(image)));
  }
}
