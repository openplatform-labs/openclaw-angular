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
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { AgentIdentityAvatar } from "../../shared/identity/agent-identity-avatar";

/**
 * Names agents by their id. Two agents with the same name also show their id, so that nobody
 * approves something for the wrong one. Call it in an injection context.
 */
export function createApprovalAgentLabel(): (id: string) => string {
  const context = projectAgentRowContext(inject(APPLICATION_CONTEXT));
  const labels = computed(
    () => {
      const app = context.read();
      const names = new Map<string, string>();
      for (const entry of app?.agentIdentity.entries() ?? []) {
        const name = entry.name?.trim();
        if (entry.nameSource !== "default" && name) {
          names.set(entry.agentId, name);
        }
      }
      for (const agent of app?.agents.state.agentsList?.agents ?? []) {
        names.set(agent.id, normalizeAgentLabel(agent, { name: names.get(agent.id) }));
      }
      const seen = new Set<string>();
      const duplicates = new Set<string>();
      for (const name of names.values()) {
        if (seen.has(name)) {
          duplicates.add(name);
        }
        seen.add(name);
      }
      for (const [id, name] of names) {
        if (name !== id && duplicates.has(name)) {
          names.set(id, `${name} (${id})`);
        }
      }
      return names;
    },
    { equal: () => false },
  );
  return (id) => labels().get(id) ?? id;
}

/** The picture of the agent that asks. Decoration: write its name next to it. */
@Component({
  selector: "app-approval-agent-avatar",
  imports: [AgentIdentityAvatar],
  template: `<openclaw-agent-identity-avatar [agent]="avatar()" />`,
  host: { class: "exec-approval-agent", "aria-hidden": "true", "[attr.title]": "agentId()" },
  styles: `
    .exec-approval-agent {
      display: grid;
      place-items: center;
      flex: 0 0 24px;
      width: 24px;
      height: 24px;
      overflow: hidden;
      border-radius: var(--radius-full);
      font-size: 12px;
      font-weight: 500;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ApprovalAgentAvatar {
  readonly agentId = input.required<string>();

  private readonly context = projectAgentRowContext(inject(APPLICATION_CONTEXT));
  protected readonly avatar = computed(() => {
    const id = this.agentId();
    const app = this.context.read();
    const agent = app?.agents.state.agentsList?.agents.find((entry) => entry.id === id) ?? {};
    const identity = app?.agentIdentity.get(id);
    return {
      id,
      avatar: resolveAgentAvatarUrl(agent, identity),
      textAvatar: resolveAgentTextAvatar(agent, identity),
    };
  });
}
