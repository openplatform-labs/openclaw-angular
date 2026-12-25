import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { Spinner } from "../../../shared/ui/spinner";

/** Says what is on its way. */
@Component({
  selector: "app-meetings-loading",
  imports: [Spinner],
  template: `<app-spinner [size]="16" /><span>{{ label() }}</span>`,
  host: { class: "meetings-loading", role: "status", "aria-live": "polite" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeetingsLoading {
  readonly label = input.required<string>();
}
