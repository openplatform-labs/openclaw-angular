import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { CONTROL_UI_BASE_PATH } from "../../core/routing/base-path";
import { Button } from "../../shared/ui/button";
import { PanelErrorState } from "../../shared/ui/lazy-view-error";

/** The address is unknown. The content of the page "not-found". */
@Component({
  selector: "app-route-not-found",
  imports: [Button, PanelErrorState, TranslatePipe],
  template: `
    <app-panel-error-state
      [heading]="'routeNotFound.title' | t"
      [subtitle]="'routeNotFound.description' | t"
    >
      <a appButton data-app-route size="md" [href]="chatHref">{{ "routeNotFound.goToChat" | t }}</a>
    </app-panel-error-state>
  `,
  styles: `
    :host {
      display: grid;
      min-width: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RouteNotFound {
  protected readonly chatHref = pathForRoute("chat", inject(CONTROL_UI_BASE_PATH));
}
