import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from "@angular/core";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { resolveNewSessionShortcut } from "@ui/lib/keyboard-shortcut-contract.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { readSessionMethodAccess } from "@ui/lib/session-method-access.ts";
import { normalizeAgentId } from "@ui/lib/sessions/session-key.ts";
import { newSessionSearch, type NewSessionTarget } from "@ui/pages/new-session/location.ts";
import { subscribableSignal } from "../../../core/adapters/owner-signal";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { iconFor, type IconName } from "../../../shared/ui/icons";
import { ShortcutHint } from "../../../shared/ui/kbd";
import { SIDEBAR_HOST } from "./sidebar-context";

export type NewSessionRequest = { readonly agentId: string; readonly target?: NewSessionTarget };

/**
 * A link that starts a session. `linkClass` gives it the look of its place. With `disabledReason`
 * it leads nowhere, and its tooltip says why.
 */
@Component({
  selector: "app-new-session-link",
  imports: [IconDirective, ShortcutHint, Tooltip],
  template: `
    <a
      role="link"
      [class]="linkClass()"
      [appTooltip]="showTooltip() ? (disabledReason() ?? (showShortcut() ? hint : text())) : null"
      [appTooltipOptions]="{ pointerThrough: true }"
      [attr.href]="disabledReason() ? null : href()"
      [attr.aria-label]="label()"
      [attr.aria-disabled]="disabledReason() ? true : null"
      [attr.tabindex]="disabledReason() ? -1 : null"
      (contextmenu)="$event.stopPropagation()"
      (click)="openHere($event)"
    >
      <svg [appIcon]="glyph()"></svg>
      @if (showLabel()) {
        <span>{{ label() }}</span>
      }
    </a>
    <ng-template #hint><app-shortcut-hint [label]="label()" [combo]="shortcut" /></ng-template>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewSessionLink {
  readonly basePath = input.required<string>();
  readonly agentId = input.required<string>();
  readonly target = input<NewSessionTarget>();
  readonly linkClass = input("");
  readonly label = input.required<string>();
  readonly tooltip = input<string>();
  readonly disabledReason = input<string>();
  readonly showShortcut = input(false, { transform: booleanAttribute });
  readonly showTooltip = input(true, { transform: booleanAttribute });
  readonly showLabel = input(false, { transform: booleanAttribute });
  readonly icon = input<IconName>("plus");
  /** A plain click. One with a modifier opens the address as any link does. */
  readonly open = output<NewSessionRequest>();

  protected readonly shortcut = resolveNewSessionShortcut();
  protected readonly glyph = computed(() => iconFor(this.icon()));
  protected readonly text = computed(() => this.tooltip() ?? this.label());
  protected readonly href = computed(() => {
    const search = newSessionSearch(this.agentId(), this.target());
    return `${pathForRoute("new-session", this.basePath())}${search}`;
  });

  protected openHere(event: MouseEvent): void {
    if (this.disabledReason()) {
      event.preventDefault();
      return;
    }
    handleNavigationClick(event, () =>
      this.open.emit({ agentId: this.agentId(), target: this.target() }),
    );
  }
}

/** Starts a session with the selected agent, anywhere in the application. */
@Component({
  selector: "app-context-new-session-action",
  imports: [NewSessionLink],
  template: `
    <app-new-session-link
      showShortcut
      [basePath]="context.basePath"
      [agentId]="agent()"
      [linkClass]="linkClass()"
      [label]="text()"
      [showTooltip]="showTooltip()"
      [showLabel]="showLabel()"
      [icon]="icon()"
      [disabledReason]="disabledReason()"
      (open)="start($event.agentId)"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContextNewSessionAction {
  readonly linkClass = input("");
  /** By default the selected agent. */
  readonly agentId = input<string>();
  readonly label = input<string>();
  readonly showTooltip = input(true, { transform: booleanAttribute });
  readonly showLabel = input(false, { transform: booleanAttribute });
  readonly icon = input<IconName>("plus");

  protected readonly context = inject(APPLICATION_CONTEXT);
  private readonly gateway = subscribableSignal(
    () => this.context.gateway,
    ({ snapshot }) => snapshot,
  );
  private readonly selected = subscribableSignal(
    () => this.context.agentSelection,
    ({ state }) => state.selectedId,
  );
  protected readonly text = computed(() => this.label() ?? t("agentChip.newConversation"));
  protected readonly agent = computed(
    () => this.agentId() ?? normalizeAgentId(this.selected() ?? this.gateway()?.assistantAgentId),
  );
  protected readonly disabledReason = computed(() => {
    this.gateway();
    const access = this.access();
    return access.allowed ? undefined : access.reason;
  });

  protected start(agentId: string): void {
    if (this.access().allowed) {
      this.context.navigate("new-session", { search: newSessionSearch(agentId) });
    }
  }

  private access() {
    return readSessionMethodAccess(this.context.gateway.snapshot, {
      method: "sessions.create",
      params: {},
      sessionScope: true,
      missingScopeReasonKey: "sessionsView.createPermissionDenied",
    });
  }
}

/** Starts a session with the agent that the sidebar shows. */
@Component({
  selector: "app-sidebar-new-session-action",
  imports: [NewSessionLink],
  template: `
    <app-new-session-link
      showShortcut
      [basePath]="host.owner.basePath"
      [agentId]="agentId()"
      [linkClass]="linkClass()"
      [label]="label()"
      [disabledReason]="disabledReason()"
      (open)="host.owner.requestOpenNewSession($event.agentId)"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarNewSessionAction {
  readonly linkClass = input.required<string>();

  protected readonly host = inject(SIDEBAR_HOST);
  protected readonly label = () => t("agentChip.newConversation");
  protected readonly agentId = this.host.select((owner) => owner.expandedAgentId());
  protected readonly disabledReason = this.host.select((owner) => {
    const access = owner.readNewSessionAccess();
    return access.allowed ? undefined : access.reason;
  });
}
