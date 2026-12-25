import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import type { AgentContext } from "@ui/lib/agents/display.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import type { AgentsPageView } from "../state/agents-page-state";
import { AgentFacts } from "../tools/agent-facts";

registerEnglishCatalog(registerSettingsEnglish);

/** Reminds of the agent whose channels or automations are shown. */
@Component({
  selector: "app-agent-context",
  imports: [AgentFacts, SettingsSection, TranslatePipe],
  template: `
    @let facts = this.facts();
    <app-settings-section [heading]="'agents.context.title' | t" [description]="subtitle()">
      <dl appAgentFacts>
        <dt>{{ "agents.context.workspace" | t }}</dt>
        <dd>
          @if (filesOpen()) {
            <button type="button" class="workspace-link" (click)="page().onSelectPanel('files')">
              {{ facts.workspace }}
            </button>
          } @else {
            <code>{{ facts.workspace }}</code>
          }
        </dd>
        <dt>{{ "agents.context.primaryModel" | t }}</dt>
        <dd>
          <code>{{ facts.model }}</code>
        </dd>
        <dt>{{ "agents.context.runtime" | t }}</dt>
        <dd>
          <code>{{ facts.runtime }}</code>
        </dd>
        <dt>{{ "agents.context.identityName" | t }}</dt>
        <dd>{{ facts.identityName }}</dd>
        <dt>{{ "agents.context.identityAvatar" | t }}</dt>
        <dd>{{ facts.identityAvatar }}</dd>
        <dt>{{ "agents.context.skillsFilter" | t }}</dt>
        <dd>{{ facts.skillsLabel }}</dd>
        <dt>{{ "agents.context.default" | t }}</dt>
        <dd>{{ (facts.isDefault ? "common.yes" : "common.no") | t }}</dd>
      </dl>
    </app-settings-section>
  `,
  host: { "[style.display]": "'contents'" },
  styles: `
    .workspace-link {
      padding: 2px 0;
      border: 0;
      background: none;
      color: var(--link);
      font-family: var(--mono);
      font-size: var(--control-ui-text-xs);
      text-align: start;
      overflow-wrap: anywhere;

      &:hover {
        text-decoration: underline;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentContextSection {
  readonly page = input.required<AgentsPageView>();
  readonly facts = input.required<AgentContext>();
  readonly subtitle = input.required<string>();

  protected readonly filesOpen = computed(
    () => this.page().access.settings.panels.files === "available",
  );
}
