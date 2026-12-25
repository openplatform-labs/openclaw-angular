import { inject, InjectionToken } from "@angular/core";
import { APPLICATION_RUNTIME } from "../runtime/application-runtime.token";

/** Where the app is mounted: "" at the root, otherwise "/ui" without a trailing slash. */
export const CONTROL_UI_BASE_PATH = new InjectionToken<string>("ControlUiBasePath", {
  providedIn: "root",
  factory: () => inject(APPLICATION_RUNTIME).basePath,
});
