import { ChangeDetectionStrategy, Component, input } from "@angular/core";

/**
 * Draws nothing, as the page of ui/src/pages/model-setup/route.ts: core/routing/canonical-location.ts
 * sends its address to the model providers, which show `ModelSetupPanel` of this folder.
 */
@Component({
  selector: "app-model-setup-page",
  template: "",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelSetupPage {
  readonly routeId = input.required<string>();
}
