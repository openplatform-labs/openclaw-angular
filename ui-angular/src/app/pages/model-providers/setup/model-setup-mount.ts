import { InjectionToken } from "@angular/core";
import { lazyComponent, type LazyComponent } from "../../../shared/content-views/lazy-component";

/**
 * The screen of ../../model-setup that finds models on the gateway and tests access to them. The
 * settings page opens it as a dialog, the first run shows it above the providers.
 *
 * Inputs: firstRun, agentLabel, credentialChoices, discoveryOpen, resultsBelow.
 * Outputs: closed, firstRunState.
 */
export const MODEL_SETUP_PANEL = new InjectionToken<LazyComponent<unknown>>("ModelSetupPanel", {
  factory: () =>
    lazyComponent<unknown>(() =>
      import("../../model-setup/model-setup-panel").then((module) => module.ModelSetupPanel),
    ),
});
