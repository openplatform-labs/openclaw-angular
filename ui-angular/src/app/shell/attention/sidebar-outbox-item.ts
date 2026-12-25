import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  type OnInit,
  ViewEncapsulation,
} from "@angular/core";
import type { ApplicationContext } from "@ui/app/context-types.ts";
import type { SidebarInboxEntry } from "@ui/components/sidebar-attention-entries.ts";
import { registerSidebarAttentionEnglish } from "@ui/i18n/locales/en-sidebar-attention.ts";
import { normalizeAgentLabel } from "@ui/lib/agents/display.ts";
import { clampText } from "@ui/lib/format.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { findUiSessionRow, sessionNavigationTarget } from "@ui/lib/sessions/route-navigation.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { storeSignal } from "../../core/state/store-signal";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { Tooltip } from "../../shared/floating/tooltip.directive";
import { Button } from "../../shared/ui/button";
import { iconFor } from "../../shared/ui/icons";
import { SidebarAttentionFocusTarget } from "../approvals/sidebar-attention-focus";

registerEnglishCatalog(registerSidebarAttentionEnglish);

export type SidebarOutboxEntry = Extract<SidebarInboxEntry, { type: "outbox" }>;

/** A message that could not be sent, with the way back to its conversation. */
@Component({
  selector: "app-sidebar-outbox-item",
  imports: [Button, IconDirective, SidebarAttentionFocusTarget, Tooltip, TranslatePipe],
  template: `
    <article
      [class]="'sidebar-issues-panel__details sidebar-issues-panel__details--' + entry().severity"
      data-attention-kind="outbox"
      [attr.data-outbox-id]="entry().id"
    >
      <div class="sidebar-issues-panel__summary sidebar-outbox-row">
        <span class="sidebar-issues-panel__icon" aria-hidden="true">
          <svg [appIcon]="icon"></svg>
        </span>
        <div class="sidebar-issues-panel__content">
          <span class="sidebar-issues-panel__entity">{{ view().label }}</span>
          <span class="sidebar-outbox-row__meta">
            <span class="sidebar-issues-panel__state" [attr.title]="view().scope">{{
              view().scope
            }}</span>
            @if (view().offline) {
              <span class="sidebar-outbox-row__offline"
                ><span aria-hidden="true">·</span> {{ "attention.outbox.offline" | t }}</span
              >
            }
          </span>
        </div>
        <a
          appButton
          appSidebarAttentionFocus="row"
          kind="tertiary"
          class="sidebar-issues-panel__action sidebar-outbox-row__review"
          data-issue-row-focus
          [attr.href]="view().target.href"
          [attr.aria-label]="'attention.outbox.review' | t"
          [appTooltip]="view().guidance"
          (click)="review($event)"
          >{{ "attention.outbox.reviewShort" | t }}</a
        >
      </div>
    </article>
  `,
  styleUrls: ["./styles/sidebar-issues-rows.css", "./styles/sidebar-outbox-item.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarOutboxItem implements OnInit {
  readonly entry = input.required<SidebarOutboxEntry>();
  readonly navigate = input.required<ApplicationContext["navigate"]>();

  private readonly context = inject(APPLICATION_CONTEXT);
  protected readonly icon = iconFor("alertTriangle");
  private readonly connected = storeSignal(
    this.context.gateway,
    () => this.context.gateway.snapshot.phase === "connected",
  );
  private readonly agents = storeSignal(
    this.context.agents,
    () => this.context.agents.state.agentsList,
  );
  private readonly sessionChanges = storeSignal(this.context.sessions, () => undefined);
  private shown: (Scope & { entry: SidebarOutboxEntry }) | undefined;

  protected readonly view = computed(() => {
    const entry = this.entry();
    this.sessionChanges();
    const row = findUiSessionRow(this.context, entry.sessionKey, entry.agentId);
    const title =
      row &&
      [row.label, row.displayName, row.derivedTitle]
        .map((name) => name?.trim())
        .find((name) => name && name !== row.key && name !== entry.sessionKey);
    const conversation = clampText(title ?? t("attention.outbox.conversation"), 100);
    const agent = this.agents()?.agents.find((item) => item.id === entry.agentId);
    const offline = !this.connected();
    return {
      entry,
      offline,
      scope: agent
        ? `${clampText(normalizeAgentLabel(agent), 60)} · ${conversation}`
        : conversation,
      label: t(
        entry.held
          ? "attention.outbox.held"
          : entry.command
            ? "attention.outbox.commandFailed"
            : "attention.outbox.failed",
      ),
      guidance: [
        t("attention.outbox.reviewHint"),
        ...(offline ? [t("attention.outbox.offlineHint")] : []),
      ].join(" "),
      target: sessionNavigationTarget({
        context: this.context,
        face: "chat",
        sessionKey: entry.sessionKey,
        agentId: entry.agentId,
        row: row ?? null,
        exactKey: true,
        focusComposer: true,
      }),
    };
  });

  ngOnInit(): void {
    this.shown = { ...this.scope(), entry: this.entry() };
  }

  protected review(event: MouseEvent): void {
    handleNavigationClick(event, () => {
      if (!this.isCurrent()) {
        return;
      }
      const { target, entry } = this.view();
      this.navigate()("chat", target.options);
      if (entry.dismissal) {
        this.context.sidebarAttention.dismiss(entry.dismissal);
      }
    });
  }

  /** The row belongs to the connection and to the message that it was drawn for. */
  private isCurrent(): boolean {
    const { shown } = this;
    const { connectionRevision, recoveryScope } = this.scope();
    return (
      shown !== undefined &&
      shown.connectionRevision === connectionRevision &&
      shown.recoveryScope === recoveryScope &&
      this.context.sidebarAttention.entries.some(
        (current) =>
          current.type === "outbox" &&
          current.id === shown.entry.id &&
          current.sessionKey === shown.entry.sessionKey &&
          current.agentId === shown.entry.agentId,
      )
    );
  }

  private scope(): Scope {
    const { connectionRevision, snapshot } = this.context.gateway;
    return { connectionRevision, recoveryScope: snapshot.client?.recoveryScope };
  }
}

type Scope = { connectionRevision: number; recoveryScope: string | undefined };
