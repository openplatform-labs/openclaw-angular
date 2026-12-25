import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { asOptionalRecord } from "@openclaw/normalization-core/record-coerce";
import { configSettingId } from "@ui/lib/config-setting-id.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { talkProviderStatus, talkProviderStatusLabel } from "@ui/pages/config/talk-status.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import {
  SettingsPickerRow,
  type SettingsPickerOption,
} from "../../../shared/settings-kit/settings-select-row";
import { TalkField } from "./talk-field";
import { configText, configValue, TalkChoiceRow, TalkInputRow } from "./talk-rows";
import { TALK_SETTINGS } from "./talk-settings";

/** A command on the computer of the gateway that speaks. */
const COMMAND_PROVIDER = "tts-local-cli";
const COMMAND_PATH = ["talk", "providers", COMMAND_PROVIDER];
/** Stands for a provider that neither the catalog nor the configuration describes. */
const UNLISTED = "\0custom";

/** The voice of a call that turns speech into text and text into speech. */
@Component({
  selector: "app-talk-split-voice",
  imports: [
    SettingsPickerRow,
    SettingsRow,
    SettingsSection,
    TalkChoiceRow,
    TalkField,
    TalkInputRow,
    TranslatePipe,
  ],
  template: `
    <app-settings-section [heading]="'talkPage.revamp.voice' | t">
      @if (speech() || entries().length) {
        <app-settings-picker-row
          [setting]="unlisted() ? undefined : setting"
          [info]="unlisted()"
          [label]="'talkPage.provider.title' | t"
          [options]="options()"
          [value]="shown()"
          [disabled]="talk.busy()"
          (valueChange)="choose($event)"
        />
      }
      @if (!(speech() || entries().length) || unlisted()) {
        <app-talk-input-row [path]="path" [label]="'talkPage.provider.title' | t" />
      }
      @if (provider() === commandProvider) {
        <app-talk-input-row [path]="programPath" [label]="'talkPage.revamp.program' | t" />
        <app-settings-row [setting]="argumentsSetting" [label]="'talkPage.revamp.arguments' | t">
          <app-talk-field
            code
            multiline
            [label]="'talkPage.revamp.arguments' | t"
            [value]="argumentLines()"
            [disabled]="talk.busy()"
            (commit)="saveArguments($event)"
          />
        </app-settings-row>
      }
      <app-talk-input-row
        [path]="['talk', 'silenceTimeoutMs']"
        [label]="'talkPage.revamp.silenceBeforeSend' | t"
        [number]="{ min: 1, step: 1 }"
      />
      <app-talk-choice-row
        [path]="['talk', 'interruptOnSpeech']"
        [label]="'talkPage.revamp.interrupt' | t"
      />
    </app-settings-section>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TalkSplitVoice {
  protected readonly talk = inject(TALK_SETTINGS);
  protected readonly commandProvider = COMMAND_PROVIDER;
  protected readonly path = ["talk", "provider"];
  protected readonly programPath = [...COMMAND_PATH, "command"];
  private readonly argumentsPath = [...COMMAND_PATH, "args"];
  protected readonly setting = configSettingId(this.path);
  protected readonly argumentsSetting = configSettingId(this.argumentsPath);

  protected readonly speech = computed(() => {
    const catalog = this.talk.catalog();
    return catalog.kind === "ready" ? catalog.speech : undefined;
  });
  protected readonly provider = computed(() =>
    configText(configValue(this.talk.config(), this.path)),
  );
  /** The providers that the configuration has settings for. */
  protected readonly entries = computed(() =>
    Object.keys(asOptionalRecord(configValue(this.talk.config(), ["talk", "providers"])) ?? {}),
  );
  /** The provider in the list. An alias of the catalog is shown as what it stands for. */
  protected readonly shown = computed(() => {
    const id = this.provider();
    if (!id || id === COMMAND_PROVIDER || this.entries().includes(id)) return id;
    const providers = this.speech()?.providers ?? [];
    const known =
      providers.find((provider) => provider.id === id) ??
      providers.find((provider) => provider.aliases?.includes(id));
    return known?.id ?? UNLISTED;
  });
  protected readonly unlisted = computed(() => this.shown() === UNLISTED);
  protected readonly options = computed((): SettingsPickerOption[] => {
    const speech = this.speech();
    const entries = this.entries();
    const listed = speech?.providers ?? [];
    const others = entries.filter(
      (id) => id !== COMMAND_PROVIDER && !listed.some((provider) => provider.id === id),
    );
    // Once providers are configured, the gateway accepts only those, and with several no default.
    const refused = (id: string) =>
      entries.length > 0 && !entries.some((entry) => entry.toLowerCase() === id.toLowerCase());
    return [
      { value: "", label: t("talkPage.revamp.defaultValue"), disabled: entries.length > 1 },
      ...listed.map((provider) => ({
        value: provider.id,
        label: provider.label,
        description: talkProviderStatusLabel(talkProviderStatus(speech, provider)),
        group: t("talkPage.revamp.groupCloud"),
        disabled: refused(provider.id),
      })),
      ...others.map((id) => ({
        value: id,
        label: id,
        group: t("talkPage.revamp.groupConfigured"),
      })),
      { value: COMMAND_PROVIDER, label: t("talkPage.revamp.customCommand") },
      ...(this.unlisted() ? [{ value: UNLISTED, label: t("talkPage.provider.custom") }] : []),
    ];
  });
  protected readonly argumentLines = computed(() => {
    const args = configValue(this.talk.config(), this.argumentsPath);
    return Array.isArray(args) ? args.join("\n") : "";
  });

  protected choose(value: string): void {
    if (value === UNLISTED || this.talk.busy()) return;
    if (value === COMMAND_PROVIDER && !this.entries().includes(COMMAND_PROVIDER)) {
      this.talk.context.runtimeConfig.patchForm(COMMAND_PATH, { args: [] });
    }
    this.talk.write(this.path, value);
  }

  /** Empty lines are arguments too, so only an empty field means none. */
  protected saveArguments(typed: string): void {
    if (this.talk.busy() || typed === this.argumentLines().replace(/\r\n?/gu, "\n")) return;
    this.talk.context.runtimeConfig.patchForm(
      this.argumentsPath,
      typed === "" ? [] : typed.split("\n"),
    );
  }
}
