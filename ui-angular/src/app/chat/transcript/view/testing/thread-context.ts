import type { Provider } from "@angular/core";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { createCardsContext } from "../../../../shared/cards/testing/cards-context";

// Test support only, without vitest, so that the gallery can use it too.

const nothing = () => undefined;

/** An application that is connected and never answers, with what the messages read from it. */
export function createThreadApplication(...options: Parameters<typeof createCardsContext>) {
  const app = createCardsContext(...options);
  Object.assign(app.context, {
    runtimeConfig: {
      state: { configSnapshot: null },
      subscribe: () => nothing,
      ensureDisplayLoaded: async () => undefined,
    },
    agentSelection: { state: { selectedId: "main" }, subscribe: () => nothing },
  });
  const provider: Provider = { provide: APPLICATION_CONTEXT, useValue: app.context };
  return { ...app, provider };
}
