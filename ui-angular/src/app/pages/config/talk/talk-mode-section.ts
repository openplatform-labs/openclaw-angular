import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { providerDisplayLabel } from "@ui/components/provider-icon-data.ts";
import { configSettingId } from "@ui/lib/config-setting-id.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { talkProviderStatus, talkProviderStatusLabel } from "@ui/pages/config/talk-status.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSelectRow } from "../../../shared/settings-kit/settings-select-row";
import {
  SettingsStatus,
  type SettingsStatusKind,
} from "../../../shared/settings-kit/settings-status";
import { TALK_SETTINGS } from "./talk-settings";

type ReadinessGroup = {
  readonly ready?: boolean;
  readonly activeProvider?: string;
  readonly providers: readonly { id: string; label?: string; configured?: boolean }[];
};

type Readiness = {
  readonly kind: SettingsStatusKind;
  readonly label: string;
  readonly description?: string;
};

/** Whether one part of a call has a provider that works. */
@Component({
  selector: "app-talk-readiness-row",
  imports: [SettingsRow, SettingsStatus],
  template: `
    <app-settings-row
      info
      class="talk-readiness"
      [label]="label()"
      [description]="status().description"
    >
      <app-settings-status [kind]="status().kind" [label]="status().label" />
    </app-settings-row>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TalkReadinessRow {
  readonly label = input.required<string>();
  readonly part = input.required<"realtime" | "transcription" | "speech">();

  private readonly talk = inject(TALK_SETTINGS);
  protected readonly status = computed((): Readiness => {
    const catalog = this.talk.catalog();
    switch (catalog.kind) {
      case "loading":
        return { kind: "muted", label: t("common.loading") };
      case "unavailable":
        return {
          kind: "muted",
          label: t("talkPage.status.unavailable"),
          description: t("talkPage.status.unavailableHint"),
        };
      case "failed":
        return {
          kind: "muted",
          label: t("talkPage.status.unavailable"),
          description: formatUiError(catalog.error, t("talkPage.status.catalogFailedHint")),
        };
      case "ready":
        return this.part() === "realtime"
          ? this.describe({
              ready: catalog.ready,
              activeProvider: catalog.activeProvider ?? undefined,
              providers: catalog.providers,
            })
          : this.describe(this.part() === "speech" ? catalog.speech : catalog.transcription);
    }
  });

  private describe(group: ReadinessGroup | undefined): Readiness {
    const active = group?.activeProvider;
    if (group && !active && this.part() === "speech") {
      return { kind: "muted", label: t("talkPage.revamp.generalSpeech") };
    }
    const entry = group?.providers.find(({ id }) => id === active);
    const state = entry
      ? talkProviderStatus(group, entry)
      : group?.ready
        ? "ready"
        : "notConfigured";
    const label = talkProviderStatusLabel(state);
    return {
      kind: state === "ready" || state === "configured" ? "ok" : "warn",
      label: active ? `${entry?.label ?? providerDisplayLabel(active)} · ${label}` : label,
    };
  }
}

/** How a call listens and speaks, and whether it can. */
@Component({
  selector: "app-talk-mode-section",
  imports: [SettingsSection, SettingsSelectRow, TalkReadinessRow, TranslatePipe],
  template: `
    <app-settings-section [heading]="'talkPage.revamp.modeSection' | t">
      <app-settings-select-row
        [setting]="setting"
        [label]="'talkPage.revamp.mode' | t"
        [options]="options()"
        [value]="mode()"
        [disabled]="talk.busy()"
        (valueChange)="talk.write(path, $event)"
      />
      @if (mode() === "stt-tts" || mode() === "transcription") {
        <app-talk-readiness-row part="transcription" [label]="'talkPage.transcription.title' | t" />
        @if (mode() === "stt-tts") {
          <app-talk-readiness-row part="speech" [label]="'talkPage.revamp.voice' | t" />
        }
      } @else {
        <app-talk-readiness-row part="realtime" [label]="'talkPage.revamp.hearingVoice' | t" />
      }
    </app-settings-section>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TalkModeSection {
  protected readonly talk = inject(TALK_SETTINGS);
  protected readonly path = ["talk", "realtime", "mode"];
  protected readonly setting = configSettingId(this.path);
  protected readonly mode = computed(() => this.talk.selection().mode ?? "realtime");
  protected readonly options = computed(() => [
    { value: "realtime", label: t("talkPage.revamp.live") },
    { value: "stt-tts", label: t("talkPage.revamp.split") },
    { value: "transcription", label: t("talkPage.transcription.title") },
  ]);
}
