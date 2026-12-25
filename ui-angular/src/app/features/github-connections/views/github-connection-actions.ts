import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { CdsButton } from "../../../shared/carbon/elements/button";
import type { GitHubConnectionAction } from "../github-connections";

/** The buttons of a connection. Each one is spoken with the account or agent it belongs to. */
@Component({
  selector: "app-github-connection-actions",
  imports: [CdsButton],
  template: `
    @for (action of actions(); track $index) {
      <cds-button size="sm" kind="tertiary" [disabled]="action.disabled" (click)="action.run()"
        ><span aria-hidden="true">{{ action.label }}</span
        ><span class="sr-only">{{ action.ariaLabel }}</span></cds-button
      >
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GitHubConnectionActions {
  readonly actions = input.required<readonly GitHubConnectionAction[]>();
}
