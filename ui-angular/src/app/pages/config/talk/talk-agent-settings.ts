import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { ALL_THINKING_LEVELS } from "@openclaw-src/auto-reply/thinking.shared.ts";
import { listSelectableAgents, normalizeAgentLabel } from "@ui/lib/agents/display.ts";
import { configSettingId } from "@ui/lib/config-setting-id.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { storeSignal } from "../../../core/state/store-signal";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsPickerRow } from "../../../shared/settings-kit/settings-select-row";
import { configText, configValue, TalkChoiceRow } from "./talk-rows";
import { TALK_SETTINGS } from "./talk-settings";

/** The agent that answers in a call, and how much it thinks. */
@Component({
  selector: "app-talk-agent-settings",
  imports: [SettingsPickerRow, SettingsSection, TalkChoiceRow, TranslatePipe],
  template: `
    <app-settings-section [heading]="'talkPage.revamp.agent' | t">
      <app-settings-picker-row
        [setting]="setting"
        [label]="'talkPage.revamp.agent' | t"
        [options]="options()"
        [value]="agentId()"
        [disabled]="talk.busy()"
        (valueChange)="talk.write(path, $event)"
      />
      <app-talk-choice-row
        [path]="['talk', 'consultThinkingLevel']"
        [label]="(split() ? 'talkPage.revamp.replyThinking' : 'talkPage.revamp.thinking') | t"
        [choices]="levels"
      />
      <app-talk-choice-row
        [path]="['talk', 'consultFastMode']"
        [label]="(split() ? 'talkPage.revamp.replyFast' : 'talkPage.revamp.fast') | t"
      />
    </app-settings-section>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TalkAgentSettings {
  protected readonly talk = inject(TALK_SETTINGS);
  protected readonly path = ["talk", "agentId"];
  protected readonly setting = configSettingId(this.path);
  protected readonly levels: readonly string[] = ALL_THINKING_LEVELS;
  protected readonly split = computed(() => this.talk.selection().mode === "stt-tts");
  protected readonly agentId = computed(() =>
    configText(configValue(this.talk.config(), this.path)),
  );
  private readonly agents = storeSignal(
    this.talk.context.agents,
    () => this.talk.context.agents.state.agentsList,
  );
  protected readonly options = computed(() => {
    const list = this.agents();
    const agents = listSelectableAgents(list?.agents ?? []).map((agent) => ({
      value: agent.id,
      label: normalizeAgentLabel(agent),
    }));
    const byDefault =
      agents.find(({ value }) => value === list?.defaultId)?.label ?? list?.defaultId;
    const selected = this.agentId();
    return [
      {
        value: "",
        label: byDefault
          ? t("talkPage.revamp.agentDefault", { agent: byDefault })
          : t("talkPage.revamp.defaultValue"),
      },
      ...agents,
      ...(selected && !agents.some(({ value }) => value === selected)
        ? [{ value: selected, label: selected }]
        : []),
    ];
  });
}
