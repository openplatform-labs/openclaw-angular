import { computed, signal, untracked } from "@angular/core";
import type { SessionMoveTarget } from "@openclaw/gateway-protocol";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { registerSessionOrganizationEnglish } from "@ui/i18n/locales/en-session-organization.ts";
import { registerSessionPlacementEnglish } from "@ui/i18n/locales/en-session-placement.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { machineShapeText } from "@ui/pages/new-session/cloud-target.ts";
import type { DevicePlacementOption } from "@ui/pages/new-session/device-placement.ts";
import type { DraftCloudProfile } from "@ui/pages/new-session/discovery.ts";
import { DraftCloudMachineState } from "@ui/pages/new-session/draft-cloud-machine-state.ts";

registerSessionOrganizationEnglish();
registerNewSessionSetupEnglish();
registerSessionPlacementEnglish();

/** Rows a group shows before "Show more". */
const PREVIEW_ROWS = 4;

export type SessionPlacementCatalog = {
  profiles: readonly DraftCloudProfile[];
  devices: readonly DevicePlacementOption[];
};

export type SessionPlacementSource = {
  label: string;
  target?: SessionMoveTarget;
  providerId?: string;
};

export type SessionPlacementChoiceOptions = {
  mode: "dispatch" | "move" | "restart";
  sessionLabel: string;
  activeRun: boolean;
  source?: SessionPlacementSource;
  repositoryOnly?: boolean;
  allowMachineOverrides?: boolean;
  gatewayDisabledReason?: string;
  deviceDisabledReason?: string;
  profileDisabledReason?: (profile: DraftCloudProfile) => string | undefined;
  loadCatalog: () => Promise<SessionPlacementCatalog>;
};

export type PlacementDestination = {
  key: string;
  label: string;
  subtitle?: string;
  /** Why the destination is blocked, then what is known about it. May be empty. */
  support: string;
  disabledReason?: string;
  target: SessionMoveTarget;
  /** Set for a cloud profile. */
  profile?: DraftCloudProfile;
};

export type PlacementMachineSetting = {
  kind: "os" | "machine";
  label: string;
  selectedId: string;
  /** With a single choice there is nothing to change; show it as text. */
  choices: readonly { id: string; label: string; details?: string; disabled: boolean }[];
};

type CatalogState =
  | { status: "loading" }
  | { status: "failed"; error: unknown }
  | { status: "ready"; catalog: SessionPlacementCatalog; machines: DraftCloudMachineState };

const EMPTY_CATALOG: SessionPlacementCatalog = { profiles: [], devices: [] };

function targetKey(target: SessionMoveTarget | null | undefined): string {
  switch (target?.kind) {
    case undefined:
      return "";
    case "gateway":
      return "gateway";
    case "profile":
      return `cloud:${target.profileId}`;
    case "device":
      return `device:${target.deviceId}`;
  }
}

function destination(
  row: Omit<PlacementDestination, "support"> & { facts?: readonly string[] },
): PlacementDestination {
  const { facts = [], ...shown } = row;
  const support = new Set([row.disabledReason, ...facts].filter(Boolean));
  return { ...shown, support: [...support].join(" · ") };
}

function sortDestinations(rows: PlacementDestination[]): PlacementDestination[] {
  return rows.toSorted(
    (left, right) =>
      Number(Boolean(left.disabledReason)) - Number(Boolean(right.disabledReason)) ||
      left.label.localeCompare(right.label) ||
      left.key.localeCompare(right.key),
  );
}

/** Starts from the machine the session runs on, as far as the catalog still offers it. */
function machinesFrom(
  { profiles }: SessionPlacementCatalog,
  source: SessionMoveTarget | undefined,
): DraftCloudMachineState {
  const machines = new DraftCloudMachineState();
  const profile =
    source?.kind === "profile"
      ? profiles.find((entry) => entry.id === source.profileId)
      : undefined;
  if (source?.kind !== "profile" || !profile) {
    return machines;
  }
  const systems = profile.operatingSystems?.filter((os) => !os.disabledReason);
  const os =
    systems?.find((entry) => entry.id === source.os) ??
    systems?.find((entry) => entry.default) ??
    systems?.[0];
  if (os) {
    machines.selectOs(profile.id, os.id, profiles);
  }
  if (source.machineClass) {
    machines.select(profile.id, source.machineClass, profiles);
  }
  return machines;
}

/** A labelled part of the destination list that starts out shortened. */
export class PlacementDestinationGroup {
  readonly #expanded = signal(false);
  readonly #retainedKey = signal("");

  readonly expanded = this.#expanded.asReadonly();
  readonly label = computed(() => this.readLabel());
  readonly canExpand = computed(() => this.rows().length > PREVIEW_ROWS);
  /** The rows to show. A row chosen from the full list stays in the short one. */
  readonly visibleRows = computed(() => {
    const rows = this.rows();
    if (this.#expanded()) {
      return rows;
    }
    const first = rows.slice(0, PREVIEW_ROWS);
    const retained = rows.find((row) => row.key === this.#retainedKey());
    return retained && !first.includes(retained)
      ? [...first.slice(0, PREVIEW_ROWS - 1), retained]
      : first;
  });

  constructor(
    readonly kind: "devices" | "servers",
    private readonly readLabel: () => string,
    readonly rows: () => readonly PlacementDestination[],
    private readonly selectedKey: () => string,
  ) {}

  toggle(): void {
    untracked(() => {
      const selectedKey = this.selectedKey();
      if (this.#expanded() && this.rows().some((row) => row.key === selectedKey)) {
        this.#retainedKey.set(selectedKey);
      }
      this.#expanded.update((expanded) => !expanded);
    });
  }

  retain(key: string): void {
    this.#retainedKey.set(key);
    this.#expanded.set(false);
  }
}

/** State of the dialog that asks where a session should run. It holds no markup. */
export class SessionPlacementChoice {
  readonly mode: SessionPlacementChoiceOptions["mode"];
  readonly #options: SessionPlacementChoiceOptions;
  readonly #finish: (target: SessionMoveTarget | null) => void;
  readonly #catalog = signal<CatalogState>({ status: "loading" });
  readonly #selected = signal<SessionMoveTarget | null>(null);
  /** Rises when the machine state, which is not a signal, changes. */
  readonly #machineRevision = signal(0);
  #closed = false;

  readonly status = computed(() => this.#catalog().status);
  /** Why the destinations could not be read, or null. Offer retry() with it. */
  readonly error = computed(() => {
    const state = this.#catalog();
    return state.status === "failed"
      ? formatUiError(state.error, t("sessionsView.moveSessionCatalogFailed"))
      : null;
  });
  readonly title = computed(() => t(`sessionsView.${this.mode}SessionTitle`));
  readonly description = computed(() =>
    t(`sessionsView.${this.mode}SessionDescription`, { session: this.#options.sessionLabel }),
  );
  readonly submitLabel = computed(() => t(`sessionsView.${this.mode}SessionAction`));
  /** What the change does to the session. Announce it as an alert when `warning` is true. */
  readonly notice = computed(() => {
    const { activeRun, repositoryOnly } = this.#options;
    const key = {
      restart: "restartSessionWarning",
      dispatch: repositoryOnly ? "dispatchSessionNotice" : "dispatchLocalSessionNotice",
      move: activeRun ? "moveSessionActiveRunWarning" : "moveSessionNoReplayWarning",
    }[this.mode];
    return {
      text: t(`sessionsView.${key}`),
      warning: this.mode === "restart" || (this.mode !== "dispatch" && activeRun),
    };
  });

  /** Where the session runs now, or null when that is not known. */
  readonly source = computed(() => {
    const { source } = this.#options;
    const target = source?.target;
    const device =
      target?.kind === "device"
        ? this.#catalogContent().devices.find(({ deviceId }) => deviceId === target.deviceId)
        : undefined;
    const label = device?.label ?? source?.label;
    return label
      ? { label, kind: target?.kind ?? ("gateway" as const), providerId: source?.providerId }
      : null;
  });

  readonly selectedKey = computed(() => targetKey(this.#selected()));
  readonly devices = new PlacementDestinationGroup(
    "devices",
    () => t("newSession.yourDevices"),
    computed(() => this.#deviceRows()),
    this.selectedKey,
  );
  readonly servers = new PlacementDestinationGroup(
    "servers",
    () => t("sessionsView.moveServerCloud"),
    computed(() => this.#serverRows()),
    this.selectedKey,
  );
  readonly #rows = computed(() => [...this.devices.rows(), ...this.servers.rows()]);
  /** The row that takes focus first. */
  readonly focusKey = computed(
    () => this.selectedKey() || this.#rows().find((row) => !row.disabledReason)?.key,
  );

  /** Operating system and size of the selected cloud profile; empty for other destinations. */
  readonly machineSettings = computed((): readonly PlacementMachineSetting[] => {
    this.#machineRevision();
    const state = this.#catalog();
    const profile = this.#rows().find((row) => row.key === this.selectedKey())?.profile;
    if (state.status !== "ready" || !profile || this.#options.allowMachineOverrides === false) {
      return [];
    }
    const { machines, catalog } = state;
    const selection = machines.selection(profile.id, catalog.profiles);
    const systems: PlacementMachineSetting = {
      kind: "os",
      label: t("newSession.operatingSystem"),
      selectedId: selection.os,
      choices: (profile.operatingSystems ?? []).map(({ id, label, disabledReason }) => ({
        id,
        label,
        details: disabledReason,
        disabled: Boolean(disabledReason),
      })),
    };
    const sizes: PlacementMachineSetting = {
      kind: "machine",
      label: t("newSession.machine"),
      selectedId: selection.machineClass,
      choices: machines.machines(profile).map((machine) => ({
        id: machine.id,
        label: machine.label,
        details: machineShapeText(machine),
        disabled: false,
      })),
    };
    return [
      ...(systems.choices.length > 1 ? [systems] : []),
      ...(sizes.choices.length > 0 ? [sizes] : []),
    ];
  });

  readonly #target = computed((): SessionMoveTarget | null => {
    this.#machineRevision();
    const target = this.#selected();
    const state = this.#catalog();
    if (
      target?.kind !== "profile" ||
      state.status !== "ready" ||
      this.#options.allowMachineOverrides === false
    ) {
      return target;
    }
    const { machineClass, os } = state.machines.selection(target.profileId, state.catalog.profiles);
    return { ...target, ...(machineClass ? { machineClass } : {}), ...(os ? { os } : {}) };
  });
  readonly #unchanged = computed(() => {
    const target = this.#target();
    const source = this.#options.source?.target;
    if (!source || !target || targetKey(source) !== targetKey(target)) {
      return false;
    }
    return (
      target.kind !== "profile" ||
      source.kind !== "profile" ||
      (target.machineClass === source.machineClass && target.os === source.os)
    );
  });
  readonly canSubmit = computed(
    () =>
      this.#selected() !== null &&
      !this.#unchanged() &&
      this.#rows().some((row) => row.key === this.selectedKey() && !row.disabledReason),
  );

  constructor(
    options: SessionPlacementChoiceOptions,
    finish: (target: SessionMoveTarget | null) => void,
  ) {
    this.mode = options.mode;
    this.#options = options;
    this.#finish = finish;
    void this.#load();
  }

  retry(): void {
    if (untracked(this.status) === "failed") {
      void this.#load();
    }
  }

  /** For a click: the group goes back to its short list, which keeps the chosen row. */
  select(key: string): void {
    this.#choose(key)?.retain(key);
  }

  /** For the arrow keys: an expanded group stays open. */
  selectAdjacent(key: string): void {
    this.#choose(key);
  }

  #choose(key: string): PlacementDestinationGroup | undefined {
    const group = [this.devices, this.servers].find(({ rows }) =>
      untracked(rows).some((row) => row.key === key && !row.disabledReason),
    );
    const row = group && untracked(group.rows).find((entry) => entry.key === key);
    if (row) {
      this.#selected.set(row.target);
    }
    return group;
  }

  selectMachineSetting(kind: PlacementMachineSetting["kind"], id: string): void {
    const state = untracked(this.#catalog);
    const target = untracked(this.#selected);
    if (state.status !== "ready" || target?.kind !== "profile") {
      return;
    }
    const { machines, catalog } = state;
    machines[kind === "os" ? "selectOs" : "select"](
      target.profileId,
      id,
      catalog.profiles,
      false,
      () => this.#machineRevision.update((revision) => revision + 1),
    );
  }

  submit(): void {
    if (untracked(this.canSubmit)) {
      this.#finish(untracked(this.#target));
    }
  }

  cancel(): void {
    this.#finish(null);
  }

  /** The dialog is gone: a catalog that is still on its way is ignored. */
  close(): void {
    this.#closed = true;
  }

  async #load(): Promise<void> {
    this.#catalog.set({ status: "loading" });
    let next: CatalogState;
    try {
      const catalog = await this.#options.loadCatalog();
      const machines = machinesFrom(catalog, this.#options.source?.target);
      next = { status: "ready", catalog, machines };
    } catch (error) {
      next = { status: "failed", error };
    }
    if (!this.#closed) {
      this.#catalog.set(next);
    }
  }

  #catalogContent(): SessionPlacementCatalog {
    const state = this.#catalog();
    return state.status === "ready" ? state.catalog : EMPTY_CATALOG;
  }

  #deviceRows(): PlacementDestination[] {
    return sortDestinations(
      this.#catalogContent().devices.map((device) =>
        destination({
          key: `device:${device.deviceId}`,
          label: device.label,
          subtitle: device.subtitle,
          facts: device.facts,
          disabledReason:
            this.#options.deviceDisabledReason ??
            device.disabledReason ??
            (device.selectable ? undefined : t("newSession.deviceUnavailable")),
          target: { kind: "device", deviceId: device.deviceId },
        }),
      ),
    );
  }

  #serverRows(): PlacementDestination[] {
    if (this.#catalog().status !== "ready") {
      return [];
    }
    const profiles = this.#catalogContent().profiles.map((profile) =>
      destination({
        key: `cloud:${profile.id}`,
        label: profile.id,
        profile,
        target: { kind: "profile", profileId: profile.id },
        disabledReason: this.#options.profileDisabledReason?.(profile),
        facts: [
          profile.trust === "disposable"
            ? t("newSession.environmentDisposable")
            : profile.trust === "persistent"
              ? t("newSession.environmentPersistent")
              : "",
          profile.inference === "worker" ? t("sessionsView.inferenceWorker") : "",
        ],
      }),
    );
    const gateway = destination({
      key: "gateway",
      label: t("newSession.gateway"),
      target: { kind: "gateway" },
      disabledReason: this.#options.gatewayDisabledReason,
    });
    return sortDestinations(this.mode === "dispatch" ? profiles : [gateway, ...profiles]);
  }
}
