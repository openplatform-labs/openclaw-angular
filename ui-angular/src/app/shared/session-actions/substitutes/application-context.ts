import { inject } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";

/**
 * Substitute for ui/src/lib/reactive/context.ts. Both need an injection context. There is no
 * ApplicationProvider: provide APPLICATION_CONTEXT instead.
 */
export function useApplication(): ApplicationContext {
  return inject(APPLICATION_CONTEXT);
}

export function useOptionalApplication(): ApplicationContext | undefined {
  return inject(APPLICATION_CONTEXT, { optional: true }) ?? undefined;
}
