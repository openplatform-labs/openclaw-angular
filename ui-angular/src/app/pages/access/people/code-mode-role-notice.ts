import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import { getLocale } from "@ui/lib/reactive/i18n.ts";
import { roleText } from "@ui/pages/access/access-text.ts";
import { guestCodeModeAgents, switchableQuickjsAgents } from "@ui/pages/access/people-roles.ts";
import type { Role } from "@ui/pages/access/types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { createApprovalAgentLabel } from "../../../shell/approvals/approval-agent";
import { CodeModeDialog } from "./code-mode-dialog";
import type { QuickjsSwitch } from "./people.state";

function listNames(names: readonly string[]): string {
  return new Intl.ListFormat(getLocale(), { type: "conjunction" }).format(names);
}

/** The text for one agent, or the one for several. */
function agentsText(key: string, names: readonly string[]): string {
  return names.length === 1
    ? roleText(key, { agent: names[0] ?? "" })
    : roleText(`${key}Plural`, { agents: listNames(names) });
}

/** Agents whose Code Mode guests cannot use, and the change that lets them. */
@Component({
  selector: "app-access-code-mode-notice",
  imports: [CdsButton, CodeModeDialog, TranslatePipe],
  template: `
    @if (agents().length) {
      <div class="ocid-access__role-notice ocid-access__notice-box" role="status">
        <div class="ocid-access__notice-text">
          <p>
            <strong>{{ heading() }}</strong>
          </p>
          @if (switchable().length) {
            <p class="ocid-access__hint">{{ explanation() }}</p>
          }
          @if (reasons().length) {
            <p class="ocid-access__hint">{{ "accessPage.codeModeRunnerUnavailable" | t }}</p>
            <details class="ocid-access__details">
              <summary>{{ "accessPage.codeModeDetails" | t }}</summary>
              @for (reason of reasons(); track reason) {
                <p>{{ reason }}</p>
              }
            </details>
          }
        </div>
        @if (switchToQuickjs() && switchable().length) {
          <cds-button size="sm" kind="tertiary" (click)="confirming.set(switchable())">{{
            "accessPage.codeModeSwitch" | t
          }}</cds-button>
        }
      </div>
      @if (switchToQuickjs(); as change) {
        @if (confirming(); as agentIds) {
          <app-access-code-mode-dialog
            [agentIds]="agentIds"
            [description]="question()"
            [switchToQuickjs]="change"
            [closeDialog]="closeDialog"
          />
        }
      }
    }
  `,
  styleUrls: ["../styles/role-notices.css", "../styles/details.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CodeModeRoleNotice {
  readonly roles = input.required<readonly Role[]>();
  readonly switchToQuickjs = input<QuickjsSwitch>();

  private readonly label = createApprovalAgentLabel();
  /** The agents of the open question. */
  protected readonly confirming = signal<readonly string[] | null>(null);
  protected readonly agents = computed(() => guestCodeModeAgents([...this.roles()]));
  protected readonly switchable = computed(() => switchableQuickjsAgents([...this.roles()]));
  protected readonly heading = computed(() =>
    roleText("codeModeOff", {
      agent: listNames(this.names(this.agents().map((agent) => agent.agentId))),
    }),
  );
  protected readonly explanation = computed(() =>
    agentsText("codeModeOffBody", this.names(this.switchable())),
  );
  protected readonly question = computed(() =>
    agentsText("codeModeSwitchBody", this.names(this.confirming() ?? [])),
  );
  /** Why the sandboxed runner is missing, each reason once. */
  protected readonly reasons = computed(() => [
    ...new Set(
      this.agents().flatMap((agent) => {
        const reason =
          agent.reason === "quickjs_unavailable" ? agent.detail : agent.quickjsUnavailable;
        return reason === undefined ? [] : [reason];
      }),
    ),
  ]);

  protected readonly closeDialog = (): void => this.confirming.set(null);

  private names(agentIds: readonly string[]): string[] {
    return agentIds.map((agentId) => {
      const name = this.label(agentId);
      return name === agentId ? agentId.charAt(0).toUpperCase() + agentId.slice(1) : name;
    });
  }
}
