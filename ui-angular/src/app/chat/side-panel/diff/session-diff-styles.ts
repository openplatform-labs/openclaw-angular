import {
  ChangeDetectionStrategy,
  Component,
  createComponent,
  EnvironmentInjector,
  inject,
  Injectable,
  ViewEncapsulation,
} from "@angular/core";
import { useToolCardStyles } from "../../tools/cards/tool-card-styles";
import { useSessionPanelRailStyles } from "../files/side-file-styles";

@Component({
  selector: "app-session-diff-styles",
  template: "",
  // In the order of the source, because many rules have the same specificity.
  styleUrls: [
    "./styles/session-diff.css",
    "./styles/session-diff-lines.css",
    "./styles/session-diff-desktop.css",
    "./styles/session-diff-tree.css",
    "./styles/session-diff-reader.css",
    "./styles/session-diff-mobile.css",
    "./styles/session-diff-menu.css",
  ],
  // Files, lines and menus are drawn by several components that share these class names.
  encapsulation: ViewEncapsulation.None,
  host: { hidden: "" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SessionDiffStyles {}

@Injectable({ providedIn: "root" })
class SessionDiffStylesHost {
  constructor() {
    // Never destroyed: the styles stay for the reviews that open later.
    createComponent(SessionDiffStyles, { environmentInjector: inject(EnvironmentInjector) });
  }
}

/** The styles of `session-diff*`. Call it in a constructor of a component that uses the classes. */
export function useSessionDiffStyles(): void {
  // Before its own, which change some of these for the review.
  useToolCardStyles();
  useSessionPanelRailStyles();
  inject(SessionDiffStylesHost);
}
