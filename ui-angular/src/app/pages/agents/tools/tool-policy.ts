import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerToolDiagnosticsEnglish } from "@ui/i18n/locales/en-tool-diagnostics.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsTag } from "../../../shared/carbon/elements/tag";
import type { AgentToolAccess } from "../state/tool-access";
import { AgentFacts } from "./agent-facts";

registerEnglishCatalog(registerSettingsEnglish);
registerEnglishCatalog(registerToolDiagnosticsEnglish);

type Section = ReturnType<AgentToolAccess["sections"]>[number];
export type AgentToolEntry = Section["tools"][number];
export type AgentToolPolicyDetails = NonNullable<AgentToolEntry["policy"]>;

/** Which rules decided about a tool, and which profiles they come from. */
@Component({
  selector: "app-agent-tool-policy",
  imports: [AgentFacts, CdsTag, NgTemplateOutlet, TranslatePipe],
  template: `
    @let details = policy();
    <dl appAgentFacts>
      <dt>{{ "agentTools.checked" | t }}</dt>
      <dd>{{ details.checked }}</dd>
      @if (details.reasons.length > 0) {
        <dt>{{ "agentTools.policySources" | t }}</dt>
        <dd>
          @for (reason of details.reasons; track $index) {
            <div>
              {{ reason.label }}
              @if (reason.source; as source) {
                · <code>{{ source }}</code>
              }
            </div>
          }
        </dd>
      }
      @if (details.profiles.length > 0) {
        <dt>{{ "agentTools.profileInheritance" | t }}</dt>
        <dd>
          <ul class="agent-profile-tree" role="list">
            @for (profile of details.profiles; track profile.label) {
              <li [class.agent-profile-tree__branch]="profile.override">
                <ng-container [ngTemplateOutlet]="entry" [ngTemplateOutletContext]="{ profile }" />
                @if (profile.override; as override) {
                  <ul role="list">
                    <li>
                      <ng-container
                        [ngTemplateOutlet]="entry"
                        [ngTemplateOutletContext]="{ profile: override }"
                      />
                    </li>
                  </ul>
                }
              </li>
            }
          </ul>
        </dd>
      }
    </dl>
    <ng-template #entry let-profile="profile">
      <div class="agent-profile-tree__label">{{ profile.label }}</div>
      <div class="agent-profile-tree__details">
        <div class="agent-profile-tree__value">
          <code>{{ profile.profile }}</code>
          @if (profile.active) {
            <cds-tag size="sm" type="gray">{{ "agentTools.activeProfile" | t }}</cds-tag>
          }
        </div>
        <div class="agent-profile-tree__source">
          <code>
            @for (part of parts(profile.source); track $index) {
              <span>{{ part }}</span><wbr />
            }
          </code>
        </div>
      </div>
    </ng-template>
  `,
  host: { class: "agent-tool-policy" },
  styleUrl: "./tool-policy.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentToolPolicy {
  readonly policy = input.required<AgentToolPolicyDetails>();

  /** Breaks a long path after its dots. */
  protected parts(source: string): string[] {
    return source.split(/(?<=\.)/u);
  }
}
