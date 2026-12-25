import type { ApplicationRuntime as UiApplicationRuntime } from "@ui/app/application-runtime.ts";
import type { ApplicationContextOwner } from "../../core/runtime/application-context";
import type { ApplicationRuntime } from "../../core/runtime/application-runtime";

type UiRouter = UiApplicationRuntime["router"];

/** The runtime as the shell modules of ui/src receive it. */
export function createFrameRuntime(
  runtime: ApplicationRuntime,
  owner: ApplicationContextOwner,
): UiApplicationRuntime {
  return {
    context: owner.context,
    router: unavailableRouter,
    documentMode: runtime.documentMode,
    focusLocation: runtime.focusLocation,
    get readOnlyConfig() {
      return runtime.readOnlyConfig;
    },
    get warmBoot() {
      return runtime.warmBoot;
    },
    get pendingGatewayConnection() {
      return runtime.pendingGatewayConnection;
    },
    confirmPendingGatewayConnection: runtime.confirmPendingGatewayConnection,
    cancelPendingGatewayConnection: runtime.cancelPendingGatewayConnection,
    navigateAppLink: owner.navigateAppLink,
    setShell: (shell) => owner.setShell(shell ?? null),
    start: runtime.start,
    stop: runtime.dispose,
  };
}

const unavailable = (member: string) => (): never => {
  throw new Error(`The shell runtime has no router.${member}. Use the router of the context.`);
};

/** The shell modules only pass this router on. Views use the one of the application context. */
const unavailableRouter: UiRouter = {
  routes: [],
  getRoute: unavailable("getRoute"),
  getMatch: unavailable("getMatch"),
  preloadRoute: unavailable("preloadRoute"),
  preloadLocation: unavailable("preloadLocation"),
  invalidate: unavailable("invalidate"),
  getState: unavailable("getState"),
  subscribe: unavailable("subscribe"),
  subscribeSelector: unavailable("subscribeSelector"),
  subscribeMatch: unavailable("subscribeMatch"),
  pathForRoute: unavailable("pathForRoute"),
  routeIdFromPath: unavailable("routeIdFromPath"),
  start: unavailable("start"),
  navigate: unavailable("navigate"),
  navigateLocation: unavailable("navigateLocation"),
  revalidate: unavailable("revalidate"),
  stop: unavailable("stop"),
};
