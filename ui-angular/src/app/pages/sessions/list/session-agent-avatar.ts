import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { AgentIdentityResult, GatewayAgentRow } from "@ui/api/types.ts";
import { AgentIdentityAvatar } from "../../../shared/identity/agent-identity-avatar";
import { sessionAgentIdentity } from "./session-row-model";

/** The agent of a session row, 32 px wide unless its host gets another size. */
@Component({
  selector: "app-session-agent-avatar",
  imports: [AgentIdentityAvatar],
  template: `<openclaw-agent-identity-avatar [agent]="agent()" />`,
  styles: `
    :host {
      display: block;
      flex: none;
      width: 32px;
      height: 32px;
      font-size: 17px;
    }

    openclaw-agent-identity-avatar {
      width: 100%;
      height: 100%;
      background: color-mix(in srgb, var(--text) 10%, var(--bg));
      font-size: inherit;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionAgentAvatar {
  readonly agentId = input.required<string>();
  readonly agents = input.required<readonly GatewayAgentRow[]>();
  readonly agentIdentityById = input.required<Readonly<Record<string, AgentIdentityResult>>>();

  protected readonly agent = computed(() =>
    sessionAgentIdentity(this.agentId(), this.agents(), this.agentIdentityById()),
  );
}
