import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { UnavailablePage } from "../../shared/ui/unavailable-page";

/** The board of agent work, which is not part of the first release. */
@Component({
  selector: "openclaw-workboard-page",
  imports: [TranslatePipe, UnavailablePage],
  template: `<app-unavailable-page [heading]="'tabs.workboard' | t" />`,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkboardPage {
  readonly routeId = input.required<string>();
}
