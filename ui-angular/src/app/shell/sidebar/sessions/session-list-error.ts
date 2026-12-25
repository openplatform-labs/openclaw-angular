import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { ownerReader, type SessionListHost } from "./session-list-host";

/** The list could not be loaded or changed. Shows nothing while there is no error. */
@Component({
  selector: "app-session-list-error",
  imports: [InlineAlert, TranslatePipe],
  template: `
    @if (error(); as error) {
      <app-inline-alert
        tone="danger"
        compact
        dismissible
        class="sidebar-session-error"
        data-sidebar-session-error=""
        [dismissLabel]="'chat.actions.dismissError' | t"
        (dismiss)="host().owner.sessionData.dismissSessionListError()"
      >
        {{ error }}
      </app-inline-alert>
    }
  `,
  styleUrl: "./styles/session-error.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionListError {
  readonly host = input.required<SessionListHost>();

  protected readonly error = ownerReader(
    this.host,
    () => undefined,
  )(({ sessionData }) => sessionData.sessionListError);
}
