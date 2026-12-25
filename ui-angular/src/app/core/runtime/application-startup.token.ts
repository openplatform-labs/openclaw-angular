import { InjectionToken, type Provider } from "@angular/core";
import { prepareApplicationStartup } from "@ui/app/bootstrap-connection.ts";
import type { EarlyApplicationGateway } from "@ui/app/early-gateway.ts";

/** What the page did before the app loaded. */
export type ApplicationStartup = {
  /** The address, the saved settings and the history. Preparing them consumes the address. */
  readonly initial: ReturnType<typeof prepareApplicationStartup>;
  /** The connection that opens while the code of the app loads. */
  readonly earlyGateway?: EarlyApplicationGateway;
};

/** Without main.ts, as in a test, the first one to ask prepares the start. */
export const APPLICATION_STARTUP = new InjectionToken<ApplicationStartup>("ApplicationStartup", {
  providedIn: "root",
  factory: () => ({ initial: prepareApplicationStartup() }),
});

export const provideApplicationStartup = (startup: ApplicationStartup): Provider => ({
  provide: APPLICATION_STARTUP,
  useValue: startup,
});
