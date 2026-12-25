import {
  inject,
  makeEnvironmentProviders,
  provideAppInitializer,
  type EnvironmentProviders,
} from "@angular/core";
import { ACQUIRE_CHANNELS, APPLICATION_UPDATES } from "../../pages/agents/state/page-context";
import { AUTOMATION_RESULT_READER } from "../../pages/cron/state/result-reader.token";
import { SESSIONS_APPLICATION_CONTEXT } from "../../pages/sessions/state/sessions-context";
import { APPLICATION_CONTEXT, APPLICATION_CONTEXT_OWNER } from "./application-context.token";

/** Starts the shared context with the application and gives it to the page state folders. */
export function provideApplicationContext(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideAppInitializer(() => {
      inject(APPLICATION_CONTEXT_OWNER)
        .start()
        .catch((error: unknown) => {
          console.error("[openclaw] application start failed", error);
        });
    }),
    { provide: SESSIONS_APPLICATION_CONTEXT, useExisting: APPLICATION_CONTEXT },
    { provide: APPLICATION_UPDATES, useFactory: () => inject(APPLICATION_CONTEXT).overlays },
    {
      provide: AUTOMATION_RESULT_READER,
      useFactory: () => inject(APPLICATION_CONTEXT).sidebarAttention,
    },
    { provide: ACQUIRE_CHANNELS, useFactory: () => inject(APPLICATION_CONTEXT).acquireChannels },
  ]);
}
