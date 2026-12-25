import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from "@angular/core";
import { scopedSessionArtifactKey } from "@ui/lib/sessions/session-key.ts";
import type { ChatDetailsProps } from "@ui/pages/chat/components/chat-details-types.ts";
import { sameScope } from "../../../core/adapters/owner-context";
import { flag } from "../../../shared/carbon/carbon-element";
import { ChatSummaryAutomations } from "../environment/chat-summary-automations";
import type { SessionAutomationInventory } from "../environment/session-automation-inventory";

/** The automations of the session, connected to its details. */
@Component({
  selector: "app-chat-details-automations",
  imports: [ChatSummaryAutomations],
  template: `
    @let details = props();
    <openclaw-chat-summary-automations
      [inventory]="inventory()"
      [presentationIdentity]="identity()"
      [desktop]="desktopView()"
      [gateway]="details?.pullRequestsGateway"
      [sessionKey]="sessionKey()"
      [presented]="presented()"
      [observing]="observing()"
      [cached]="desktop() ? details?.cachedDetails?.automations : undefined"
      [onDetailsSnapshot]="desktop() ? details?.onDetailsSnapshot : undefined"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetailsAutomations {
  readonly props = input<ChatDetailsProps>();
  readonly presented = input.required<boolean>();
  readonly observing = input<boolean>();
  readonly inventory = input<SessionAutomationInventory>();
  readonly desktop = input(false, { transform: flag });

  protected readonly identity = computed(
    () => {
      const details = this.props();
      return [
        details?.sessionKey,
        details?.currentAgentId,
        details?.selectedSession?.sessionId,
      ] as const;
    },
    { equal: sameScope },
  );
  protected readonly sessionKey = computed(() => {
    const details = this.props();
    return details
      ? scopedSessionArtifactKey(details.sessionKey, details.currentAgentId ?? undefined)
      : "";
  });
  private readonly expanded = linkedSignal({ source: this.identity, computation: () => true });
  protected readonly desktopView = computed(
    () =>
      this.desktop()
        ? {
            expanded: this.props()?.desktopDisclosures?.expanded.automations ?? this.expanded(),
            onExpandedChange: this.changeExpanded,
          }
        : undefined,
    { equal: (a, b) => a?.expanded === b?.expanded },
  );

  private readonly changeExpanded = (expanded: boolean) => {
    if (this.presented()) {
      this.expanded.set(expanded);
      this.props()?.desktopDisclosures?.onExpandedChange("automations", expanded);
    }
  };
}
