import { DestroyRef, inject, InjectionToken } from "@angular/core";
import { createApplicationRuntime, type ApplicationRuntime } from "./application-runtime";
import { APPLICATION_STARTUP } from "./application-startup.token";

export const APPLICATION_RUNTIME = new InjectionToken<ApplicationRuntime>("ApplicationRuntime", {
  providedIn: "root",
  factory: () => {
    const runtime = createApplicationRuntime(inject(APPLICATION_STARTUP));
    inject(DestroyRef).onDestroy(() => runtime.dispose());
    return runtime;
  },
});
