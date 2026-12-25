import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import type { SessionRouteCandidate } from "@ui/pages/chat/session-route-data.ts";
import { GuestWelcomeStatus } from "../../../chat/composer/shell/status/composer-status-view";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { Button } from "../../../shared/ui/button";
import { PanelErrorState } from "../../../shared/ui/lazy-view-error";
import { RouteNotFound } from "../../../shell/outlet/route-not-found.component";
import { type ChatRouteView, createSessionRouteChoices } from "../route-page";

/** The sessions that a short address can mean. Source: ui/src/pages/chat/session-route-choices.tsx. */
@Component({
  selector: "app-session-route-choices",
  template: `
    <ul>
      @for (choice of sessions.choices(); track choice.href) {
        <li>
          <a [href]="choice.href">{{ choice.displayName }}</a>
          <small>
            <span [title]="choice.sourceTitle">{{ choice.source }}</span>
            <span aria-hidden="true"> · </span>
            <span>{{ choice.idPrefix }}</span>
          </small>
        </li>
      }
    </ul>
  `,
  styles: `
    ul {
      display: grid;
      gap: var(--space-3);
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      display: grid;
      gap: 2px;
      justify-items: start;
      min-width: 0;
    }

    small {
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionRouteChoices {
  readonly candidates = input.required<readonly SessionRouteCandidate[]>();

  protected readonly sessions = createSessionRouteChoices(this.candidates);
}

/** Why the address opens no session, and where to go on. Port of ui/src/pages/chat/route-view.tsx. */
@Component({
  selector: "app-chat-route-state",
  imports: [
    Button,
    GuestWelcomeStatus,
    InlineAlert,
    PanelErrorState,
    RouteNotFound,
    SessionRouteChoices,
  ],
  template: `
    @let shown = view();
    @switch (shown.kind) {
      @case ("ambiguous") {
        <section>
          <h2>{{ shown.title }}</h2>
          <p>{{ shown.explanation }}</p>
          <app-session-route-choices [candidates]="shown.candidates" />
          @if (shown.note) {
            <p>
              <small>{{ shown.note }}</small>
            </p>
          }
        </section>
      }
      @case ("route-error") {
        <app-inline-alert tone="danger">{{ shown.message }}</app-inline-alert>
      }
      @case ("not-found") {
        <app-route-not-found />
      }
      @default {
        @if (state(); as state) {
          @if (guestWelcome(); as owner) {
            <app-guest-welcome-status [owner]="owner" />
          }
          <app-panel-error-state
            class="session-route-not-found"
            role="status"
            [heading]="state.title"
            [subtitle]="state.explanation"
          >
            @for (action of state.actions; track action.label; let first = $first) {
              <button
                appButton
                type="button"
                size="md"
                [kind]="first ? 'primary' : 'secondary'"
                (click)="action.run()"
              >
                {{ action.label }}
              </button>
            }
          </app-panel-error-state>
        }
      }
    }
  `,
  styles: `
    :host {
      display: flex;
      flex: 1 1 auto;
      flex-direction: column;
      gap: var(--space-4);
      min-width: 0;
      padding: 24px;
    }

    :host([embedded]) {
      flex: none;
      padding: 0;
    }

    section {
      display: grid;
      gap: var(--space-3);
      width: min(100%, 40rem);
      margin-inline: auto;
      padding: 20px;
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      background: var(--card);
      overflow-wrap: anywhere;
    }

    h2,
    p {
      margin: 0;
    }

    h2 {
      color: var(--text-strong);
      font-size: var(--control-ui-text-lg);
    }

    p {
      color: var(--muted);
    }

    .session-route-not-found {
      width: min(440px, 100%);
      text-wrap: balance;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatRouteState {
  readonly view = input.required<ChatRouteView>();

  private readonly context = inject(APPLICATION_CONTEXT);
  protected readonly state = computed(() => {
    const view = this.view();
    return view.kind === "missing-session" || view.kind === "unavailable-home" ? view : undefined;
  });
  /** A guest without a session of their own may still get one. */
  protected readonly guestWelcome = computed(() =>
    this.view().kind === "unavailable-home" ? this.context.guestWelcome : undefined,
  );
}
