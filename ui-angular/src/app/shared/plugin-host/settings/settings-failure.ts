import {
  ChangeDetectionStrategy,
  Component,
  type EnvironmentInjector,
  input,
  inputBinding,
} from "@angular/core";
import { InlineAlert } from "../../ui/inline-alert";
import { attachComponent } from "../components/component-mount";

@Component({
  selector: "app-plugin-settings-failure",
  imports: [InlineAlert],
  template: `<app-inline-alert tone="danger">{{ message() }}</app-inline-alert>`,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class PluginSettingsFailure {
  readonly message = input.required<string>();
}

/** Says in the place of a settings view why it is not there. */
export function mountSettingsFailure(
  environment: EnvironmentInjector,
  container: HTMLElement,
  message: string,
): () => void {
  const mounted = attachComponent(environment, PluginSettingsFailure, {
    bindings: [inputBinding("message", () => message)],
  });
  container.append(mounted.element);
  mounted.ref.changeDetectorRef.detectChanges();
  return mounted.remove;
}
