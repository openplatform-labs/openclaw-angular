import { inject, type Signal } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import { subscribableSignal } from "../../core/adapters/owner-signal";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";

/** The plugins of this application. It reports every change, because they change in place. */
export function injectPlugins(): Signal<ApplicationContext["plugins"] | undefined> {
  const plugins = inject(APPLICATION_CONTEXT, { optional: true })?.plugins;
  return subscribableSignal(
    () => plugins,
    (current) => current,
  );
}
