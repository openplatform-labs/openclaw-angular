import { InjectionToken, type Type } from "@angular/core";
import type { SystemsDesktopPanel } from "../state/systems.store";

/**
 * Loads the remote desktop, `docks/desktop` (openclaw-desktop-panel in ui/src). The component gets
 * the inputs that the original element gets here: `embedded`, `client`, `available`, `presented`,
 * `workspaceControls`, `suppliedEnvironments`, `requestedSource` and `basePath`. Null for an
 * application without that dock: the page then says that the desktop cannot be shown.
 */
export const SYSTEMS_DESKTOP_VIEW = new InjectionToken<
  (() => Promise<Type<SystemsDesktopPanel>>) | null
>("SystemsDesktopView", {
  providedIn: "root",
  factory: () => async () =>
    (await import("../../../docks/desktop/desktop-panel-host")).DesktopPanelHost,
});
