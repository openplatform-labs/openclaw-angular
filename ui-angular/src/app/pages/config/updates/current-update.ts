import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { DocsLink } from "../../../shared/settings-kit/links";
import { UpdateButtons } from "./update-buttons";
import { UpdateDetails, UpdateOutputView, UpdateSteps } from "./update-details";
import type { UpdateWarning } from "./update-history";
import type { CurrentUpdate } from "./updates-view";

/** What an update reported beside its result. */
@Component({
  selector: "app-update-warnings",
  template: `
    @for (warning of warnings(); track $index) {
      <aside class="updates-event__body">
        <strong>{{ warning.title }}</strong> {{ warning.message }}
      </aside>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpdateWarnings {
  readonly warnings = input.required<readonly UpdateWarning[]>();
}

/** The text and the commands of the first entry of the timeline. */
@Component({
  selector: "app-current-update",
  imports: [
    DocsLink,
    NgTemplateOutlet,
    TranslatePipe,
    UpdateButtons,
    UpdateDetails,
    UpdateOutputView,
    UpdateSteps,
    UpdateWarnings,
  ],
  templateUrl: "./current-update.html",
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CurrentUpdateView {
  readonly update = input.required<CurrentUpdate>();
  readonly client = input.required<GatewayBrowserClient | null>();
}
