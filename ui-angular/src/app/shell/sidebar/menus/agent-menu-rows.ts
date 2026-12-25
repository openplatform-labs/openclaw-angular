import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { AgentIdentityResult, GatewayAgentRow } from "@ui/api/types.ts";
import { resolveAgentTextAvatar } from "@ui/lib/agents/display.ts";
import { resolveAgentAvatarUrl } from "@ui/lib/avatar.ts";
import { normalizeAgentId } from "@ui/lib/sessions/session-key.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import {
  AgentIdentityAvatar,
  type AgentIdentity,
} from "../../../shared/identity/agent-identity-avatar";
import { SessionUnreadDot } from "../../../shared/session-view/session-unread-dot";
import { iconFor } from "../../../shared/ui/icons";
import { Spinner } from "../../../shared/ui/spinner";

export type AgentIdentities = ReadonlyMap<string, AgentIdentityResult>;

function agentPicture(agent: GatewayAgentRow, identities: AgentIdentities): AgentIdentity {
  const identity = identities.get(normalizeAgentId(agent.id)) ?? null;
  return {
    id: agent.id,
    avatar: resolveAgentAvatarUrl(agent, identity),
    textAvatar: resolveAgentTextAvatar(agent, identity),
  };
}

/** One agent in the agent menu, with its own buttons at the end. */
@Component({
  selector: "app-sidebar-agent-row",
  imports: [AgentIdentityAvatar, IconDirective, SessionUnreadDot, Spinner, TranslatePipe],
  template: `
    <span class="sidebar-agent-menu__agent-row">
      <span class="sidebar-agent-menu__agent-avatar">
        <openclaw-agent-identity-avatar class="agent-select__avatar" [agent]="picture()" />
      </span>
      <span class="agent-select__option-copy">
        <span class="agent-select__option-label">{{ label() }}</span>
      </span>
      <span class="sidebar-agent-menu__agent-status">
        @if (unread()) {
          <span class="session-unread-dot"></span>
        }
        @if (pending()) {
          <span
            class="sidebar-agent-menu__pending"
            role="status"
            [attr.aria-label]="'agentChip.creatingAgent' | t"
          >
            <app-spinner />
          </span>
        } @else {
          @if (share(); as share) {
            <button
              type="button"
              class="sidebar-agent-menu__action sidebar-agent-menu__share"
              tabindex="-1"
              data-form-control
              [attr.aria-label]="'agentChip.namedShare' | t: { name: label() }"
              (click)="use($event, share)"
            >
              <svg [appIcon]="icons.share"></svg>
            </button>
          }
          <button
            type="button"
            class="sidebar-agent-menu__action sidebar-agent-menu__settings"
            tabindex="-1"
            data-form-control
            [attr.aria-label]="'agentChip.namedSettings' | t: { name: label() }"
            (click)="use($event, settings())"
          >
            <svg [appIcon]="icons.settings"></svg>
          </button>
        }
      </span>
    </span>
  `,
  styleUrl: "./styles/agent-menu.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarAgentRow {
  readonly agent = input.required<GatewayAgentRow>();
  readonly identities = input.required<AgentIdentities>();
  readonly label = input.required<string>();
  readonly unread = input(false);
  /** The Gateway is still creating it. */
  readonly pending = input(false);
  readonly settings = input.required<() => void>();
  /** Undefined while nobody can make templates here. */
  readonly share = input<() => void>();

  protected readonly icons = { share: iconFor("share"), settings: iconFor("settings") };
  protected readonly picture = computed(() => agentPicture(this.agent(), this.identities()));

  /** The row itself must not be chosen too. */
  protected use(event: Event, run: () => void): void {
    event.preventDefault();
    event.stopPropagation();
    run();
  }
}

const GROUP_SIZE = 4;

/** "All agents", with the pictures of the first ones. */
@Component({
  selector: "app-sidebar-all-agents-row",
  imports: [AgentIdentityAvatar, TranslatePipe],
  template: `
    <span class="sidebar-agent-menu__agent-row">
      <span
        class="sidebar-agent-menu__agent-avatar sidebar-agent-menu__avatar-group"
        aria-hidden="true"
        [class.sidebar-agent-menu__avatar-group--pair]="agents().length === 2"
        [class.sidebar-agent-menu__avatar-group--triple]="agents().length === 3"
      >
        @for (picture of pictures(); track picture.id) {
          <span class="sidebar-agent-menu__group-item">
            <openclaw-agent-identity-avatar class="agent-select__avatar" [agent]="picture" />
          </span>
        }
        @if (more()) {
          <span class="sidebar-agent-menu__group-item sidebar-agent-menu__group-count"
            >{{ more() }}+</span
          >
        }
      </span>
      <span class="agent-select__option-copy">
        <span class="agent-select__option-label">{{ "agentChip.showAll" | t }}</span>
      </span>
    </span>
  `,
  styleUrl: "./styles/agent-menu.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarAllAgentsRow {
  readonly agents = input.required<readonly GatewayAgentRow[]>();
  readonly identities = input.required<AgentIdentities>();

  protected readonly pictures = computed(() => {
    const agents = this.agents();
    const count = agents.length > GROUP_SIZE ? GROUP_SIZE - 1 : GROUP_SIZE;
    return agents.slice(0, count).map((agent) => agentPicture(agent, this.identities()));
  });
  protected readonly more = computed(() => this.agents().length - this.pictures().length);
}

/** The row that asks for a new agent, or says that one is on its way. */
@Component({
  selector: "app-sidebar-create-agent-row",
  imports: [IconDirective, TranslatePipe],
  template: `
    <span class="sidebar-agent-menu__agent-row">
      <span class="sidebar-agent-menu__create-icon" aria-hidden="true">
        <svg [appIcon]="icon"></svg>
      </span>
      <span class="agent-select__option-copy">
        <span class="agent-select__option-label" [attr.role]="pending() ? 'status' : null">{{
          (pending() ? "agentChip.creatingAgent" : "agentChip.createAgent") | t
        }}</span>
      </span>
    </span>
  `,
  styleUrl: "./styles/agent-menu.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarCreateAgentRow {
  readonly pending = input(false);

  protected readonly icon = iconFor("circlePlus");
}
