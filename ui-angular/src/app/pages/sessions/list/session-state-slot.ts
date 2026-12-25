import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { sessionRowState } from "./session-row-model";

/** What a session does, or `idle`, for example how long ago it did something. */
@Component({
  selector: "app-session-state-slot",
  imports: [IconDirective, TranslatePipe],
  template: `
    @switch (state()) {
      @case ("running") {
        <span
          class="spinner"
          role="img"
          [attr.aria-label]="'sessionsView.statusRunning' | t"
        ></span>
      }
      @case ("queued") {
        <span>{{ "sessionsView.statusQueued" | t }}</span>
      }
      @case ("failed") {
        <span class="error" role="img" [attr.aria-label]="'sessionsView.statusFailed' | t"
          ><svg [appIcon]="alert"></svg
        ></span>
      }
      @case ("unread") {
        <span class="unread" role="img" [attr.aria-label]="'sessionsView.unread' | t"></span>
      }
      @default {
        <span class="time">{{ idle() }}</span>
      }
    }
  `,
  host: { class: "session-row__state", "[attr.data-state]": "state()" },
  // From ui/src/styles/sessions.css.
  styles: `
    :host {
      display: flex;
      align-items: center;
    }

    .spinner {
      width: 14px;
      height: 14px;
      margin-inline-end: 1px;
      background: var(--muted-strong);
      mask: var(--spinner-mask-small) center / 100% 100% no-repeat;
      animation: session-row-spin 900ms linear infinite;
    }

    @keyframes session-row-spin {
      to {
        rotate: 360deg;
      }
    }

    .error {
      display: flex;
      color: var(--danger);

      svg {
        width: 16px;
        height: 16px;
      }
    }

    .unread {
      width: 8px;
      height: 8px;
      margin-inline-end: 4px;
      border-radius: var(--radius-full);
      background: var(--accent);
    }

    @media (prefers-reduced-motion: reduce) {
      .spinner {
        rotate: 40deg;
        animation: none;
      }
    }

    @media (forced-colors: active) {
      .spinner,
      .unread {
        background: Highlight;
        forced-color-adjust: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionStateSlot {
  readonly row = input.required<GatewaySessionRow>();
  readonly unread = input.required<boolean>();
  readonly idle = input.required<string>();
  readonly showQueued = input(false);

  protected readonly alert = iconFor("circleAlert");
  protected readonly state = computed(() =>
    sessionRowState(this.row(), this.unread(), this.showQueued()),
  );
}
