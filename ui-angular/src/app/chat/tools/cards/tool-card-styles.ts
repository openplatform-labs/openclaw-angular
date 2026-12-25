import {
  ChangeDetectionStrategy,
  Component,
  createComponent,
  EnvironmentInjector,
  inject,
  Injectable,
  ViewEncapsulation,
} from "@angular/core";

@Component({
  selector: "app-tool-card-styles",
  template: "",
  // In the order of the source, because many rules have the same specificity.
  styleUrls: [
    "./styles/tool-row.css",
    "./styles/tool-diff.css",
    "./styles/tool-content.css",
    "./styles/activity-group.css",
    "./styles/tool-details.css",
    "./styles/activity-bubble.css",
  ],
  // Rows, groups and bodies are nested in several components that share these class names.
  encapsulation: ViewEncapsulation.None,
  host: { hidden: "" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToolCardStyles {}

@Injectable({ providedIn: "root" })
class ToolCardStylesHost {
  constructor() {
    // Never destroyed: the styles stay for the rows that the transcript adds and removes.
    createComponent(ToolCardStyles, { environmentInjector: inject(EnvironmentInjector) });
  }
}

/**
 * Adds the styles of `chat-tool-*`, `chat-activity-group*`, `chat-diff*` and
 * `chat-inline-disclosure` to the page. Call it in the constructor or in a field of a component
 * that uses those classes itself. The components of this folder do so already.
 */
export function useToolCardStyles(): void {
  inject(ToolCardStylesHost);
}
