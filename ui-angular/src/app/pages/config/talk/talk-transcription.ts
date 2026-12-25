import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from "@angular/core";
import { pathForPluginSettings } from "@ui/app-route-paths.ts";
import { providerDisplayLabel } from "@ui/components/provider-icon-data.ts";
import { configSettingId } from "@ui/lib/config-setting-id.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { navigateToModelProvider } from "@ui/pages/model-providers/navigation.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { ModelPicker, type ModelPickerOption } from "../../../shared/model/model-picker";
import { SelectPicker } from "../../../shared/select/select-picker";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import { configText, configValue, TalkInputRow } from "./talk-rows";
import { TALK_SETTINGS } from "./talk-settings";
import {
  canonicalChoice,
  loadedTranscription,
  preferredProvider,
  providerCapability,
  splitModelRef,
  transcriptionCatalog,
  type TranscriptionOption,
  transcriptionOptions,
  type TranscriptionRoute,
  transcriptionRoute,
  voiceNoteModels,
} from "./transcription-options";

/** What turns speech into text: in a call (`callRows`), and in voice notes (`voiceNotes`). */
@Component({
  selector: "app-talk-transcription",
  imports: [
    Button,
    ModelPicker,
    SelectPicker,
    SettingsRow,
    SettingsSection,
    SettingsStatus,
    TalkInputRow,
    TranslatePipe,
  ],
  templateUrl: "./talk-transcription.html",
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TalkTranscription {
  readonly callRows = input(false, { transform: flag });
  readonly voiceNotes = input(false, { transform: flag });

  protected readonly talk = inject(TALK_SETTINGS);
  private readonly catalog = computed(() => transcriptionCatalog(this.talk.catalog()));
  protected readonly loaded = computed(() => loadedTranscription(this.catalog()));

  protected readonly path = ["talk", "transcription", "provider"];
  protected readonly setting = configSettingId(this.path);
  protected readonly setupLabels = {
    retry: "talkPage.transcription.retrySetup",
    models: "talkPage.transcription.openModels",
    plugins: "talkPage.transcription.openPlugins",
  } as const;
  /** The name that the gateway works with now, whatever the form says. */
  private readonly committed = computed(() =>
    configText(configValue(this.talk.storedConfig(), this.path)).trim(),
  );
  protected readonly options = computed(() =>
    transcriptionOptions(
      this.loaded(),
      configText(configValue(this.talk.config(), this.path)).trim(),
      this.committed(),
      { capabilities: this.talk.streaming.capabilities(), failed: this.talk.streaming.failed() },
    ),
  );
  protected readonly selected = computed(() => this.options()[0]!);
  protected readonly setup = computed(
    () => this.selected().setup ?? (this.talk.streaming.retrying() ? "retry" : undefined),
  );
  protected readonly route = computed(() =>
    transcriptionRoute(
      this.catalog(),
      this.voiceNotesProvider()?.id ??
        splitModelRef(this.voiceNoteModels().preferred ?? "")?.provider,
    ),
  );

  protected readonly voiceNoteModels = computed(() => voiceNoteModels(this.talk.config()));
  protected readonly voiceNotesProvider = computed(() =>
    preferredProvider(this.catalog(), this.voiceNoteModels().preferred),
  );
  /** What is missing before voice notes can be read. */
  protected readonly voiceNotesSetup = computed(() => {
    const provider = this.voiceNotesProvider();
    if (!provider || provider.configured) return undefined;
    const capabilities = this.talk.media.capabilities();
    if (!capabilities) return this.talk.media.failed() ? "retry" : "loading";
    const capability = providerCapability(capabilities, provider.id);
    if (capability?.quickApiKeySetup) return "key";
    return capability?.loginOptions?.length &&
      provider.authRoute !== "api-key" &&
      !provider.apiKeyRequired
      ? "login"
      : "external";
  });
  protected readonly voiceNotesAction = computed((): "models" | "retry" | undefined => {
    if (this.talk.media.retrying()) return "retry";
    const setup = this.voiceNotesSetup();
    if (setup === "retry") return "retry";
    return setup === "key" || setup === "login" ? "models" : undefined;
  });
  protected readonly voiceNotesLabels = {
    retry: "talkPage.transcription.retryVoiceNotes",
    models: "talkPage.transcription.openModels",
  } as const;
  /** A model that was typed and cannot be one. */
  protected readonly rejectedModel = linkedSignal<unknown, string | null>({
    source: this.talk.scope,
    computation: () => null,
  });
  protected readonly voiceNotesText = computed(() => {
    const rejected = this.rejectedModel();
    if (rejected !== null) {
      return t("talkPage.transcription.invalidModel", { value: rejected });
    }
    const provider = providerDisplayLabel(this.voiceNotesProvider()?.id ?? "");
    switch (this.voiceNotesSetup()) {
      case "loading":
        return t("talkPage.transcription.checkingSetup");
      case "retry":
        return t("talkPage.transcription.setupFailed");
      case "key":
        return t("talkPage.transcription.providerNotReadyDescription", { provider });
      case "login":
        return t("talkPage.transcription.providerSignIn", { provider });
      case "external":
        return t("talkPage.transcription.providerKeyOutsideModels", { provider });
      default:
        return null;
    }
  });
  protected readonly models = computed((): ModelPickerOption[] => {
    const { entries, preferred } = this.voiceNoteModels();
    const options: ModelPickerOption[] = [
      { value: "", label: t("talkPage.transcription.automatic") },
      ...entries.map(({ provider, model }) => ({
        value: `${provider}/${model}`,
        label: model,
        provider,
      })),
    ];
    if (preferred && !options.some(({ value }) => value === preferred)) {
      options.push({ value: preferred, label: preferred });
    }
    return options;
  });

  /** Keeps the name that is stored for a provider, as long as it stands for the same one. */
  protected chooseProvider(value: string): void {
    if (value && value === this.selected().value) return;
    const catalog = this.loaded();
    const committed = this.committed();
    const selectionId = this.options().find((option) => option.value === value)?.selectionId;
    if (value && canonicalChoice(catalog, committed, committed) === value) {
      this.talk.write(this.path, committed);
    } else if (value && selectionId && canonicalChoice(catalog, selectionId) === value) {
      this.talk.write(this.path, selectionId);
    } else {
      this.talk.write(this.path, value);
    }
  }

  protected setUp({ setup, setupProvider, value }: TranscriptionOption): void {
    const { context, streaming } = this.talk;
    if (streaming.retrying()) return;
    if (setup === "retry") {
      this.talk.retrySetup("streaming");
    } else if (setup === "models") {
      const keyOwner = this.loaded()?.keyOwnerAgentId ?? null;
      navigateToModelProvider(context, keyOwner, setupProvider ?? value, { connect: true });
    } else {
      context.navigate("plugin-settings");
    }
  }

  protected openRoute(link: NonNullable<TranscriptionRoute["link"]>): void {
    const { context } = this.talk;
    if (link === "voice-model") {
      context.navigate("ai-agents", { search: "?section=agents" });
    } else {
      context.navigate("plugin-settings", {
        pathname: pathForPluginSettings("voice-call", context.basePath),
        search: "",
        hash: "#configuration",
      });
    }
  }

  protected setUpVoiceNotes(action: "models" | "retry"): void {
    if (this.talk.media.retrying()) return;
    if (action === "retry") {
      this.talk.retrySetup("media");
      return;
    }
    const provider = this.voiceNotesProvider();
    if (!provider) return;
    const mediaOwner = this.loaded()?.mediaOwnerAgentId ?? null;
    navigateToModelProvider(this.talk.context, mediaOwner, provider.id, { connect: true });
  }

  protected chooseModel(typed: string): void {
    const ref = typed.trim();
    this.rejectedModel.set(this.saveModel(ref) ? null : ref);
  }

  private saveModel(ref: string): boolean {
    const { runtimeConfig } = this.talk.context;
    const preferred = ["tools", "media", "audio", "preferredModel"];
    if (!ref) {
      runtimeConfig.removeFormValue(preferred);
      return true;
    }
    const parsed = splitModelRef(ref);
    if (!parsed) return false;
    const { count, entries } = voiceNoteModels(
      runtimeConfig.state.configForm ?? this.talk.config(),
    );
    const known = entries.some(
      ({ provider, model }) => provider === parsed.provider && model === parsed.model,
    );
    if (!known) {
      runtimeConfig.patchForm(["tools", "media", "models", count], {
        ...parsed,
        capabilities: ["audio"],
      });
    }
    runtimeConfig.patchForm(preferred, ref);
    return true;
  }
}
