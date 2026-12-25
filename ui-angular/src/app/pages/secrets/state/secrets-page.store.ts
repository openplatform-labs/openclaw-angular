import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from "@angular/core";
import type { SecretsStoreAllowedHostsParams, SecretStoreEntry } from "@openclaw/gateway-protocol";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { hasOperatorAdminAccess } from "@ui/app/operator-access.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { createGatewayConnectionLifecycle } from "@ui/lib/gateway-connection-lifecycle.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import {
  bulkSetSecretsStoreEntries,
  createInitialSecretsStoreState,
  deleteSecretsStoreEntry,
  loadSecretsStore,
  parseSecretsStoreBulkInput,
  setSecretsStoreEntry,
  updateSecretsStoreAllowedHosts,
  type SecretsStoreDraft,
  type SecretsStoreState,
} from "@ui/lib/secrets-store/index.ts";
import { ENV_SECRET_REF_ID_RE } from "@openclaw-src/config/types.secrets.ts";
import { isSensitiveEnvName } from "@openclaw-src/secrets/secret-env-name.ts";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { GatewayService } from "../../../core/gateway/gateway.service";
import { NavigationService } from "../../../core/routing/navigation.service";

export type { SecretsStoreDraft, SecretStoreEntry };
export type SecretsDialogMode = "add" | "edit" | "hosts" | "bulk";
export type SecretsListPhase = "unavailable" | "loading" | "empty" | "ready" | "failed" | "idle";
/** Why the allowed hosts editor needs attention. "reload" asks for a fresh list first. */
export type AllowedHostsRecovery = "reload" | "unchanged" | "stale" | "gone";

type ProtectedEntry = Extract<SecretStoreEntry, { kind: "secret" }>;
type HostsEditTarget = Pick<SecretsStoreAllowedHostsParams, "name" | "expectedOwnerId"> & {
  expectedEntry: NonNullable<SecretsStoreAllowedHostsParams["expectedEntry"]>;
};
type StoreMethod = "secrets.store.list" | "secrets.store.set" | "secrets.store.delete";

const MAX_VALUE_BYTES = 64 * 1024;
const emptyDraft = (): SecretsStoreDraft => ({
  name: "",
  value: "",
  kind: "env",
  allowedHosts: "",
});

/**
 * State of the secrets page. Provide it in the page component, so it ends with the page.
 * Typed values live only in the open editor: they are dropped on close, save and reconnect.
 */
@Injectable()
export class SecretsPageStore {
  readonly #gateway = inject(GatewayService).store;
  readonly #dialogs = inject(DialogService);
  readonly #navigation = inject(NavigationService);
  readonly #destroyRef = inject(DestroyRef);
  readonly #lifecycle = createGatewayConnectionLifecycle({ client: null, phase: "stopped" });

  readonly #revision = signal(0);
  readonly #dialogMode = signal<SecretsDialogMode | null>(null);
  readonly #draft = signal(emptyDraft());
  readonly #hostsEdit = signal<HostsEditTarget | null>(null);
  readonly #bulkRaw = signal("");
  readonly #bulkAutoDetect = signal(true);
  readonly #formError = signal<string | null>(null);
  readonly #notice = signal<string | null>(null);
  readonly #presenting = signal(0);
  #store = createInitialSecretsStoreState();
  #kindOverridden = false;
  #presentation = Promise.withResolvers<void>();

  /** The owner changes in place, so every publication yields a new copy. */
  readonly #state = computed<Readonly<SecretsStoreState>>(() => {
    this.#revision();
    return { ...this.#store };
  });

  readonly entries = computed<readonly SecretStoreEntry[]>(() => this.#state().entries);
  readonly loading = computed(() => this.#state().loading);
  readonly loaded = computed(() => this.#state().loaded);
  readonly error = computed(() => this.#state().error);
  readonly notice = this.#notice.asReadonly();
  /** A submission, or a delete including its confirmation, is under way. */
  readonly busy = computed(() => this.#presenting() > 0 || this.#state().busy);

  readonly canList = computed(() => this.#allowed("secrets.store.list"));
  readonly canSet = computed(() => this.#allowed("secrets.store.set"));
  readonly canDelete = computed(() => this.#allowed("secrets.store.delete"));
  readonly canEditAllowedHosts = computed(() => {
    this.#revision();
    return this.#canEditAllowedHosts();
  });
  readonly unavailableMessage = computed(() => {
    this.#revision();
    const snapshot = this.#gateway.snapshot;
    if (!snapshot.client || snapshot.phase !== "connected") {
      return t("secretsStore.unavailableOffline");
    }
    return t(
      hasOperatorAdminAccess(snapshot.hello?.auth ?? null)
        ? "secretsStore.unavailableGateway"
        : "secretsStore.unavailableAdmin",
    );
  });
  readonly phase = computed<SecretsListPhase>(() => {
    const state = this.#state();
    if (!this.canList()) {
      return "unavailable";
    }
    if (state.entries.length > 0) {
      return "ready";
    }
    if (state.loaded) {
      return "empty";
    }
    return state.loading ? "loading" : state.error ? "failed" : "idle";
  });

  readonly dialogMode = this.#dialogMode.asReadonly();
  readonly draft = this.#draft.asReadonly();
  readonly formError = this.#formError.asReadonly();
  readonly hostsEditName = computed(() => this.#hostsEdit()?.name ?? null);
  readonly hostsRecovery = computed<AllowedHostsRecovery | null>(() => {
    this.#revision();
    if (this.#dialogMode() !== "hosts" || this.busy()) {
      return null;
    }
    const current = this.#hostsEditCurrent();
    if (current && !this.#formError()) {
      return null;
    }
    if (!this.#hostsInventoryReady()) {
      return "reload";
    }
    return current ? "unchanged" : this.#hostsEditEntry() ? "stale" : "gone";
  });
  readonly bulkRaw = this.#bulkRaw.asReadonly();
  readonly bulkAutoDetect = this.#bulkAutoDetect.asReadonly();
  readonly #bulkParsed = computed(() =>
    parseSecretsStoreBulkInput(this.#bulkRaw(), this.#bulkAutoDetect()),
  );
  readonly bulkEntryCount = computed(() => this.#bulkParsed().entries.length);
  readonly bulkSecretCount = computed(
    () => this.#bulkParsed().entries.filter((entry) => entry.kind === "secret").length,
  );
  readonly bulkInvalidNames = computed<readonly string[]>(() => this.#bulkParsed().invalidNames);
  readonly canSubmit = computed(() => {
    this.#revision();
    if (this.busy()) {
      return false;
    }
    switch (this.#dialogMode()) {
      case "hosts":
        return this.#canEditAllowedHosts() && this.#hostsEditCurrent();
      case "bulk":
        return this.canSet() && this.bulkEntryCount() > 0 && this.bulkInvalidNames().length === 0;
      case null:
        return false;
      default:
        return this.canSet();
    }
  });

  constructor() {
    const transition = (snapshot: ApplicationGatewaySnapshot) => {
      if (this.#lifecycle.transition(snapshot)) {
        this.#reset(snapshot);
        this.#ensureInitialData();
      }
      this.#publish();
    };
    const release = this.#gateway.subscribe(transition);
    untracked(() => transition(this.#gateway.snapshot));
    const pathname = untracked(this.#navigation.location).pathname;
    effect(() => {
      if (this.#navigation.location().pathname !== pathname) {
        untracked(() => this.#retirePresentation());
      }
    });
    this.#destroyRef.onDestroy(() => {
      release();
      this.#lifecycle.dispose();
      this.#reset();
    });
  }

  reload(): void {
    if (!this.#can("secrets.store.list") || this.#store.loading || this.#store.busy) {
      return;
    }
    void this.#run(loadSecretsStore);
  }

  openEntry(entry?: SecretStoreEntry): void {
    if (!this.#can("secrets.store.set")) {
      return;
    }
    this.#kindOverridden = Boolean(entry);
    this.#open(
      entry ? "edit" : "add",
      entry
        ? {
            name: entry.name,
            value: entry.kind === "env" ? entry.value : "",
            kind: entry.kind,
            allowedHosts: entry.kind === "secret" ? (entry.allowedHosts ?? []).join("\n") : "",
          }
        : emptyDraft(),
    );
  }

  openAllowedHosts(entry: ProtectedEntry): void {
    const expectedOwnerId = this.#store.ownerId;
    if (!expectedOwnerId || !this.#canEditAllowedHosts() || this.#store.busy) {
      return;
    }
    const allowedHosts = entry.allowedHosts ?? [];
    this.#open("hosts", {
      name: entry.name,
      value: "",
      kind: "secret",
      allowedHosts: allowedHosts.join("\n"),
    });
    this.#hostsEdit.set({
      name: entry.name,
      expectedOwnerId,
      expectedEntry: {
        createdAtMs: entry.createdAtMs,
        updatedAtMs: entry.updatedAtMs,
        allowedHosts: [...allowedHosts],
      },
    });
  }

  openBulk(): void {
    if (this.#can("secrets.store.set")) {
      this.#open("bulk", emptyDraft());
    }
  }

  closeDialog(): void {
    if (!this.#store.busy) {
      this.#discardEditor();
    }
  }

  patchDraft(patch: Partial<SecretsStoreDraft>): void {
    const next = { ...untracked(this.#draft), ...patch };
    if (patch.kind !== undefined) {
      this.#kindOverridden = true;
    }
    if (patch.name !== undefined) {
      next.name = patch.name.toUpperCase();
      if (!this.#kindOverridden) {
        next.kind = isSensitiveEnvName(next.name) ? "secret" : "env";
      }
    }
    this.#draft.set(next);
    if (untracked(this.#dialogMode) !== "hosts") {
      this.#formError.set(null);
    }
  }

  setBulkRaw(raw: string): void {
    this.#bulkRaw.set(raw);
    this.#formError.set(null);
  }

  setBulkAutoDetect(enabled: boolean): void {
    this.#bulkAutoDetect.set(enabled);
    this.#formError.set(null);
  }

  /** Saves whichever editor is open. */
  submit(): Promise<void> {
    return this.#present(() =>
      untracked(() => {
        switch (this.#dialogMode()) {
          case "hosts":
            return this.#submitHosts();
          case "bulk":
            return this.#submitBulk();
          case null:
            return undefined;
          default:
            return this.#submitEntry();
        }
      }),
    );
  }

  /** Asks for confirmation first. */
  remove(entry: SecretStoreEntry): Promise<void> {
    return this.#present(() => this.#remove(entry));
  }

  #publish(): void {
    this.#revision.update((value) => value + 1);
  }

  #can(method: StoreMethod): boolean {
    return canCallGatewayMethod(this.#gateway.snapshot, method, "operator.admin");
  }

  #allowed(method: StoreMethod): boolean {
    this.#revision();
    return this.#can(method);
  }

  #canEditAllowedHosts(): boolean {
    return (
      this.#hostsInventoryReady() &&
      canCallGatewayMethod(this.#gateway.snapshot, "secrets.store.allowedHosts", "operator.admin", {
        requireAdvertisement: false,
      })
    );
  }

  #hostsInventoryReady(): boolean {
    return !this.#store.loading && this.#store.loaded && Boolean(this.#store.ownerId);
  }

  #hostsEditEntry(): ProtectedEntry | undefined {
    const name = this.#hostsEdit()?.name;
    const entry = this.#store.entries.find((item) => item.name === name);
    return entry?.kind === "secret" ? entry : undefined;
  }

  #hostsEditCurrent(): boolean {
    const target = this.#hostsEdit();
    if (!target || !this.#hostsInventoryReady() || target.expectedOwnerId !== this.#store.ownerId) {
      return false;
    }
    const entry = this.#hostsEditEntry();
    const expected = target.expectedEntry;
    return (
      entry !== undefined &&
      entry.createdAtMs === expected.createdAtMs &&
      entry.updatedAtMs === expected.updatedAtMs &&
      (entry.allowedHosts?.length ?? 0) === expected.allowedHosts.length &&
      expected.allowedHosts.every((host, index) => host === entry.allowedHosts?.[index])
    );
  }

  #ensureInitialData(): void {
    if (!this.#store.loaded) {
      this.reload();
    }
  }

  #reset(snapshot?: ApplicationGatewaySnapshot): void {
    this.#retirePresentation();
    this.#store = createInitialSecretsStoreState({
      client: snapshot?.client ?? null,
      connected: snapshot?.phase === "connected",
    });
    this.#discardEditor();
    this.#notice.set(null);
    this.#publish();
  }

  #retirePresentation(): void {
    this.#presentation.resolve();
    this.#presentation = Promise.withResolvers<void>();
    this.#presenting.set(0);
  }

  #open(mode: SecretsDialogMode, draft: SecretsStoreDraft): void {
    this.#discardEditor();
    this.#notice.set(null);
    this.#draft.set(draft);
    this.#dialogMode.set(mode);
  }

  #discardEditor(): void {
    this.#dialogMode.set(null);
    this.#hostsEdit.set(null);
    this.#draft.set(emptyDraft());
    this.#bulkRaw.set("");
    this.#bulkAutoDetect.set(true);
    this.#formError.set(null);
  }

  async #present(operation: () => Promise<void> | undefined): Promise<void> {
    const store = this.#store;
    const lifetime = this.#presentation;
    const pending = operation();
    if (!pending) {
      return;
    }
    this.#presenting.update((count) => count + 1);
    try {
      await Promise.race([pending, lifetime.promise]);
    } catch (error) {
      if (this.#store === store) {
        store.error = formatUiError(error);
        this.#publish();
      }
    } finally {
      if (this.#presentation === lifetime) {
        this.#presenting.update((count) => count - 1);
      }
    }
  }

  async #run(task: (store: SecretsStoreState) => Promise<unknown>): Promise<void> {
    const store = this.#store;
    try {
      const result = task(store);
      this.#publish();
      await result;
    } finally {
      if (this.#store === store) {
        this.#publish();
      }
    }
  }

  #save<Result extends { warningCount?: number }>(
    save: (store: SecretsStoreState) => Promise<Result | null>,
    message: (result: Result) => string,
  ): Promise<void> {
    return this.#run(async (store) => {
      const result = await save(store);
      if (this.#store !== store) {
        return;
      }
      if (!result) {
        this.#formError.set(store.error);
        return;
      }
      const saved = message(result);
      this.#discardEditor();
      this.#notice.set(
        result.warningCount
          ? `${saved} ${t("secretsStore.warnings", { count: String(result.warningCount) })}`
          : saved,
      );
    });
  }

  #submitHosts(): Promise<void> | undefined {
    const target = this.#hostsEdit();
    if (!target || !this.#canEditAllowedHosts() || !this.#hostsEditCurrent() || this.#store.busy) {
      return undefined;
    }
    const allowedHosts = this.#draft().allowedHosts;
    this.#formError.set(null);
    return this.#save(
      (store) => updateSecretsStoreAllowedHosts(store, { ...target, allowedHosts }),
      () => t("secretsStore.savedAllowedHosts", { name: target.name }),
    );
  }

  #submitEntry(): Promise<void> | undefined {
    if (!this.#can("secrets.store.set") || this.#store.busy) {
      return undefined;
    }
    const draft = this.#draft();
    const error = ENV_SECRET_REF_ID_RE.test(draft.name)
      ? validateValue(draft.value, draft.kind)
      : t("secretsStore.badName");
    if (error) {
      this.#formError.set(error);
      return undefined;
    }
    return this.#save(
      (store) => setSecretsStoreEntry(store, draft),
      () =>
        t(draft.kind === "secret" ? "secretsStore.savedProtected" : "secretsStore.savedReadable", {
          name: draft.name,
        }),
    );
  }

  #submitBulk(): Promise<void> | undefined {
    if (!this.#can("secrets.store.set") || this.#store.busy) {
      return undefined;
    }
    const { entries, invalidNames } = this.#bulkParsed();
    const invalid = entries.find((entry) => validateValue(entry.value, entry.kind));
    const error = invalidNames.length
      ? `${t("secretsStore.badName")} ${invalidNames.join(", ")}`
      : !entries.length
        ? t("secretsStore.required")
        : invalid
          ? `${invalid.name}: ${validateValue(invalid.value, invalid.kind)}`
          : null;
    if (error) {
      this.#formError.set(error);
      return undefined;
    }
    return this.#save(
      (store) => bulkSetSecretsStoreEntries(store, entries),
      (result) =>
        t("secretsStore.savedMany", {
          count: String(result.saved),
          protected: String(entries.filter((entry) => entry.kind === "secret").length),
          readable: String(entries.filter((entry) => entry.kind === "env").length),
        }),
    );
  }

  async #remove(entry: SecretStoreEntry): Promise<void> {
    const client = this.#store.client;
    if (
      !client ||
      !this.#can("secrets.store.delete") ||
      !(await this.#dialogs.confirm({
        title: t("secretsStore.confirmDelete", { name: entry.name }),
        message: t("secretsStore.confirmDeleteMessage"),
        confirmLabel: t("common.delete"),
        danger: true,
        destroyRef: this.#destroyRef,
      }))
    ) {
      return;
    }
    this.#notice.set(null);
    if (this.#store.client !== client || !this.#can("secrets.store.delete")) {
      this.#store.error = t("secretsStore.deleteFailed");
      this.#publish();
      return;
    }
    await this.#run(async (store) => {
      const result = await deleteSecretsStoreEntry(store, entry.name);
      if (result && this.#store === store) {
        this.#notice.set(t("secretsStore.deleted", { name: entry.name }));
      }
    });
  }
}

function validateValue(value: string, kind: SecretsStoreDraft["kind"]): string | null {
  if (kind === "secret" && value.length === 0) {
    return t("secretsStore.required");
  }
  return new TextEncoder().encode(value).byteLength > MAX_VALUE_BYTES
    ? t("secretsStore.tooLarge")
    : null;
}
