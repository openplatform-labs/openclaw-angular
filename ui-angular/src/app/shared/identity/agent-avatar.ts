import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { AgentIdentityResult } from "@ui/api/types.ts";
import type { AgentSelectOption } from "@ui/components/agent-select-types.ts";
import { resolveAgentTextAvatar } from "@ui/lib/agents/display.ts";
import { resolveAgentAvatarUrl } from "@ui/lib/avatar.ts";
import { createIdentityAvatars } from "@ui/lib/identity-avatar-loader.ts";
import { projectOwner } from "@ui/lib/reactive/projection.ts";
import { IconDirective } from "../carbon/icon.directive";
import { iconFor } from "../ui/icons";
import { AgentIdentityAvatar } from "./agent-identity-avatar";
import { avatarGateway } from "./avatar-picture";

/**
 * The avatar of one choice of an agent list, from the agent of the roster and what
 * `agentIdentity.get(id)` adds to it. A choice with an `icon`, such as "All agents", shows that.
 */
@Component({
  selector: "openclaw-agent-avatar",
  imports: [AgentIdentityAvatar, IconDirective],
  template: `
    @if (icon(); as icon) {
      <span class="agent-select__avatar agent-select__avatar--icon" aria-hidden="true">
        <svg [appIcon]="icon"></svg>
      </span>
    } @else {
      <openclaw-agent-identity-avatar
        class="agent-select__avatar"
        [agent]="avatar()"
        (imageError)="avatar().failed?.()"
      />
    }
  `,
  styles: `
    openclaw-agent-avatar {
      display: contents;
    }

    .agent-select__avatar {
      display: inline-grid;
      place-items: center;
      width: var(--agent-avatar-size, 20px);
      height: var(--agent-avatar-size, 20px);
      border-radius: 50%;
      flex: none;
      font-size: calc(var(--agent-avatar-size, 20px) * 0.7);
    }

    .agent-select__avatar--icon {
      background: var(--secondary);
      color: var(--muted);
    }

    .agent-select__avatar--icon > svg {
      width: 0.8em;
      height: 0.8em;
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentAvatar {
  readonly option = input.required<AgentSelectOption>();
  readonly identity = input<AgentIdentityResult | null>();

  private readonly loader = createIdentityAvatars();
  private readonly loaded = projectOwner(this.loader, (loader) => loader);
  protected readonly avatar = computed(() => {
    avatarGateway.read();
    const { agent, value } = this.option();
    const identity = this.identity();
    const url = agent ? resolveAgentAvatarUrl(agent, identity) : null;
    return this.loaded.read().withActiveRoutes(() => ({
      id: agent?.id ?? value,
      avatar: url ? this.loader.resolve(url) : null,
      textAvatar: agent ? resolveAgentTextAvatar(agent, identity) : null,
      failed: url ? this.loader.imageErrorHandler(url) : undefined,
    }));
  });
  protected readonly icon = computed(() => {
    const { icon } = this.option();
    return icon && !this.avatar().avatar ? iconFor(icon) : undefined;
  });

  constructor() {
    inject(DestroyRef).onDestroy(this.loader.connect());
  }
}
