import {
  ChangeDetectionStrategy,
  Component,
  createComponent,
  EnvironmentInjector,
  inject,
  Injectable,
  type Type,
  ViewEncapsulation,
} from "@angular/core";

// Rows, menus, rails and catalogs share their class names over several components, so their styles
// are not encapsulated. An empty element carries each stylesheet.

@Component({
  selector: "app-session-panel-rail-styles",
  template: "",
  styleUrl: "./styles/session-panel-rail.css",
  encapsulation: ViewEncapsulation.None,
  host: { hidden: "" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SessionPanelRailStyles {}

@Component({
  selector: "app-workspace-styles",
  template: "",
  styleUrls: ["./styles/workspace-desktop.css", "./styles/workspace-breadcrumb.css"],
  encapsulation: ViewEncapsulation.None,
  host: { hidden: "" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class WorkspaceStyles {}

@Component({
  selector: "app-workspace-mobile-styles",
  template: "",
  styleUrl: "./styles/workspace-mobile.css",
  encapsulation: ViewEncapsulation.None,
  host: { hidden: "" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class WorkspaceMobileStyles {}

@Injectable({ providedIn: "root" })
class SideFileStyles {
  private readonly environmentInjector = inject(EnvironmentInjector);
  private readonly added = new Set<Type<unknown>>();

  /** Never removed: the styles stay for the panels that open later. */
  add(styles: Type<unknown>): void {
    if (!this.added.has(styles)) {
      this.added.add(styles);
      createComponent(styles, { environmentInjector: this.environmentInjector });
    }
  }
}

/**
 * The styles of `session-panel-rail` and its parts: the bar at the top of the files, a file, the
 * review and the background panels. Set `data-presentation` to "desktop" or "mobile" on the bar.
 * Call it in the constructor or in a field of a component that uses the classes.
 */
export function useSessionPanelRailStyles(): void {
  inject(SideFileStyles).add(SessionPanelRailStyles);
}

/** The styles of `workspace-desktop*` and `workspace-breadcrumb*`. */
export function useWorkspaceStyles(): void {
  const styles = inject(SideFileStyles);
  styles.add(SessionPanelRailStyles);
  styles.add(WorkspaceStyles);
}

/** The styles of `chat-workspace-mobile*`. */
export function useWorkspaceMobileStyles(): void {
  inject(SideFileStyles).add(WorkspaceMobileStyles);
}
