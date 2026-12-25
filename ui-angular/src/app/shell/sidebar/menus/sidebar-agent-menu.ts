import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  untracked,
  viewChild,
} from "@angular/core";
import type { GatewayAgentRow } from "@ui/api/types.ts";
import { pathForAgentPanel } from "@ui/app-route-paths.ts";
import { patchSettings } from "@ui/app/settings.ts";
import { resolveAgentMenuSessionKey } from "@ui/components/sidebar-agent-menu-session-key.ts";
import { registerAgentCreationEnglish } from "@ui/i18n/locales/en-agent-creation.ts";
import { normalizeAgentLabel } from "@ui/lib/agents/display.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { normalizeAgentId } from "@ui/lib/sessions/session-key.ts";
import { shareAgentAsTemplate } from "@ui/pages/templates/creator-owner.ts";
import { canCreateTemplateDraft } from "@ui/pages/templates/draft-navigation.ts";
import { subscribableSignal } from "../../../core/adapters/owner-signal";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import type { MenuEntry, MenuItem } from "../../../shared/floating/menu";
import { agentCreationRefusal } from "../../../shared/identity/agent-creation-access";
import type { SidebarHost } from "../frame/sidebar-context";
import { ownerReader } from "../views/sidebar-view-host";
import { SidebarAgentRow, SidebarAllAgentsRow, SidebarCreateAgentRow } from "./agent-menu-rows";
import { SidebarDropdown } from "./sidebar-dropdown";
import { menusController, type AgentMenuPosition } from "./sidebar-menus";

registerEnglishCatalog(registerAgentCreationEnglish);

const AGENT = "agent:";
const ALL_AGENTS = "scope:all";
const NEW_AGENT = "command:new-agent";
const SWITCH_CLASS = "sidebar-agent-menu__agent-switch";

/** Switches between the agents, or to the sessions of all of them, and starts a new agent. */
@Component({
  selector: "app-sidebar-agent-menu",
  imports: [SidebarDropdown, TranslatePipe],
  template: `
    <app-sidebar-dropdown
      panelClass="sidebar-agent-menu"
      [label]="(rosterMode() ? 'agentChip.workspaceMenuLabel' : 'agentChip.menuLabel') | t"
      [position]="position()"
      [anchor]="menus().trigger('agent')"
      [focusOnOpen]="menus().agentMenuMode === 'click'"
      [items]="items()"
      (itemSelect)="choose($event)"
      (shown)="opened()"
      (closed)="menus().closeAgentMenu()"
      (pointerEntered)="menus().handleAgentMenuPointerEnter()"
      (pointerLeft)="menus().handleAgentMenuPointerLeave()"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarAgentMenu {
  readonly host = input.required<SidebarHost>();
  readonly position = input.required<AgentMenuPosition>();

  protected readonly menus = computed(() => menusController(this.host()));
  private readonly dropdown = viewChild.required(SidebarDropdown);
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly read = ownerReader(this.host, () => undefined);

  private readonly agentsState = subscribableSignal(
    () => this.context.agents,
    (agents) => agents.state,
  );
  private readonly refusal = subscribableSignal(
    () => this.context.gateway,
    (gateway) => agentCreationRefusal(gateway.snapshot),
  );
  private readonly connection = subscribableSignal(
    () => this.context.gateway,
    () => ({}),
  );
  private readonly runtimeConfig = subscribableSignal(
    () => this.context.runtimeConfig,
    () => ({}),
  );
  private readonly settings = subscribableSignal(
    () => this.context.theme,
    (theme) => theme.settings,
  );
  private readonly shareable = computed(() => {
    this.connection();
    this.runtimeConfig();
    return untracked(() => canCreateTemplateDraft(this.context));
  });

  private readonly view = this.read((owner) => {
    const chip = owner.activeChipAgent();
    return {
      activeId: chip.agent ? chip.activeId : "",
      agents: chip.agents,
      identities: chip.identities,
      roster: owner.sidebarAgentsMode === "roster",
      unread: new Map(
        chip.agents.map(({ id }) => [normalizeAgentId(id), owner.agentUnreadCount(id)]),
      ),
    };
  });
  protected readonly rosterMode = computed(() => this.view().roster);
  private readonly pending = computed(() => this.agentsState()?.pendingAgent);
  /** The agent that is new here comes first, also while the Gateway still creates it. */
  private readonly agents = computed((): readonly GatewayAgentRow[] => {
    const pending = this.pending();
    const { agents } = this.view();
    const roster = pending
      ? [pending, ...agents.filter((agent) => normalizeAgentId(agent.id) !== pending.id)]
      : agents;
    const first =
      pending?.id ??
      this.agentsState()?.recentlyCreatedAgentId ??
      this.settings()?.sidebarRecentlyCreatedAgentId;
    return first === undefined
      ? roster
      : roster.toSorted((a, b) => Number(b.id === first) - Number(a.id === first));
  });
  private readonly allAgentsScope = computed(() => this.rosterMode() && this.agents().length > 1);
  private readonly currentId = computed(() =>
    this.allAgentsScope() ? ALL_AGENTS : AGENT + encodeURIComponent(this.view().activeId),
  );
  /** Where the focus starts. A menu under a resting mouse does not take it. */
  private readonly focusedId = computed(() => {
    if (this.menus().agentMenuMode !== "click") {
      return undefined;
    }
    const rows = this.agents().map(({ id }) => AGENT + encodeURIComponent(normalizeAgentId(id)));
    const current = this.currentId();
    return current === ALL_AGENTS || rows.includes(current) ? current : rows[0];
  });

  protected readonly items = computed((): MenuEntry[] => {
    const heading: MenuEntry[] =
      this.view().agents.length > 0
        ? [{ kind: "heading", id: "agents-title", label: t("agentChip.agents") }]
        : [];
    return [
      ...heading,
      this.createRow(),
      {
        kind: "group",
        id: "agents",
        class: "sidebar-agent-menu__agent-list",
        items: [
          ...(this.agents().length > 1 ? [this.allAgentsRow()] : []),
          ...this.agents().map((agent) => this.agentRow(agent)),
        ],
      },
    ];
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const { menu } = this.dropdown();
      destroyRef.onDestroy(this.menus().mount("agent", { focusFirst: () => menu().focusFirst() }));
    });
  }

  protected opened(): void {
    this.dropdown().menu().itemElement(this.currentId())?.scrollIntoView?.({ block: "nearest" });
    this.menus().restoreFocusAfterAgentMenuHoverOpen();
  }

  protected choose(event: CustomEvent<MenuItem>): void {
    event.preventDefault();
    const { id } = event.detail;
    const menus = this.menus();
    if (id === NEW_AGENT) {
      menus.openAgentCreateDialog();
      return;
    }
    menus.closeAgentMenu({ restoreFocus: id === ALL_AGENTS && this.rosterMode() });
    if (id === ALL_AGENTS) {
      this.showAllAgents();
      return;
    }
    const { owner } = this.host();
    if (owner.sidebarAgentsMode === "roster") {
      patchSettings({ sidebarAgentsMode: "chip" });
    }
    owner.switchChipAgent(decodeURIComponent(id.slice(AGENT.length)), resolveAgentMenuSessionKey);
  }

  private showAllAgents(): void {
    const { owner } = this.host();
    const menus = this.menus();
    owner.navigationView = "sessions";
    this.context.navigation.update({ navCollapsed: false });
    patchSettings({ sidebarAgentsMode: "roster" });
    this.context.agentSelection.setScope(null);
    menus.afterRender(() => menus.focusAgentRoster?.());
  }

  private createRow(): MenuItem {
    const pending = this.pending() !== undefined;
    const reason = this.refusal() ?? undefined;
    return {
      id: NEW_AGENT,
      label: t("agentChip.createAgent"),
      class: "sidebar-agent-menu__create",
      content: { component: SidebarCreateAgentRow, inputs: { pending } },
      disabled: pending || reason !== undefined,
      focusableWhenDisabled: reason !== undefined && !pending,
      title: reason,
      attributes: { "aria-description": reason },
      closeOnSelect: false,
    };
  }

  private allAgentsRow(): MenuItem {
    const active = this.allAgentsScope();
    return {
      id: ALL_AGENTS,
      label: t("agentChip.showAll"),
      class: `${SWITCH_CLASS}${active ? ` ${SWITCH_CLASS}--active` : ""}`,
      content: {
        component: SidebarAllAgentsRow,
        inputs: { agents: this.agents(), identities: this.view().identities },
      },
      attributes: { "aria-current": active ? "true" : undefined },
      initialFocus: this.focusedId() === ALL_AGENTS,
    };
  }

  private agentRow(agent: GatewayAgentRow): MenuItem {
    const { activeId, identities, unread } = this.view();
    const agentId = normalizeAgentId(agent.id);
    const id = AGENT + encodeURIComponent(agentId);
    const label = normalizeAgentLabel(agent, identities.get(agentId) ?? null);
    const pending = this.pending()?.id === agentId;
    const active = agentId === activeId && !this.allAgentsScope();
    const hasUnread = agentId !== activeId && (unread.get(agentId) ?? 0) > 0;
    return {
      id,
      element: "div",
      label: hasUnread ? `${label} ${t("sessionsView.unread")}` : label,
      class: `${SWITCH_CLASS}${active ? ` ${SWITCH_CLASS}--active` : ""}`,
      content: {
        component: SidebarAgentRow,
        inputs: {
          agent,
          identities,
          label,
          pending,
          unread: hasUnread,
          share: this.shareable() ? () => this.shareAgent(agentId) : undefined,
          settings: () => this.openSettings(agentId),
        },
      },
      disabled: pending,
      attributes: { "aria-current": active ? "true" : undefined },
      initialFocus: this.focusedId() === id,
    };
  }

  private shareAgent(agentId: string): void {
    this.menus().closeAgentMenu();
    void shareAgentAsTemplate(this.context, agentId);
  }

  private openSettings(agentId: string): void {
    const { owner } = this.host();
    this.menus().closeAgentMenu();
    owner.onNavigate?.("agents", { pathname: pathForAgentPanel(agentId, null, owner.basePath) });
  }
}
