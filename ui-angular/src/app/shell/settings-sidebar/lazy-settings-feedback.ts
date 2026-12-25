import { NgComponentOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, type Type, ViewEncapsulation } from "@angular/core";
import { LazyPart } from "../outlet/lazy-part";

/**
 * What goes with every page of the settings: the state of the automatic save, floating at the
 * bottom of the page, and the way to the setting that the address names. Needs the ShellFrame.
 *
 * As a child of the grid `.shell` after the page, while `view().settingsTakeover`. The element is
 * the `.settings-save-status` of the original UI and places itself in the grid areas `content` and
 * `save-status`:
 *
 *     <app-lazy-settings-feedback [inert]="…" />
 */
@Component({
  selector: "app-lazy-settings-feedback",
  imports: [NgComponentOutlet],
  template: `
    @let state = feedback.state();
    @if (state.status === "ready") {
      <ng-container [ngComponentOutlet]="state.value" />
    }
  `,
  host: { class: "settings-save-status" },
  styles: `
    /* From settings.css of the original UI. */
    .settings-save-status {
      z-index: 1;
      grid-area: content;
      place-self: end center;
      max-width: calc(100% - 32px);
      margin-block-end: calc(16px + var(--shell-safe-area-bottom, 0px));
      pointer-events: none;

      &:has(.settings-save-indicator--failure) {
        grid-area: save-status;
        margin-block-start: 16px;
      }

      :is(.settings-save-indicator, .settings-save-indicator__error) {
        width: fit-content;
        max-width: min(420px, 100%);
        margin-inline: auto;
        padding: 6px 12px;
        border-radius: var(--menu-radius);
        background: var(--menu-surface);
        box-shadow: var(--menu-shadow);
        backdrop-filter: var(--menu-backdrop);
        font-size: var(--control-ui-text-xs);

        @media (forced-colors: active) {
          border: 1px solid CanvasText;
        }
      }

      .settings-save-indicator {
        color: var(--muted);
        transition: opacity 120ms ease-out;

        @starting-style {
          opacity: 0;
        }
      }

      .settings-save-indicator :is(button, a) {
        pointer-events: auto;
      }

      .settings-save-indicator--failure {
        width: 360px;
        max-width: 100%;
        padding: 10px 12px 12px;
        font-size: var(--control-ui-text-sm);
        line-height: 1.45;
        pointer-events: auto;
      }
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LazySettingsFeedback {
  /** The page works without it, so an error stays silent, as in the original UI. */
  protected readonly feedback = new LazyPart<Type<unknown>>({
    load: async () => (await import("./shell-settings-feedback")).ShellSettingsFeedback,
  });

  constructor() {
    this.feedback.open();
  }
}
