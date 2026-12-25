import { routeIdFromPath } from "@ui/app-route-paths.ts";
import type { prepareApplicationStartup } from "@ui/app/bootstrap-connection.ts";
import { isDefaultChatLanding } from "@ui/pages/model-setup/first-run.ts";
import { PAGES } from "../../app.pages";
import { PAGE_GROUP_BY_ROUTE } from "../../app.routes";

/**
 * Loads the code of the shell and of the page that the address names while the gateway connects.
 * The home address names none: the saved session or the gateway decides which page comes first.
 */
export function loadOpeningPage(
  initial: Pick<
    ReturnType<typeof prepareApplicationStartup>,
    "applicationLocation" | "basePath" | "startsApplicationRouter"
  >,
  pages: Readonly<Record<string, () => Promise<unknown>>> = PAGES,
): void {
  const { applicationLocation, basePath, startsApplicationRouter } = initial;
  if (!startsApplicationRouter) {
    return;
  }
  // The shell and the router load the same code and report what goes wrong.
  import("../../shell/app-shell.component").catch(() => undefined);
  const routeId = routeIdFromPath(applicationLocation.pathname, basePath);
  if (routeId && !isDefaultChatLanding(applicationLocation, basePath)) {
    pages[PAGE_GROUP_BY_ROUTE[routeId]]?.().catch(() => undefined);
  }
}
