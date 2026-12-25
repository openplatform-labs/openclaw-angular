import { isDevMode, mergeApplicationConfig } from "@angular/core";
import { bootstrapApplication } from "@angular/platform-browser";
import { isRemoteControlUiIngress } from "@ui/app/remote-ingress.ts";
import {
  installMissingStylesheetRecovery,
  installStaleChunkReloadListener,
} from "@ui/app/stale-chunk-reload.ts";
import { needsIpadKeyboardAccessoryClearance } from "@ui/lib/browser-platform.ts";
import { installKeyboardHints } from "@ui/lib/keyboard-hints.ts";
import { App } from "./app/app";
import { appConfig } from "./app/app.config";
import { bootStylesReady, provideBootFrame } from "./app/core/bootstrap/boot-frame";
import { loadOpeningPage } from "./app/core/bootstrap/opening-page";
import { startServiceWorker } from "./app/core/bootstrap/service-worker";
import { provideShellIdle } from "./app/core/bootstrap/shell-idle";
import {
  provideApplicationStartup,
  type ApplicationStartup,
} from "./app/core/runtime/application-startup.token";

/** Starts the app on the connection that main.ts opened while this code was loading. */
export async function startControlUi(
  initial: ApplicationStartup["initial"],
  earlyGateway?: ApplicationStartup["earlyGateway"],
): Promise<void> {
  loadOpeningPage(initial);
  await bootStylesReady();
  document.documentElement.toggleAttribute(
    "data-ipad-browser",
    needsIpadKeyboardAccessoryClearance(),
  );
  installKeyboardHints();
  // The message box of the frame has to move before the first view replaces the frame.
  const config = mergeApplicationConfig(
    { providers: [provideApplicationStartup({ initial, earlyGateway }), provideBootFrame()] },
    appConfig,
    { providers: [provideShellIdle()] },
  );
  bootstrapApplication(App, config).catch((error: unknown) => console.error(error));
  installStaleChunkReloadListener();
  installMissingStylesheetRecovery();
  if (isRemoteControlUiIngress() && window.parent !== window) {
    import("@ui/app/native-gateways.runtime.ts")
      .then(({ nativeGatewaysCapability }) => nativeGatewaysCapability())
      .catch((error: unknown) => {
        console.warn("OpenClaw embedder Gateway switcher failed to load.", error);
      });
  }
  startServiceWorker(!isDevMode());
}
