import { computed, DestroyRef, inject, Injectable, signal } from "@angular/core";
import { isRecord } from "@openclaw/normalization-core/record-coerce";
import type { ConfigSettingPath } from "@ui/lib/config-setting-id.ts";
import {
  currentConfigObject,
  resolveEditableSnapshotConfig,
} from "@ui/lib/config/config-state-model.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { resolveLabFeatureState, type LabFeature } from "@ui/pages/labs/labs-feature-state.ts";
import {
  LAB_FEATURES,
  labFeatureMergePatch,
  labFeatureResetPatch,
} from "@ui/pages/labs/labs-registry.ts";
import { createGatewayPage } from "../../core/adapters/gateway-page";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { storeSignal } from "../../core/state/store-signal";

type Save = { readonly settingId: string; readonly value: boolean | string };

export type LabRow = {
  readonly feature: LabFeature;
  readonly setting: ConfigSettingPath;
  readonly checked: boolean;
  readonly saving: boolean;
  readonly disabled: boolean;
};

const PREDICTION_MODEL = "predictionModel";
const PREDICTION_MODELS = ["utility", "conversation", "default"] as const;
export type PredictionModel = (typeof PREDICTION_MODELS)[number];

/** Experimental settings of the gateway: one change at a time, shown at once and taken back on failure. */
@Injectable()
export class LabsPageStore {
  readonly #context = inject(APPLICATION_CONTEXT);
  readonly #runtimeConfig = this.#context.runtimeConfig;
  readonly #state = storeSignal(this.#runtimeConfig, () => this.#runtimeConfig.state);
  /** The change the gateway is still working on. No other one starts before it ends. */
  readonly #admitted = signal<Save | null>(null);
  /** The same change while its value stands in for the stored one. */
  readonly #expected = signal<Save | null>(null);
  readonly #failure = signal<unknown>(null);
  readonly #page = createGatewayPage({
    invalidateRequests: () => {
      this.#admitted.set(null);
      this.#expected.set(null);
      this.#failure.set(null);
    },
  });

  readonly #config = computed(() => resolveEditableSnapshotConfig(this.#state().configSnapshot));
  readonly #available = computed(() => {
    const { connected, configSnapshot, configLoading } = this.#state();
    return Boolean(connected && configSnapshot?.hash && !configLoading);
  });

  /** Why the last change was not saved, unless the configuration has already said so elsewhere. */
  readonly failure = this.#failure.asReadonly();
  readonly loading = computed(() => this.#state().configLoading);
  /** No configuration has arrived yet, so no switch has a value to show. */
  readonly firstLoad = computed(() => this.loading() && this.#config() === null);
  readonly canRefresh = computed(() => this.#state().connected && !this.loading());

  /** False while the page cannot tell whether the user has opted in to decision assistance. */
  readonly decisionPreferenceKnown = computed(() => {
    const state = this.#state();
    return (
      state.connected &&
      !state.configLoading &&
      (!state.lastError || state.configAutoSaveStatus === "rejected") &&
      state.configSnapshot?.valid !== false &&
      currentConfigObject(state) !== null &&
      this.#config() !== null
    );
  });
  readonly decisionOptedIn = computed(() => {
    const feature = LAB_FEATURES.find(({ id }) => id === "decisionAssistance");
    return feature !== undefined && resolveLabFeatureState(this.#config(), feature).enabled;
  });

  readonly rows = computed((): LabRow[] => {
    const config = this.#config();
    const saving = this.#admitted()?.settingId ?? this.#expected()?.settingId ?? null;
    const expected = this.#expected();
    return LAB_FEATURES.map((feature) => ({
      feature,
      // SAFETY: the registry names a path of the configuration.
      setting: feature.configPath.join(".") as ConfigSettingPath,
      checked:
        expected?.settingId === feature.id && typeof expected.value === "boolean"
          ? expected.value
          : resolveLabFeatureState(config, feature).enabled,
      saving: saving === feature.id,
      disabled: !this.#available() || (saving !== null && saving !== feature.id),
    }));
  });

  readonly predictionModel = computed((): PredictionModel => {
    const expected = this.#expected();
    const gateway = this.#config()?.["gateway"];
    const controlUi = isRecord(gateway) ? gateway["controlUi"] : undefined;
    const experimental = isRecord(controlUi) ? controlUi["experimental"] : undefined;
    const prediction = isRecord(experimental) ? experimental["composerPredictions"] : undefined;
    const value =
      expected?.settingId === PREDICTION_MODEL
        ? expected.value
        : isRecord(prediction)
          ? prediction["model"]
          : undefined;
    return PREDICTION_MODELS.find((model) => model === value) ?? "utility";
  });
  readonly predictionModelSaving = computed(() => this.#admitted()?.settingId === PREDICTION_MODEL);
  readonly predictionModelDisabled = computed(
    () => !this.#available() || (this.#admitted() !== null && !this.predictionModelSaving()),
  );

  constructor() {
    this.load();
    const { router } = this.#context;
    const stop = router.subscribe(({ pendingMatches, matches }) => {
      if ((pendingMatches[0] ?? matches[0])?.routeId !== "labs") this.#expected.set(null);
    });
    inject(DestroyRef).onDestroy(() => {
      stop();
      this.#expected.set(null);
    });
  }

  load(): void {
    void this.#runtimeConfig.ensureLoaded().catch(() => undefined);
  }

  refresh(): void {
    void this.#runtimeConfig.refresh().catch(() => undefined);
  }

  setEnabled(feature: LabFeature, enabled: boolean): void {
    const config = this.#config();
    const { defaultEnabled } = resolveLabFeatureState(config, feature);
    const reset = enabled === defaultEnabled ? labFeatureResetPatch(config, feature) : null;
    void this.#update(
      { settingId: feature.id, value: enabled },
      reset ?? labFeatureMergePatch(feature, enabled),
    );
  }

  setPredictionModel(model: PredictionModel): void {
    if (model === this.predictionModel()) return;
    void this.#update(
      { settingId: PREDICTION_MODEL, value: model },
      { gateway: { controlUi: { experimental: { composerPredictions: { model } } } } },
    );
  }

  async #update(save: Save, raw: Record<string, unknown>): Promise<void> {
    const scope = this.#page.capture();
    if (!scope || !this.#available() || this.#admitted() !== null) return;
    if (save.settingId === "decisionAssistance" && !this.decisionPreferenceKnown()) return;
    this.#admitted.set(save);
    this.#expected.set(save);
    this.#failure.set(null);
    /** A change that the page has left behind reports nothing here. */
    const fail = (error: unknown) => {
      if (this.#page.isCurrent(scope) && this.#expected() === save) this.#failure.set(error);
    };
    try {
      let reported = false;
      const saved = await this.#runtimeConfig.patch(
        { raw, note: `labs: update ${save.settingId}` },
        () => {
          reported = true;
        },
      );
      if (!saved && !reported) {
        fail(new Error(this.#runtimeConfig.state.lastError ?? t("labsPage.saveFailed")));
      }
    } catch (error) {
      fail(error);
    } finally {
      this.#admitted.update((current) => (current === save ? null : current));
      this.#expected.update((current) => (current === save ? null : current));
    }
  }
}
