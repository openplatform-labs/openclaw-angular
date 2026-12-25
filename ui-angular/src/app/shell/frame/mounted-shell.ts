import { scheduleLayout } from "@ui/lib/layout-frame.ts";
import type { MountedShell } from "../root/shell-registration.service";
import type { ShellFrame } from "./shell-frame";

/** What the application and its automated tests may ask of the shell. */
export function createMountedShell(frame: ShellFrame): MountedShell {
  const track = () => {
    frame.shellRevision();
    frame.navigationRevision();
  };
  return {
    element: frame.element,
    get routeOutlet() {
      return frame.routeOutlet;
    },
    readiness: {
      get activeSessionKey() {
        track();
        return frame.activeSessionKey;
      },
      get pageSettled() {
        track();
        return frame.routeOutlet?.presentationSettled ?? false;
      },
      get navigationVisible() {
        track();
        return (
          frame.workspaceChromeVisible &&
          frame.navDrawerElement?.isConnected === true &&
          !frame.view().navigationSurfaceHidden
        );
      },
      get terminalActivationReady() {
        track();
        return frame.terminalActivationReady;
      },
      async navigationRendered() {
        await frame.updateComplete;
        const sidebar = frame.navigationSidebar;
        if (!sidebar.isConnected) {
          return false;
        }
        await sidebar.updateComplete;
        // The rows measure themselves in the next layout and may render again.
        await new Promise<void>((resolve) => {
          scheduleLayout(resolve, () => () => resolve());
        });
        await sidebar.updateComplete;
        return true;
      },
    },
  };
}
