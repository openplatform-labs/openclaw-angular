import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { MarkdownView } from "../../../../shared/content-views/markdown-view";
import { Button } from "../../../../shared/ui/button";
import type { LogbookActions } from "../state/logbook-actions";
import type { LogbookModel } from "../state/logbook-state";

/** The day as a text for the daily standup, written on request. */
@Component({
  selector: "app-logbook-standup",
  imports: [Button, MarkdownView, TranslatePipe],
  template: `
    <section class="logbook-side__card">
      <div class="logbook-side__card-header">
        <h2 class="card-title">{{ "logbook.standup.title" | t }}</h2>
        <button
          appButton
          type="button"
          kind="tertiary"
          [busy]="busy()"
          [disabled]="model().offline"
          [attr.aria-disabled]="busy() ? 'true' : null"
          (click)="actions().createStandup(model().state.standup !== null)"
        >
          {{ (model().state.standup ? "logbook.standup.refresh" : "logbook.standup.generate") | t }}
        </button>
      </div>
      @if (model().state.standup; as standup) {
        <app-markdown-view class="logbook-standup__body" [source]="standup.text" />
      } @else {
        <p class="card-sub">{{ "logbook.standup.empty" | t }}</p>
      }
    </section>
  `,
  styleUrl: "./side-card.css",
  styles: `
    .logbook-standup__body {
      --chat-text-size: calc(13px * var(--control-ui-text-scale, 1));

      user-select: text;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LogbookStandup {
  readonly model = input.required<LogbookModel>();
  readonly actions = input.required<LogbookActions>();
  protected readonly busy = computed(
    () => this.actions().standupPending() || this.model().state.standupLoading,
  );
}
