import { ChangeDetectionStrategy, Component, computed } from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { createSettingsTargetId } from "../../../core/adapters/settings-target";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsEmpty, SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { RefreshButton } from "../../../shared/ui/refresh-button";
import { SearchField } from "../../../shared/ui/search-field";
import { AgentPanel } from "../shell/agent-panel";
import { createAgentSkillsPanel } from "../state/skills-panel";
import { AgentSkillGroup } from "./skill-group";

registerEnglishCatalog(registerSettingsEnglish);

/** Which skills the agent may use. */
@Component({
  selector: "app-agent-skills",
  imports: [
    AgentSkillGroup,
    CdsButton,
    InlineAlert,
    RefreshButton,
    SearchField,
    SettingsEmpty,
    SettingsRow,
    SettingsSection,
    SettingsSkeleton,
    TranslatePipe,
  ],
  template: `
    <app-inline-alert tone="info">{{ skills.policy() }}</app-inline-alert>
    @if (skills.missingReport()) {
      <app-inline-alert tone="info">{{ "agents.skillsPanel.loadAgent" | t }}</app-inline-alert>
    }
    @if (skills.error(); as error) {
      <app-inline-alert tone="danger">{{ error }}</app-inline-alert>
    }
    @let shown = skills.shownCount();
    <app-settings-section
      [heading]="'agents.skillsPanel.title' | t"
      [description]="('agents.skillsPanel.subtitle' | t) + ' '"
    >
      @if (skills.enabled(); as enabled) {
        <span data-section-description class="mono">{{ enabled.count }}/{{ enabled.total }}</span>
      }
      <cds-button
        data-section-action
        size="sm"
        kind="tertiary"
        [disabled]="!skills.editable()"
        (click)="skills.disableAll()"
        >{{ "agentTools.disableAll" | t }}</cds-button
      >
      <cds-button
        data-section-action
        size="sm"
        kind="tertiary"
        [disabled]="!skills.canReset()"
        (click)="skills.reset()"
      >
        <span class="labels">
          <span [class.off]="skills.resetting()">{{ "common.reset" | t }}</span>
          <span [class.off]="!skills.resetting()">{{ "common.saving" | t }}</span>
        </span>
      </cds-button>
      <app-refresh-button
        data-section-action
        [label]="(skills.pending() ? 'common.refreshing' : 'common.refresh') | t"
        [busy]="skills.pending()"
        (refresh)="skills.refresh()"
      />
      <app-settings-row
        info
        stacked="narrow"
        [label]="'agents.skillsPanel.filter' | t"
        [description]="
          shown === undefined ? null : ('agents.skillsPanel.shown' | t: { count: '' + shown })
        "
      >
        <app-search-field
          class="filter"
          [label]="'agents.skillsPanel.filter' | t"
          [placeholder]="'agents.skillsPanel.searchPlaceholder' | t"
          [query]="page().agentSkills.filter"
          (queryChange)="page().agentSkills.onFilterChange($event)"
        />
      </app-settings-row>
      @if (shown === 0) {
        <app-settings-empty live [message]="'agents.skillsPanel.empty' | t" />
      } @else {
        @for (group of skills.groups(); track group.id) {
          <app-agent-skill-group
            [group]="group"
            [saving]="saving()"
            [targetSetting]="targetSetting()"
            (toggled)="skills.toggle($event.name, $event.enabled)"
          />
        } @empty {
          @if (skills.pending()) {
            <app-settings-skeleton [label]="'common.refreshing' | t" />
          }
        }
      }
    </app-settings-section>
  `,
  styles: `
    .filter {
      width: 240px;
      max-width: 100%;
    }

    /* Both labels take their place, so the button keeps its width. */
    .labels {
      display: grid;

      > * {
        grid-area: 1 / 1;
      }
    }

    .off {
      visibility: hidden;
    }

    @media (max-width: 640px) {
      .filter {
        width: 100%;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentSkills extends AgentPanel {
  protected readonly saving = computed(() => this.page().config.configSaving);
  protected readonly targetSetting = createSettingsTargetId();
  protected readonly skills = createAgentSkillsPanel(() => {
    const { access, agentSkills, config } = this.page();
    return {
      ...agentSkills,
      data: this.data(),
      agentId: this.agent().id,
      configForm: this.configForm(),
      configLoading: config.configLoading,
      configSaving: config.configSaving,
      canUpdateConfig: access.canUpdateConfig,
      canPatchConfig: access.canPatchConfig,
    };
  });
}
