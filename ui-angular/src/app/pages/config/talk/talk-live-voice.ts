import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from "@angular/core";
import { configSettingId } from "@ui/lib/config-setting-id.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { resolveTalkModelFamilySettings } from "@ui/pages/config/talk-schema.ts";
import { talkProviderStatus, talkProviderStatusLabel } from "@ui/pages/config/talk-status.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ModelPicker, type ModelPickerOption } from "../../../shared/model/model-picker";
import { SelectPicker } from "../../../shared/select/select-picker";
import { SettingsDisclosure } from "../../../shared/settings-kit/settings-disclosure";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSelectRow } from "../../../shared/settings-kit/settings-select-row";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { effectiveLiveValues, findLiveProvider, selectedLiveProvider } from "./talk-catalog";
import { TalkField } from "./talk-field";
import { TalkChoiceRow, TalkInputRow } from "./talk-rows";
import { TALK_SETTINGS } from "./talk-settings";

/** Provider, model and voice of a live call, and how it is tuned. */
@Component({
  selector: "app-talk-live-voice",
  imports: [
    ModelPicker,
    SelectPicker,
    SettingsDisclosure,
    SettingsRow,
    SettingsSection,
    SettingsSelectRow,
    SettingsStatus,
    TalkChoiceRow,
    TalkField,
    TalkInputRow,
    TranslatePipe,
  ],
  templateUrl: "./talk-live-voice.html",
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TalkLiveVoice {
  protected readonly talk = inject(TALK_SETTINGS);
  protected readonly customValue = "\0custom";
  /** The line that the route takes once the catalog is there. */
  protected readonly keptLine = "\u00a0";
  protected readonly settings = {
    provider: configSettingId(["talk", "realtime", "provider"]),
    model: configSettingId(["talk", "realtime", "model"]),
    voice: configSettingId(["talk", "realtime", "speakerVoice"]),
  };

  protected readonly providers = computed(() => {
    const catalog = this.talk.catalog();
    return catalog.kind === "ready" ? catalog.providers : [];
  });
  /** The configured provider, if the catalog has it. */
  protected readonly listedProvider = computed(() =>
    findLiveProvider(this.providers(), this.talk.selection().provider),
  );
  /** The configured provider, or the one that the gateway takes on its own. */
  protected readonly provider = computed(() =>
    selectedLiveProvider(this.talk.catalog(), this.talk.selection()),
  );
  private readonly effective = computed(() =>
    effectiveLiveValues(this.talk.selection(), this.provider()),
  );
  protected readonly model = computed(() => this.effective().model);

  private readonly editingProvider = linkedSignal({
    source: this.talk.scope,
    computation: () => false,
  });
  /** The name of the provider is in a field of its own, because the list does not have it. */
  protected readonly typedProvider = computed(
    () =>
      this.editingProvider() || Boolean(this.talk.selection().provider && !this.listedProvider()),
  );
  protected readonly providerOptions = computed(() => {
    const catalog = this.talk.catalog();
    if (catalog.kind !== "ready") return [];
    const active = findLiveProvider(catalog.providers, catalog.activeProvider)?.label;
    return [
      {
        value: "",
        label: active
          ? t("talkPage.provider.autoNamed", { provider: active })
          : t("talkPage.provider.auto"),
      },
      ...catalog.providers.map((provider) => ({
        value: provider.id,
        label: provider.label,
        description: talkProviderStatusLabel(talkProviderStatus(catalog, provider)),
      })),
      { value: this.customValue, label: t("talkPage.provider.custom") },
    ];
  });
  /** How the gateway signs in, and with which model. */
  protected readonly route = computed(() => {
    const provider = this.provider();
    if (!provider?.authRoute) return this.keptLine;
    const label = t(
      provider.authRoute === "api-key"
        ? "talkPage.provider.routeApiKey"
        : "talkPage.provider.routeSignIn",
    );
    const model = this.model() ?? provider.defaultModel;
    return model ? `${label} · ${model}` : label;
  });

  protected readonly modelOptions = computed((): ModelPickerOption[] => {
    const provider = this.provider();
    if (!provider) return [];
    const { defaultModel, models } = provider;
    const known = models?.length ? models : defaultModel ? [defaultModel] : [];
    const model = this.model();
    return [
      {
        value: "",
        label: defaultModel
          ? t("talkPage.model.defaultNamed", { model: defaultModel })
          : t("talkPage.model.default"),
      },
      ...(model && !known.includes(model) ? [...known, model] : known).map((name) => ({
        value: name,
        label: name,
      })),
    ].map((option) => ({ ...option, provider: provider.id }));
  });
  protected readonly family = computed(() =>
    resolveTalkModelFamilySettings(this.provider(), this.model()),
  );

  protected readonly voices = computed(() => {
    const provider = this.provider();
    const { model, speakerVoice: selected } = this.effective();
    const pending = this.talk.modelDefaultPending();
    const listed = provider?.voicesByModel?.[(pending ? provider.defaultModel : model) ?? ""];
    // A route that the gateway chose itself has voices of its own.
    const activeRoute =
      !pending &&
      (model === null || (this.family()?.unlistedModelVoices === "active" && listed === undefined));
    const names = activeRoute
      ? (provider?.activeVoices ?? provider?.voices ?? [])
      : (listed ?? provider?.voices ?? []);
    const unlisted = selected !== null && !names.includes(selected);
    const unsupported =
      activeRoute && provider?.activeVoiceSelectionPolicy === "allowlist-default" && unlisted;
    return {
      selected,
      names,
      unsupported,
      options: [
        { value: "", label: t("talkPage.voice.default") },
        ...names.map((name) => ({ value: name, label: name })),
        ...(unlisted
          ? [
              {
                value: selected,
                label: unsupported ? `${selected} (${t("talkPage.voice.unsupported")})` : selected,
              },
            ]
          : []),
      ],
    };
  });

  protected chooseProvider(value: string): void {
    this.editingProvider.set(value === this.customValue);
    if (value !== this.customValue) this.talk.changeProvider(value || null);
  }

  protected typeProvider(typed: string): void {
    this.editingProvider.set(false);
    this.talk.changeProvider(typed.trim() || null);
  }
}
