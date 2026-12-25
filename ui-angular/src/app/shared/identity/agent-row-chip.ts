import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { normalizeAgentLabel, resolveAgentTextAvatar } from "@ui/lib/agents/display.ts";
import { resolveAgentAvatarUrl } from "@ui/lib/avatar.ts";
import { projectAgentRowContext } from "@ui/lib/reactive/agent-row-context.ts";
import { resolveUiDefaultAgentId } from "@ui/lib/sessions/session-key.ts";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { AgentIdentityAvatar } from "./agent-identity-avatar";

/** Names the agent of a table row. Without an id it is the default agent. */
@Component({
  selector: "openclaw-agent-row-chip",
  imports: [AgentIdentityAvatar],
  template: `
    @let agent = view();
    <span
      class="agent-row-chip"
      role="img"
      [attr.data-agent-id]="agent.id"
      [attr.aria-label]="agent.label"
      [attr.title]="agent.label"
    >
      <openclaw-agent-identity-avatar class="agent-row-chip__avatar" [agent]="agent.avatar" />
      <span class="agent-row-chip__name">{{ agent.name }}</span>
    </span>
  `,
  // From ui/src/styles/agent-row-chip.css.
  styles: `
    openclaw-agent-row-chip {
      display: inline-flex;
      max-width: 100%;
      vertical-align: middle;
    }

    .agent-row-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      min-width: 0;
      color: var(--muted);
      font: 400 11px/1.4 var(--font-body);
    }

    .agent-row-chip__avatar {
      flex: 0 0 18px;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      background: var(--bg-elevated);
    }

    .agent-row-chip__name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentRowChip {
  readonly agentId = input<string | null>();

  private readonly context = projectAgentRowContext(
    inject(APPLICATION_CONTEXT, { optional: true }) ?? undefined,
  );
  protected readonly view = computed(() => {
    const app = this.context.read();
    const agentsList = app?.agents.state.agentsList;
    const id =
      this.agentId()?.trim() ||
      resolveUiDefaultAgentId({ agentsList, hello: app?.gateway.snapshot.hello });
    const agent = agentsList?.agents.find((entry) => entry.id === id) ?? { id };
    const identity = app?.agentIdentity.get(id);
    const name = normalizeAgentLabel(agent, identity);
    return {
      id,
      name,
      label: name === id ? `agent:${id}` : `${name} (agent:${id})`,
      avatar: {
        id,
        avatar: resolveAgentAvatarUrl(agent, identity),
        textAvatar: resolveAgentTextAvatar(agent, identity),
      },
    };
  });
}
