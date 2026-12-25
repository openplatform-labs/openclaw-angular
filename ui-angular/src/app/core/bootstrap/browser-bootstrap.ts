import type { ApplicationContext } from "@ui/app/context.ts";
import type { createStartupLifecycle } from "@ui/app/startup-lifecycle.ts";
import { ConnectErrorDetailCodes } from "@openclaw/gateway-protocol/connect-error-details";

/**
 * Asks the page's own server for a one-time credential when the first connection is refused for
 * lack of one. It happens once, and never when the address or a native host named a gateway.
 */
export function recoverMissingCredentials(options: {
  gateway: ApplicationContext["gateway"];
  basePath: string;
  lifecycle: Pick<ReturnType<typeof createStartupLifecycle>, "signal" | "trackDisposer">;
  attempted: boolean;
}): () => void {
  const { gateway, basePath, lifecycle } = options;
  const revision = gateway.connectionRevision;
  let { attempted } = options;
  return gateway.subscribe(({ phase, lastErrorCode, client }) => {
    if (phase === "connected") {
      attempted = true;
    }
    if (
      attempted ||
      phase !== "stopped" ||
      (lastErrorCode !== ConnectErrorDetailCodes.AUTH_TOKEN_MISSING &&
        lastErrorCode !== ConnectErrorDetailCodes.AUTH_PASSWORD_MISSING)
    ) {
      return;
    }
    attempted = true;
    lifecycle.trackDisposer(
      import("@ui/app/browser-bootstrap.runtime.ts").then(({ startBrowserBootstrapRecovery }) =>
        gateway.snapshot.client === client &&
        gateway.connectionRevision === revision &&
        !lifecycle.signal.aborted
          ? startBrowserBootstrapRecovery(gateway, basePath)
          : () => undefined,
      ),
      (error) => console.error("[openclaw] browser sign-in could not load", error),
    );
  });
}
