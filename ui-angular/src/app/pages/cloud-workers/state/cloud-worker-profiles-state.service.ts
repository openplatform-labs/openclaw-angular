import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from "@angular/core";
import type { EnvironmentsListResult } from "@openclaw/gateway-protocol";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { canCallGatewayMethod, canPresentGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  buildCloudWorkerDeletePatch,
  buildCloudWorkerUpsertPatch,
  createCloudWorkerDraft,
  readCloudWorkerProfiles,
  validateCloudWorkerDraft,
  type CloudWorkerProfileDraft,
  type ConfiguredCloudWorkerProfile,
} from "@ui/pages/cloud-workers/cloud-worker-config.ts";
import { createGatewayResource } from "../../../core/adapters/gateway-resource";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { createCloudWorkerConfig } from "./cloud-worker-config-state";
import { createCloudWorkerProfileLink } from "./cloud-worker-profile-link";
import { createMachineClassChoice } from "./machine-class-choice";

export type { CloudWorkerProfileDraft, ConfiguredCloudWorkerProfile };

type ProfileSummary = NonNullable<EnvironmentsListResult["profiles"]>[number];
type ProfileCatalog = {
  profiles: ReadonlyMap<string, ProfileSummary>;
  appliedHash: string | null | undefined;
};
export type CloudWorkerEditor = { kind: "add" } | { kind: "edit"; profileId: string } | null;
export type CloudWorkerProfileStatus = "advertised" | "loading" | "unavailable";

export const CRABBOX_PROVIDER_REFERENCE_URL = "https://crabbox.sh/providers/index.html";
const PROFILE_SAVE_REFUSAL_KEY = "cloud workers: profile save";

registerEnglishCatalog(registerSettingsEnglish);

/** Machine profiles of the cloud workers settings. Provide on the page component. */
@Injectable()
export class CloudWorkerProfilesState {
  readonly #dialogs = inject(DialogService);
  readonly #gateway = inject(APPLICATION_GATEWAY);
  readonly #destroyRef = inject(DestroyRef);

  readonly #editor = signal<CloudWorkerEditor>(null);
  readonly #draft = signal<CloudWorkerProfileDraft>(createCloudWorkerDraft());
  readonly #config = createCloudWorkerConfig({
    reset: () => {
      this.#editor.set(null);
      this.#draft.set(createCloudWorkerDraft());
    },
  });
  readonly #appliedHash = computed(() => this.#config.runtime().configSnapshot?.appliedConfigHash);
  readonly #catalog = createGatewayResource({
    query: this.#appliedHash,
    access: (snapshot) => canCallGatewayMethod(snapshot, "environments.list", "operator.admin"),
    read: async ({ client, query, signal: abort }): Promise<ProfileCatalog> => {
      const result = await client.request<EnvironmentsListResult>(
        "environments.list",
        { projection: "profiles" },
        { signal: abort },
      );
      return {
        profiles: new Map((result.profiles ?? []).map((profile) => [profile.id, profile])),
        appliedHash: query,
      };
    },
    describeError: formatUiError,
  });
  readonly #link = createCloudWorkerProfileLink(
    () => this.#editor() !== null || this.#openEditor(),
  );

  readonly connected = this.#config.page.connected;
  readonly profiles = computed(() => readCloudWorkerProfiles(this.#config.config()));
  /** False until the configuration was read once; `profiles` is empty until then. */
  readonly configLoaded = computed(() => this.#config.config() !== null);
  readonly configLoading = this.#config.loading;
  /** Why the configuration could not be read. Offer retryConfig() while connected. */
  readonly configError = computed(() =>
    this.configLoaded() || this.configLoading() ? null : this.#config.runtime().lastError,
  );
  readonly saving = this.#config.busy;
  readonly saveError = this.#config.saveError;
  readonly saveNotice = this.#config.saveNotice;
  readonly canManage = computed(
    () => this.#config.editable() && !this.#config.runtime().configLoading,
  );
  /** Why profiles cannot be managed, or null when they can. */
  readonly managementNote = computed(() => {
    if (this.#config.canPatch()) {
      return null;
    }
    if (!this.connected()) {
      return t("cloudWorkersPage.reconnectRequired");
    }
    return t(
      canPresentGatewayMethod(this.#config.page.snapshot(), "config.patch", "operator.admin", {
        requireAdvertisement: false,
      })
        ? "cloudWorkersPage.unavailableAccess"
        : "cloudWorkersPage.adminRequired",
    );
  });
  readonly catalogError = computed(() => {
    const { error } = this.#catalog.status();
    return error === null ? null : t("cloudWorkersPage.catalogFailed", { error });
  });

  readonly editor = this.#editor.asReadonly();
  readonly draft = this.#draft.asReadonly();
  /** The setting id of the linked profile field. */
  readonly linkedField = this.#link.target;

  /** The catalog describes the draft only while it matches the applied configuration. */
  readonly #advertised = computed(() => {
    const { configSnapshot: snapshot, configNeedsApply } = this.#config.runtime();
    const catalog = this.#catalog.data();
    const draft = this.#draft();
    const configured = this.profiles().find((profile) => profile.id === draft.id);
    if (
      this.#editor()?.kind !== "edit" ||
      !configured ||
      configNeedsApply ||
      !snapshot?.appliedConfigHash ||
      snapshot.configRevisionHash !== snapshot.appliedConfigHash ||
      catalog?.appliedHash !== snapshot.appliedConfigHash ||
      (["backend", "binary", "setup"] as const).some((key) => draft[key].trim() !== configured[key])
    ) {
      return null;
    }
    return { configured, summary: catalog.profiles.get(draft.id) };
  });
  readonly #systems = computed(() => this.#advertised()?.summary?.operatingSystems ?? []);
  readonly #unlistedTarget = computed(() => {
    const { target } = this.#draft();
    return Boolean(target && !this.#systems().some((system) => system.id === target));
  });
  readonly showOperatingSystem = computed(
    () =>
      this.#systems().length >= 2 ||
      this.#unlistedTarget() ||
      this.linkedField() === "cloudWorkersPage.profile.operatingSystem",
  );
  readonly operatingSystemDisabled = computed(
    () => this.saving() || (this.#systems().length < 2 && !this.#unlistedTarget()),
  );
  readonly operatingSystemOptions = computed(() => {
    const { target } = this.#draft();
    return [
      { value: "", label: t("cloudWorkersPage.fields.providerDefault"), disabled: false },
      ...this.#systems().map((system) => ({
        value: system.id,
        label: `${system.label}${system.disabledReason ? ` — ${system.disabledReason}` : ""}`,
        disabled: Boolean(system.disabledReason),
      })),
      ...(this.#unlistedTarget() ? [{ value: target, label: target, disabled: false }] : []),
    ];
  });
  readonly machineClassChoice = createMachineClassChoice({
    value: () => this.#draft().machineClass,
    options: computed(() => {
      const advertised = this.#advertised();
      const machines = advertised?.summary?.machines ?? [];
      let os = this.#draft().target;
      if (advertised && !os && !advertised.configured.target) {
        const systems = this.#systems();
        os = systems.find((system) => system.default)?.id ?? "";
        const only = machines.find((machine) => machine.os)?.os;
        if (
          systems.length === 0 &&
          only &&
          machines.every((machine) => !machine.os || machine.os === only)
        ) {
          os = only;
        }
      }
      return machines
        .filter((machine) => !machine.os || machine.os === os)
        .map((machine) => ({ value: machine.id, label: machine.label }));
    }),
    scope: () => this.#editor() !== null,
    onChange: (machineClass) => this.patchDraft({ machineClass }),
  });

  constructor() {
    void this.#config.ensureLoaded();
    effect(() => {
      // The linked field waits for the configuration and admin access.
      this.canManage();
      this.#link.follow();
    });
  }

  retryConfig(): void {
    void this.#config.refresh();
  }

  profileStatus(profileId: string): CloudWorkerProfileStatus {
    const catalog = this.#catalog.data();
    if (catalog) {
      return catalog.profiles.has(profileId) ? "advertised" : "unavailable";
    }
    return this.#catalog.status().phase === "loading" ? "loading" : "unavailable";
  }

  profileDescription(profile: ConfiguredCloudWorkerProfile): string {
    const unknown = t("common.unknown");
    if (profile.providerId !== "crabbox") {
      return t("cloudWorkersPage.providerFact", { provider: profile.providerId || unknown });
    }
    const { target } = profile;
    const system = this.#catalog
      .data()
      ?.profiles.get(profile.id)
      ?.operatingSystems?.find((candidate) => candidate.id === target);
    return [
      t("cloudWorkersPage.backendFact", { backend: profile.backend || unknown }),
      t("cloudWorkersPage.classFact", { value: profile.machineClass || unknown }),
      ...(target && target !== "linux"
        ? [t("cloudWorkersPage.operatingSystemFact", { value: system?.label ?? target })]
        : []),
      t("cloudWorkersPage.ttlFact", { value: profile.ttl || unknown }),
      t("cloudWorkersPage.idleFact", { value: profile.idleTimeout || unknown }),
      t("cloudWorkersPage.desktopFact", {
        value: profile.desktop ? t("common.enabled") : t("common.disabled"),
      }),
    ].join(" · ");
  }

  addProfile(): boolean {
    return this.#openEditor();
  }

  /** Opens the editor, or the advanced settings for a profile the editor cannot represent. */
  editProfile(profile: ConfiguredCloudWorkerProfile): boolean {
    return this.#openEditor(profile);
  }

  /** Ignored while saving. */
  closeEditor(): void {
    if (this.saving()) {
      return;
    }
    this.#dismissEditor();
    this.#config.update({ error: null });
  }

  patchDraft(patch: Partial<CloudWorkerProfileDraft>): void {
    this.#draft.update((draft) => ({ ...draft, ...patch }));
    this.#config.update({ error: null });
  }

  selectOperatingSystem(target: string): void {
    if (!this.#systems().find((system) => system.id === target)?.disabledReason) {
      this.patchDraft({ target });
    }
  }

  async saveProfile(): Promise<void> {
    const editor = this.#editor();
    const config = this.#config.config();
    if (!editor || !config || !this.canManage()) {
      return;
    }
    const draft = this.#draft();
    const editingId = editor.kind === "edit" ? editor.profileId : null;
    const existing = Object.fromEntries(
      readCloudWorkerProfiles(config).map((profile) => [profile.id, true]),
    );
    const invalid = validateCloudWorkerDraft(draft, existing, editingId);
    if (invalid) {
      this.#config.update({ error: t(`cloudWorkersPage.errors.${invalid}`) });
      return;
    }
    await this.#config.save({
      build: (base) => buildCloudWorkerUpsertPatch(base, draft, editingId),
      note: `cloud workers: ${editingId ? "update" : "add"} ${editingId ?? draft.id}`,
      refusalKey: PROFILE_SAVE_REFUSAL_KEY,
      failed: () => t("cloudWorkersPage.errors.saveFailed"),
      notStarted: () => t("cloudWorkersPage.errors.profileSaveNotStarted"),
      success: () => {
        this.#dismissEditor();
        return t("cloudWorkersPage.profileSaved");
      },
    });
  }

  async deleteProfile(profile: ConfiguredCloudWorkerProfile): Promise<void> {
    const { client } = this.#gateway.snapshot;
    const { gatewayUrl } = this.#gateway.connection;
    if (
      !this.canManage() ||
      !(await this.#dialogs.confirm({
        title: t("cloudWorkersPage.deleteTitle"),
        message: t("cloudWorkersPage.deleteConfirm", { profile: profile.id }),
        confirmLabel: t("common.delete"),
        danger: true,
        destroyRef: this.#destroyRef,
      }))
    ) {
      return;
    }
    if (
      this.#config.page.capture()?.client !== client ||
      this.#gateway.connection.gatewayUrl !== gatewayUrl ||
      !this.canManage()
    ) {
      this.#config.update({ error: t("cloudWorkersPage.errors.deleteFailed") });
      return;
    }
    await this.#config.save({
      build: (base) => buildCloudWorkerDeletePatch(base, profile.id),
      note: `cloud workers: delete ${profile.id}`,
      failed: () => t("cloudWorkersPage.errors.deleteFailed"),
      notStarted: () =>
        t("cloudWorkersPage.errors.profileDeleteNotStarted", { profile: profile.id }),
      success: () => {
        const editor = this.#editor();
        if (editor?.kind === "edit" && editor.profileId === profile.id) {
          this.#dismissEditor();
        }
        return t("cloudWorkersPage.settingsSaved");
      },
    });
  }

  #openEditor(profile?: ConfiguredCloudWorkerProfile): boolean {
    return untracked(() => {
      if (!this.canManage()) {
        return false;
      }
      if (profile && (profile.providerId !== "crabbox" || !profile.machineClass)) {
        this.#link.openInAdvanced(profile.id);
        return false;
      }
      this.#config.dismissRefusal(PROFILE_SAVE_REFUSAL_KEY);
      this.#editor.set(profile ? { kind: "edit", profileId: profile.id } : { kind: "add" });
      this.#draft.set(createCloudWorkerDraft(profile));
      this.#config.update({ error: null, notice: null });
      return true;
    });
  }

  #dismissEditor(): void {
    this.#config.dismissRefusal(PROFILE_SAVE_REFUSAL_KEY);
    this.#editor.set(null);
    this.#link.dismiss();
  }
}
