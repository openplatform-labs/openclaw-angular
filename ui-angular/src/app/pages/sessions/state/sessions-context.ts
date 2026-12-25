import { InjectionToken } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";

/** The full application context the ui/src session helpers take. It has no default. */
export const SESSIONS_APPLICATION_CONTEXT = new InjectionToken<ApplicationContext>(
  "SessionsApplicationContext",
);
