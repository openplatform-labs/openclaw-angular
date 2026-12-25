import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { ownerReader, type SessionListHost } from "./session-list-host";

/** The child sessions of `parentKey` could not be loaded. Shows nothing while they could. */
@Component({
  selector: "app-child-session-load-error",
  imports: [InlineAlert, TranslatePipe],
  template: `
    @if (error(); as error) {
      <app-inline-alert
        tone="danger"
        compact
        class="sidebar-session-error"
        [attr.data-child-session-error]="parentKey()"
      >
        {{ error }}
        <button
          data-alert-action
          class="sidebar-session-tree__show-more"
          type="button"
          [attr.data-retry-child-sessions]="parentKey()"
          [attr.aria-label]="
            sessionLabel() ? ('common.retry' | t) + ': ' + sessionLabel() : undefined
          "
          (click)="retry()"
        >
          {{ "common.retry" | t }}
        </button>
      </app-inline-alert>
    }
  `,
  styleUrl: "./styles/session-error.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChildSessionLoadError {
  readonly host = input.required<SessionListHost>();
  readonly parentKey = input.required<string>();
  readonly sessionLabel = input<string>();

  protected readonly error = ownerReader(
    this.host,
    this.parentKey,
  )(({ sessionData }, key) => sessionData.childSessionErrorsByParent.get(key));

  protected retry(): void {
    this.host().owner.sessionData.retryChildSessions(this.parentKey());
  }
}
