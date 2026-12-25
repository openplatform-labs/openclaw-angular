import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { RetryAction } from "../../../shared/settings-kit/links";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSegmentedButtons } from "../../../shared/settings-kit/settings-segmented-buttons";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import type { AgentToolAccessView } from "./tool-access-view";
import { AgentFacts } from "./agent-facts";

registerEnglishCatalog(registerSettingsEnglish);

/** Which profile applies, how many tools it allows, and the controls for all tools at once. */
@Component({
  selector: "app-agent-tool-settings",
  imports: [
    AgentFacts,
    CdsButton,
    InlineAlert,
    RetryAction,
    SettingsRow,
    SettingsSection,
    SettingsSegmentedButtons,
    TranslatePipe,
  ],
  template: `
    @let tools = access();
    @let enabled = tools.enabled();
    @let locked = !tools.editable();
    @for (notice of tools.notices(); track notice.text) {
      <app-inline-alert tone="info">
        {{ notice.text }}
        @if (notice.path; as path) {
          <code>{{ path }}</code>
        }
      </app-inline-alert>
    }
    <app-settings-section
      [heading]="'agentTools.title' | t"
      [description]="('agentTools.subtitle' | t) + ' '"
    >
      <span data-section-description class="mono">{{
        "agentTools.enabledSummary" | t: { enabled: "" + enabled.count, total: "" + enabled.total }
      }}</span>
      @if (tools.catalog.failed()) {
        <app-retry-action data-section-action (retry)="tools.catalog.retry()" />
      }
      @if (tools.canEdit()) {
        <ng-container ngProjectAs="[data-section-action]">
          <cds-button size="sm" kind="tertiary" [disabled]="locked" (click)="tools.setAll(true)">{{
            "agentTools.enableAll" | t
          }}</cds-button>
          <cds-button size="sm" kind="tertiary" [disabled]="locked" (click)="tools.setAll(false)">{{
            "agentTools.disableAll" | t
          }}</cds-button>
        </ng-container>
      }
      <dl appAgentFacts class="agent-tool-access-facts">
        <dt>{{ "agentTools.profile" | t }}</dt>
        <dd>
          <code>{{ tools.profile() }}</code>
        </dd>
        <dt>{{ "agentTools.source" | t }}</dt>
        <dd>{{ tools.profileSource() }}</dd>
        <dt>{{ "agentTools.enabled" | t }}</dt>
        <dd>
          <code>{{ enabled.count }}/{{ enabled.total }}</code>
        </dd>
        <dt>{{ "agentTools.listed" | t }}</dt>
        <dd>
          <code>{{ tools.preview().status ?? tools.preview().count }}</code>
        </dd>
      </dl>
      @if (tools.canEdit()) {
        <app-settings-row
          setting="agent.tools.profile"
          stacked="narrow"
          [label]="'agentTools.quickPresets' | t"
        >
          <div class="agent-tools-buttons buttons">
            <app-settings-segmented-buttons
              [label]="'agentTools.quickPresets' | t"
              [options]="profiles()"
              [value]="tools.profile()"
              [disabled]="locked && !tools.saving()"
              [saving]="tools.saving()"
              (valueChange)="tools.chooseProfile($event)"
              (reselect)="tools.chooseProfile($event)"
            />
            <cds-button
              size="sm"
              kind="tertiary"
              [disabled]="locked"
              (click)="tools.chooseProfile(null)"
              >{{ "agentTools.inherit" | t }}</cds-button
            >
          </div>
        </app-settings-row>
      }
    </app-settings-section>
  `,
  host: { "[style.display]": "'contents'" },
  styles: `
    .buttons {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }

    code {
      font-family: var(--mono);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentToolSettings {
  readonly access = input.required<AgentToolAccessView>();

  protected readonly profiles = computed(() =>
    this.access()
      .profileOptions()
      .map(({ id, label }) => ({ value: id, label })),
  );
}
