import { reportPendingForegroundActivity } from "@ui/app/foreground-activity.ts";
import { inferControlUiPublicAssetPath } from "@ui/app/public-assets.ts";
import { hasEmbedderTransport, isRemoteControlUiIngress } from "@ui/app/remote-ingress.ts";
import { refreshControlUiServiceWorker } from "@ui/app/sw-refresh.ts";
import { CONTROL_UI_BUILD_INFO, controlUiWorkerActivationRetires } from "@ui/build-info.ts";
import { listen } from "@ui/lib/reactive/listener.ts";

/**
 * Registers sw.js, which starts the app without the gateway and shows web push. When another build
 * takes over, the page reloads as soon as nothing is lost by it. A development build has no sw.js
 * and removes the one that a production build left at the same address.
 */
export function startServiceWorker(production: boolean): void {
  // The page that embeds the app decides over its own storage and connection.
  if (isRemoteControlUiIngress() || hasEmbedderTransport() || !("serviceWorker" in navigator)) {
    return;
  }
  const { serviceWorker } = navigator;
  if (!production) {
    void serviceWorker
      .getRegistrations()
      .then((registrations) => registrations.forEach((entry) => void entry.unregister()));
    return;
  }
  const { buildId } = CONTROL_UI_BUILD_INFO;
  const address = new URL(inferControlUiPublicAssetPath("sw.js"), window.location.origin);
  address.searchParams.set("v", buildId);
  if (document.documentElement.dataset["openclawProxySessionEntry"] === "true") {
    address.searchParams.set("session-entry", "1");
  }
  const refresh = () =>
    refreshControlUiServiceWorker().catch((error: unknown) => {
      console.warn("OpenClaw service worker refresh failed.", error);
    });
  listen(serviceWorker, "message", (event) => {
    if (event.source === serviceWorker.controller && controlUiWorkerActivationRetires(event.data)) {
      void refresh();
    }
    if (event.data?.type === "sw-version-probe") {
      event.ports[0]?.postMessage({ version: buildId });
    }
  });
  listen(serviceWorker, "controllerchange", () => void refresh());
  void serviceWorker
    .register(address, { updateViaCache: "none" })
    .then((registration) => {
      reportPendingForegroundActivity(registration);
      return refresh();
    })
    .catch((error: unknown) => {
      console.warn("OpenClaw service worker registration failed.", error);
    });
}
