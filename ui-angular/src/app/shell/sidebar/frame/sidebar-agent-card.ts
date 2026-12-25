import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  inject,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { hasSameOriginGatewayTransport } from "@ui/dev-gateway.ts";
import { normalizeAgentLabel, resolveAgentTextAvatar } from "@ui/lib/agents/display.ts";
import { resolveAgentAvatarUrl } from "@ui/lib/avatar.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { AgentIdentityAvatar } from "../../../shared/identity/agent-identity-avatar";
import type { SidebarOwner } from "../session-data/sidebar-owner";
import { GatewayIdentityPlaceholder } from "./gateway-skeleton";
import { SIDEBAR_HOST } from "./sidebar-context";
import { SidebarMenuTitle } from "./sidebar-menu-title";
import { SidebarWorkspaceHeader } from "./sidebar-workspace-header";

export type AgentCardView = NonNullable<ReturnType<typeof readAgentCard>>;

/** The agent whose sessions the sidebar lists. The button opens the menu of agents. */
@Component({
  selector: "openclaw-sidebar-agent-card",
  imports: [AgentIdentityAvatar, GatewayIdentityPlaceholder, SidebarMenuTitle, TranslatePipe],
  template: `
    <div
      class="sidebar-agent-card sidebar-agent-card--rail"
      [class.sidebar-agent-card--open]="open()"
    >
      <button
        #trigger
        type="button"
        class="sidebar-agent-card__main"
        aria-haspopup="menu"
        [attr.aria-expanded]="open()"
        [attr.aria-label]="label()"
        (pointermove)="card().agentCount > 1 && menus.scheduleAgentMenuHoverOpen(trigger, $event)"
        (pointerleave)="menus.handleAgentMenuTriggerPointerLeave()"
        (pointerdown)="$event.stopPropagation()"
        (click)="$event.stopPropagation(); menus.toggleAgentMenu(trigger)"
      >
        <span
          class="sidebar-agent-card__avatar"
          [class.sidebar-agent-card__avatar--environment]="card().environment"
        >
          @if (card().pending) {
            <app-gateway-identity-placeholder kind="agent" />
          } @else {
            <openclaw-agent-identity-avatar [agent]="card().agent" />
          }
          @if (card().unread && !open()) {
            <span
              class="session-unread-dot sidebar-agent-card__menu-unread"
              role="img"
              [attr.aria-label]="'sessionsView.unread' | t"
            ></span>
          }
        </span>
        <span class="sidebar-agent-card__text">
          <app-sidebar-menu-title [name]="card().name" />
          @if (card().environment; as environment) {
            <span class="sidebar-agent-card__subtitle-row">
              <span class="control-ui-environment-pill">{{ environment }}</span>
            </span>
          }
        </span>
      </button>
    </div>
  `,
  styleUrl: "./styles/agent-card.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'", "(contextmenu)": "openMenu($event)" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarAgentCard {
  readonly card = input.required<AgentCardView>();

  protected readonly menus = inject(SIDEBAR_HOST).menus;
  private readonly trigger = viewChild.required<ElementRef<HTMLElement>>("trigger");
  protected readonly open = computed(() => this.menus.agentMenuPosition !== null);
  protected readonly label = computed(() => {
    const { name, agentCount } = this.card();
    return `${name} · ${t(agentCount > 1 ? "agentChip.switchAgent" : "agentChip.menuLabel")}`;
  });

  protected openMenu(event: MouseEvent): void {
    event.preventDefault();
    if (!this.open()) {
      this.menus.toggleAgentMenu(this.trigger().nativeElement);
    }
  }
}

/** The agent of the sidebar, or the workspace when it lists the sessions of all agents. */
@Component({
  selector: "app-sidebar-identity",
  imports: [SidebarAgentCard, SidebarWorkspaceHeader],
  template: `
    @if (card(); as card) {
      <openclaw-sidebar-agent-card [card]="card" />
    } @else {
      <app-sidebar-workspace-header />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarIdentity {
  protected readonly card = inject(SIDEBAR_HOST).select(
    readAgentCard,
    (a, b) => JSON.stringify(a) === JSON.stringify(b),
  );
}

function readAgentCard(owner: SidebarOwner) {
  if (owner.sidebarAgentsMode === "roster") {
    return null;
  }
  const { gateway, config } = owner.sessionDataContext;
  const { activeId, agent: listed, agents, identity } = owner.activeChipAgent();
  // The Gateway names its assistant in the page before the list of agents has arrived.
  const served = hasSameOriginGatewayTransport(gateway.connection.gatewayUrl)
    ? config.current.assistantIdentity
    : undefined;
  const servedAgent = served?.agentId === activeId ? served : undefined;
  const agent =
    listed ??
    (servedAgent && {
      id: activeId,
      name: servedAgent.name,
      identity: { avatar: servedAgent.avatar ?? undefined },
    });
  const { sidebarSnapshot: saved } = owner;
  const cached = saved?.mode === "chip" && saved.brand.agentId === activeId ? saved.brand : null;
  if (!agent && !cached) {
    return null;
  }
  const avatar = cached ? cached.avatar : agent ? resolveAgentAvatarUrl(agent, identity) : null;
  const authenticated = Boolean(
    gateway.snapshot.hello ||
    gateway.connection.token.trim() ||
    gateway.connection.password.trim() ||
    servedAgent,
  );
  return {
    name: cached?.name ?? (agent ? normalizeAgentLabel(agent, identity) : ""),
    agentCount: agents.length,
    unread: owner.otherAgentsHaveUnread(agents),
    pending: owner.connectionPending,
    environment: config.current.environment?.label,
    agent: {
      id: activeId,
      avatar,
      textAvatar: cached
        ? (cached.textAvatar ?? null)
        : agent
          ? resolveAgentTextAvatar(agent, identity)
          : null,
      pending: Boolean(avatar?.startsWith("/")) && !authenticated,
    },
  };
}
