import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from "@angular/core";
import type { ApplicationContext } from "@ui/app/context-types.ts";
import type { ExecApprovalRequest } from "@ui/app/exec-approval.ts";
import { shouldHandleNavigationClick } from "@ui/lib/navigation-click.ts";
import { sessionNavigationTarget } from "@ui/lib/sessions/route-navigation.ts";
import { areUiSessionKeysEquivalent } from "@ui/lib/sessions/session-key.ts";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { storeSignal } from "../../core/state/store-signal";
import {
  type SidebarApprovalDecision,
  SidebarApprovalRow,
} from "../approvals/sidebar-approval-row";

/** A request for approval in the inbox, with what the gateway says about it at the moment. */
@Component({
  selector: "app-sidebar-approval-item",
  imports: [SidebarApprovalRow],
  template: `
    <openclaw-sidebar-approval-row
      [approval]="approval()"
      [busy]="pending() || overlays().approvalBusy"
      [connected]="connected()"
      [canGrant]="overlays().approvalCanGrant"
      [error]="overlays().approvalErrors.get(approval().id) ?? null"
      [openSessionHref]="session()?.href"
      [sessionTitle]="session()?.title"
      (decision)="decision.emit($event)"
      (openSession)="open($event)"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarApprovalItem {
  readonly approval = input.required<ExecApprovalRequest>();
  /** A decision about any request is on its way. */
  readonly pending = input(false, { transform: booleanAttribute });
  readonly navigate = input.required<ApplicationContext["navigate"]>();
  readonly decision = output<SidebarApprovalDecision>();

  private readonly context = inject(APPLICATION_CONTEXT);
  protected readonly overlays = storeSignal(
    this.context.overlays,
    () => this.context.overlays.snapshot,
  );
  protected readonly connected = storeSignal(
    this.context.gateway,
    () => this.context.gateway.snapshot.phase === "connected",
    { equal: Object.is },
  );
  private readonly sessions = storeSignal(
    this.context.sessions,
    () => this.context.sessions.state.result?.sessions,
  );
  private readonly agents = storeSignal(
    this.context.agents,
    () => this.context.agents.state.agentsList,
  );
  protected readonly session = computed(() => {
    const key = this.approval().request.sessionKey?.trim();
    if (!key) {
      return null;
    }
    this.agents();
    const row = this.sessions()?.find((candidate) =>
      areUiSessionKeysEquivalent(candidate.key, key),
    );
    const { href, options } = sessionNavigationTarget({
      context: this.context,
      face: "chat",
      sessionKey: key,
    });
    return { href, options, title: row?.displayName?.trim() || row?.label?.trim() };
  });

  protected open(event: MouseEvent): void {
    if (!shouldHandleNavigationClick(event)) {
      return;
    }
    event.preventDefault();
    const session = this.session();
    if (session) {
      this.navigate()("chat", session.options);
    }
  }
}
