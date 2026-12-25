import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  output,
} from "@angular/core";
import type { ControlUiSettingId } from "@openclaw-src/shared/control-ui-settings/index.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerSkillsBrowserEnglish } from "@ui/i18n/locales/en-skills-browser.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { isSkillAvailable } from "@ui/lib/skills-shared.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsTag } from "../../../shared/carbon/elements/tag";
import { SettingsDisclosure } from "../../../shared/settings-kit/settings-disclosure";
import { SettingsStatus, SettingsValue } from "../../../shared/settings-kit/settings-status";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import type { AgentSkillsPanel } from "../state/skills-panel";

registerEnglishCatalog(registerSettingsEnglish);
registerEnglishCatalog(registerSkillsBrowserEnglish);

const SETTING_PREFIX = "agent.skills.";

export type AgentSkillGroupView = ReturnType<AgentSkillsPanel["groups"]>[number];
type AgentSkillView = AgentSkillGroupView["skills"][number];

/** Skills from one source. They are drawn when the group is opened. */
@Component({
  selector: "app-agent-skill-group",
  imports: [
    CdsTag,
    SettingsDisclosure,
    SettingsStatus,
    SettingsToggleRow,
    SettingsValue,
    TranslatePipe,
  ],
  template: `
    @let group = this.group();
    <app-settings-disclosure kind="quiet" [label]="group.label" [(open)]="open">
      <app-settings-value data-row-control [value]="group.skills.length" />
      @if (drawn()) {
        <div class="skills-grid">
          @for (entry of group.skills; track entry.skill.name) {
            @let skill = entry.skill;
            <app-settings-toggle-row
              class="agent-skill-row"
              [setting]="settingId(entry)"
              [switchLabel]="skill.name"
              [checked]="entry.enabled"
              [disabled]="entry.disabled && !entry.learned && !saving()"
              [readOnly]="entry.learned ? ('agents.skillsPanel.learnedAlwaysOn' | t) : null"
              [accept]="settled"
              (checkedChange)="toggled.emit({ name: skill.name, enabled: $event })"
            >
              <span data-row-label [title]="skill.name"
                >{{ skill.emoji ? skill.emoji + " " : "" }}{{ skill.name }}</span
              >
              <span data-row-description class="line">{{ skill.description }}</span>
              <span data-row-description class="line marks">
                <cds-tag size="sm" type="gray">{{ skill.source }}</cds-tag>
                <app-settings-status
                  [kind]="available(entry) ? 'ok' : 'warn'"
                  [label]="(available(entry) ? 'skillStatus.eligible' : 'skillStatus.blocked') | t"
                />
                @if (skill.disabled) {
                  <app-settings-status kind="warn" [label]="'skillStatus.disabled' | t" />
                }
              </span>
              @if (entry.missing.length > 0) {
                <span data-row-description class="line">{{
                  "agents.skillsPanel.missing" | t: { items: entry.missing.join(", ") }
                }}</span>
              }
              @if (entry.reasons.length > 0) {
                <span data-row-description class="line">{{
                  "agents.skillsPanel.reason" | t: { items: entry.reasons.join(", ") }
                }}</span>
              }
            </app-settings-toggle-row>
          }
        </div>
      }
    </app-settings-disclosure>
  `,
  host: { class: "agent-skills-group" },
  styleUrl: "./skill-group.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentSkillGroup {
  readonly group = input.required<AgentSkillGroupView>();
  readonly saving = input(false);
  /** The setting in the address. The page scrolls to it, so it has to be there. */
  readonly targetSetting = input<string | null>(null);
  readonly toggled = output<{ name: string; enabled: boolean }>();

  /** Apart from the group, so that a new report does not close what someone has opened. */
  private readonly startsOpen = computed(() => this.group().startsOpen);
  protected readonly open = linkedSignal(() => this.startsOpen());
  protected readonly drawn = computed(
    () =>
      this.open() ||
      this.group().skills.some((entry) => this.settingId(entry) === this.targetSetting()),
  );
  /** While a change is being stored, the switches keep the focus but refuse another one. */
  protected readonly settled = (): boolean => !this.saving();

  protected settingId({ skill }: AgentSkillView): ControlUiSettingId {
    return `${SETTING_PREFIX}${skill.name}`;
  }

  protected available({ skill }: AgentSkillView): boolean {
    return isSkillAvailable(skill);
  }
}
