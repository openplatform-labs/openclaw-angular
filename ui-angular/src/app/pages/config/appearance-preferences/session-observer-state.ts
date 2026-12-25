import { computed, signal } from "@angular/core";
import { dedupeByKey } from "@openclaw-src/shared/dedupe-by-key.js";
import type { ModelCatalogEntry } from "@ui/api/types.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { formatCompletionRoute } from "@ui/lib/model-runtime-label.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { SessionObserverModelSelection } from "@ui/pages/config/session-observer-settings.ts";
import type { ModelPickerOption } from "../../../shared/model/model-picker";
import type { ConfigPageProps } from "./config-props";

registerEnglishCatalog(registerSettingsEnglish);

const AUTO_VALUE = "__openclaw_observer_auto__";
const DISABLED_VALUE = "";

type ObserverProps = Pick<
  ConfigPageProps,
  | "configLoaded"
  | "loading"
  | "presentationRetired"
  | "sessionObserverDisabled"
  | "sessionObserverEnabled"
  | "sessionObserverModels"
  | "sessionObserverModelsUnavailable"
  | "sessionObserverResolvedModel"
  | "sessionObserverUtilityModel"
  | "setSessionObserverEnabled"
  | "setSessionObserverUtilityModel"
>;

type Edit = { readonly retired: Promise<void> } & (
  | { readonly field: "enabled"; readonly value: boolean }
  | { readonly field: "model"; readonly value: SessionObserverModelSelection }
);

function resolvedModelLabel(status: ObserverProps["sessionObserverResolvedModel"]): string {
  if (!status) {
    return t("configView.sessionObserver.modelNotLoaded");
  }
  if (status.status === "unavailable") {
    return t("configView.sessionObserver.modelUnavailable");
  }
  if (status.status === "disabled") {
    return t("configView.sessionObserver.modelDisabled");
  }
  const route = formatCompletionRoute(status.runtime)?.label;
  return t(
    status.status === "auto"
      ? "configView.sessionObserver.modelAuto"
      : "configView.sessionObserver.modelConfigured",
    { model: route ? `${status.model} · ${route}` : status.model },
  );
}

function catalogOptions(
  models: readonly ModelCatalogEntry[],
  disabled: boolean,
): ModelPickerOption[] {
  const options = models
    .filter((model) => model.available !== false)
    .map((model) => ({
      value: model.id.startsWith(`${model.provider}/`) ? model.id : `${model.provider}/${model.id}`,
      label: model.name || model.id,
      provider: model.provider,
      disabled,
    }));
  return dedupeByKey(options, (option) => option.value).toSorted((a, b) =>
    a.label.localeCompare(b.label),
  );
}

function modelValue(selection: SessionObserverModelSelection): string | undefined {
  return selection.kind === "model"
    ? selection.model
    : selection.kind === "disabled"
      ? DISABLED_VALUE
      : undefined;
}

/**
 * The session observer: shows a change at once, and takes it back when the gateway refuses it. What
 * is still being saved when the page moves on no longer reports here.
 */
export function createSessionObserverState(props: () => ObserverProps) {
  const saving = signal<Edit | null>(null);
  const failed = signal<{ readonly edit: Edit; readonly error: unknown } | null>(null);
  const isCurrent = (edit: Edit) => edit.retired === props().presentationRetired();

  const edit = computed(() => {
    const current = saving();
    return current && isCurrent(current) ? current : null;
  });
  const failure = (field: Edit["field"]) => {
    const current = failed();
    return !edit() && current?.edit.field === field && isCurrent(current.edit)
      ? formatUiError(current.error)
      : null;
  };
  const model = computed(() => {
    const current = edit();
    return current?.field === "model"
      ? modelValue(current.value)
      : props().sessionObserverUtilityModel;
  });
  const modelsUnavailable = computed(
    () =>
      props().sessionObserverModelsUnavailable || props().sessionObserverModels.error !== undefined,
  );
  const blocked = computed(
    () => !props().configLoaded || props().loading || props().sessionObserverDisabled,
  );

  function submit(next: Edit, save: () => Promise<boolean>) {
    if (props().sessionObserverDisabled || edit()) {
      return;
    }
    saving.set(next);
    failed.set(null);
    Promise.race([save(), next.retired]).then(
      () => saving.update((current) => (current === next ? null : current)),
      (error: unknown) => {
        if (saving() === next) {
          saving.set(null);
          failed.set({ edit: next, error });
        }
      },
    );
  }

  return {
    enabled: computed(() => {
      const current = edit();
      return current?.field === "enabled" ? current.value : props().sessionObserverEnabled;
    }),
    saving: computed(() => edit()?.field ?? null),
    enabledFailure: computed(() => failure("enabled")),
    modelFailure: computed(() => failure("model")),
    toggleDisabled: computed(() => blocked() || edit()?.field === "model"),
    modelDisabled: computed(() => blocked() || edit() !== null),
    modelsUnavailable,
    resolvedLabel: computed(() => resolvedModelLabel(props().sessionObserverResolvedModel)),
    value: computed(() => model() ?? AUTO_VALUE),
    options: computed((): ModelPickerOption[] => {
      const value = model();
      const unavailable = modelsUnavailable();
      const catalog = catalogOptions(props().sessionObserverModels.models, unavailable);
      const missing = value && !catalog.some((option) => option.value === value);
      return [
        { value: AUTO_VALUE, label: t("configView.sessionObserver.auto") },
        { value: DISABLED_VALUE, label: t("configView.sessionObserver.disabled") },
        ...(missing ? [{ value, label: value, disabled: unavailable }] : []),
        ...catalog,
      ];
    }),
    setEnabled(value: boolean): void {
      const { presentationRetired, setSessionObserverEnabled } = props();
      submit({ field: "enabled", value, retired: presentationRetired() }, () =>
        setSessionObserverEnabled(value),
      );
    },
    setModel(choice: string): void {
      const { presentationRetired, setSessionObserverUtilityModel } = props();
      const value: SessionObserverModelSelection =
        choice === AUTO_VALUE
          ? { kind: "auto" }
          : choice === DISABLED_VALUE
            ? { kind: "disabled" }
            : { kind: "model", model: choice };
      submit({ field: "model", value, retired: presentationRetired() }, () =>
        setSessionObserverUtilityModel(value),
      );
    },
  };
}
