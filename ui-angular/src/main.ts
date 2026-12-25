import { unsupportedControlUiBrowser } from "@ui/app/boot-capabilities.ts";
import { prepareApplicationStartup } from "@ui/app/bootstrap-connection.ts";
import { initializeControlUiDocumentHead } from "@ui/app/control-ui-document-head.ts";
import { startEarlyApplicationGateway } from "@ui/app/early-gateway.ts";
import { openClawIdDocumentConfig } from "@ui/app/openclaw-id-document.ts";
import { OPENCLAW_ID_CALLBACK_PATH } from "@ui/lib/openclaw-id/callback-contract.ts";

// Everything imported here runs before the gateway is asked. Angular and the app belong into
// main.runtime.ts, which loads while the connection opens.
const openClawId = openClawIdDocumentConfig();
const trimmed = (path: string) => path.replace(/\/+$/u, "");

function start(): void {
  const initial = prepareApplicationStartup();
  initializeControlUiDocumentHead();
  const earlyGateway = startEarlyApplicationGateway(initial);
  initial.prewarmChatSnapshot();
  // Nothing is on screen yet that the app could show, so the sign-in goes out first.
  const mayLoad =
    earlyGateway?.credentials && !earlyGateway.credentials.hasWarmBoot
      ? earlyGateway.transport.client.initialConnectSent
      : Promise.resolve();
  void mayLoad
    .then(() => import("./main.runtime"))
    .then(({ startControlUi }) => startControlUi(initial, earlyGateway));
}

if (
  openClawId &&
  trimmed(window.location.pathname) === trimmed(openClawId.basePath) + OPENCLAW_ID_CALLBACK_PATH
) {
  void import("@ui/lib/openclaw-id/sign-in-callback.ts").then((callback) =>
    callback.finishOpenClawIdCallback(),
  );
} else if (!unsupportedControlUiBrowser) {
  start();
}
