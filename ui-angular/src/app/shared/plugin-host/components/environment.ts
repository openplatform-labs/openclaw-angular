import type { EnvironmentInjector } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";

const environments = new WeakMap<ApplicationContext, EnvironmentInjector>();

/**
 * Plugins ask for our components through `host.components`, which modules of ui/src create outside
 * injection. The application context leads them back to the injector that it was made in.
 */
export function registerPluginEnvironment(
  context: ApplicationContext,
  injector: EnvironmentInjector,
): void {
  environments.set(context, injector);
}

export function pluginEnvironment(context: ApplicationContext): EnvironmentInjector {
  const injector = environments.get(context);
  if (!injector) {
    throw new Error("The application context has no injector for the components of plugins.");
  }
  return injector;
}
