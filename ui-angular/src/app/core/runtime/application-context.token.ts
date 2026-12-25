import { inject, InjectionToken } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import { createApplicationContext, type ApplicationContextOwner } from "./application-context";

/** For the shell and startup code. Everything else injects APPLICATION_CONTEXT. */
export const APPLICATION_CONTEXT_OWNER = new InjectionToken<ApplicationContextOwner>(
  "ApplicationContextOwner",
  { providedIn: "root", factory: createApplicationContext },
);

/** The context that ui/src modules take as an argument. */
export const APPLICATION_CONTEXT = new InjectionToken<ApplicationContext>("ApplicationContext", {
  providedIn: "root",
  factory: () => inject(APPLICATION_CONTEXT_OWNER).context,
});
