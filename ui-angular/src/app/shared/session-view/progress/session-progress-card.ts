import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  viewChild,
} from "@angular/core";
import type { ProgressCard, SessionRunStatus } from "@openclaw/gateway-protocol";
import type { SessionProgressCardRefreshAction } from "@ui/components/session-progress-card.ts";
import type { SessionProgressCardRuntime } from "@ui/lib/session-progress-runtime.ts";
import { MarkdownStyles } from "../../content-views/markdown-styles";
import { BoardProgressCard } from "./board-progress-card";
import { ComposerProgressCard } from "./composer-progress-card";
import { DetailsProgressCard } from "./details-progress-card";
import { presentProgressCard, type ProgressCardState } from "./progress-card-content";
import type { ProgressCardMenuOptions } from "./progress-card-menu";
import type { ComposerProgressDisclosureContext } from "./progress-disclosure";
import { SessionProgressStyles } from "./progress-styles";

/**
 * What an agent says about its work: a note and steps. On a board, above the composer, or as a
 * section of the panel beside the chat. Without a card it draws nothing.
 *
 *     <app-session-progress-card placement="composer" [card]="progress.card"
 *       [refreshAction]="progress.refresh" [composerDisclosureContext]="progress.disclosure" … />
 */
@Component({
  selector: "app-session-progress-card",
  imports: [
    BoardProgressCard,
    ComposerProgressCard,
    DetailsProgressCard,
    MarkdownStyles,
    SessionProgressStyles,
  ],
  template: `
    @if (presentation(); as shown) {
      <app-markdown-styles />
      <app-session-progress-styles />
      @switch (placement()) {
        @case ("composer") {
          <app-composer-progress-card
            [state]="shown.state"
            [view]="shown.view"
            [presented]="presented()"
            [startsCollapsed]="collapseComposerByDefault()"
            [disclosureContext]="composerDisclosureContext()"
            [refreshAction]="refreshAction()"
            [onDismiss]="onDismiss()"
            [onClearSaved]="onClearSaved()"
            [menuOptions]="menuOptions()"
          />
        }
        @case ("details") {
          <app-details-progress-card
            [state]="shown.state"
            [view]="shown.view"
            [presented]="presented()"
            [desktopDetails]="desktopDetails()"
            [startsCollapsed]="collapseComposerByDefault()"
            [disclosureContext]="composerDisclosureContext()"
            [refreshAction]="refreshAction()"
            [reserveRefresh]="reserveRefresh()"
            [onDismiss]="onDismiss()"
            [onClearSaved]="onClearSaved()"
            [menuOptions]="menuOptions()"
          />
        }
        @default {
          <app-board-progress-card
            [state]="shown.state"
            [view]="shown.view"
            [onDismiss]="onDismiss()"
          />
        }
      }
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionProgressCard {
  readonly card = input.required<ProgressCard | null | undefined>();
  readonly placement = input.required<"board" | "composer" | "details">();
  readonly desktopDetails = input(false, { transform: booleanAttribute });
  readonly sessionStatus = input<SessionRunStatus>();
  readonly startedAt = input<number>();
  readonly endedAt = input<number>();
  /** Without it the run counts as active. */
  readonly hasActiveRun = input<boolean>();
  readonly runtime = input<SessionProgressCardRuntime>();
  readonly collapseComposerByDefault = input(false, { transform: booleanAttribute });
  readonly composerDisclosureContext = input<ComposerProgressDisclosureContext>();
  readonly refreshAction = input<SessionProgressCardRefreshAction>();
  readonly reserveRefresh = input(false, { transform: booleanAttribute });
  readonly menuOptions = input<ProgressCardMenuOptions>();
  /** Functions and not outputs, because a missing one takes its button away. */
  readonly onDismiss = input<(card: ProgressCard) => void>();
  readonly onClearSaved = input<(card: ProgressCard) => void>();
  /** False while the view around the card is kept but not shown, such as a pane in the back. */
  readonly presented = input(true, { transform: booleanAttribute });

  private readonly composer = viewChild(ComposerProgressCard);
  private readonly details = viewChild(DetailsProgressCard);
  /** The menu of the card, for a view that opens it from elsewhere. */
  readonly menu = computed(() => (this.composer() ?? this.details())?.menu().menu());

  protected readonly presentation = computed(() => {
    const card = this.card();
    if (!card) {
      return null;
    }
    const state: ProgressCardState = {
      card,
      sessionStatus: this.sessionStatus(),
      startedAt: this.startedAt(),
      endedAt: this.endedAt(),
      hasActiveRun: this.hasActiveRun(),
      runtime: this.runtime(),
    };
    return { state, view: presentProgressCard(state) };
  });
}
