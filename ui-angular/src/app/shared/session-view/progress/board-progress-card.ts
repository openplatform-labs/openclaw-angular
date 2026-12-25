import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type { ProgressCard } from "@openclaw/gateway-protocol";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconButton } from "../../ui/icon-button";
import { iconFor } from "../../ui/icons";
import {
  CardActivity,
  ProgressRuntime,
  Steps,
  type ProgressCardState,
  type ProgressCardView,
} from "./progress-card-content";
import { ProgressCardMarkdown } from "./progress-card-markdown";

/** The progress of a session on a board or in a plugin. */
@Component({
  selector: "app-board-progress-card",
  imports: [
    CardActivity,
    IconButton,
    ProgressCardMarkdown,
    ProgressRuntime,
    Steps,
    TranslatePipe,
  ],
  template: `
    @let card = state().card;
    <section
      class="session-progress-card session-progress-card--board"
      data-progress-card-placement="board"
      [attr.aria-label]="view().countLabel"
    >
      <div class="session-progress-card__heading">
        <span>{{ "sessionProgressCard.title" | t }}</span>
        <span class="session-progress-card__heading-actions">
          <span [appCardActivity]="view()"></span>
          @if (onDismiss(); as dismiss) {
            <button
              appIconButton
              class="session-progress-card__dismiss"
              [label]="'sessionProgressCard.dismiss' | t"
              [icon]="closeIcon"
              (click)="hide($event, dismiss)"
            ></button>
          }
        </span>
      </div>
      @if (state().runtime; as runtime) {
        <span
          [appProgressRuntime]="runtime"
          [hasActiveRun]="state().hasActiveRun"
          [sessionStatus]="state().sessionStatus"
          [terminalOutcome]="view().runOutcome"
        ></span>
      }
      <div class="session-progress-card__body">
        @if (card.markdown; as markdown) {
          <app-progress-card-markdown [markdown]="markdown" />
        }
        @if (card.steps?.length) {
          <ol
            appProgressSteps
            [steps]="card.steps ?? []"
            [hasActiveRun]="view().hasCurrentRunActivity"
            [sessionStatus]="view().effectiveSessionStatus"
          ></ol>
        }
      </div>
    </section>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoardProgressCard {
  readonly state = input.required<ProgressCardState>();
  readonly view = input.required<ProgressCardView>();
  readonly onDismiss = input<(card: ProgressCard) => void>();

  protected readonly closeIcon = iconFor("x");

  protected hide(event: Event, dismiss: (card: ProgressCard) => void): void {
    event.preventDefault();
    event.stopPropagation();
    dismiss(this.state().card);
  }
}
