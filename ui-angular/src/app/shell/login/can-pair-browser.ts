import { normalizeBasePath } from "@ui/app-route-paths.ts";
import { hasEmbedderTransport, isRemoteControlUiIngress } from "@ui/app/remote-ingress.ts";

/** Pairing with a code goes over the address of this page, so only its own gateway offers it. */
export function canPairBrowserWithGateway(gatewayUrl: string, basePath: string): boolean {
  if (isRemoteControlUiIngress() || hasEmbedderTransport()) {
    return false;
  }
  const url = URL.parse(gatewayUrl);
  const { protocol, host } = window.location;
  return (
    url?.protocol === (protocol === "https:" ? "wss:" : "ws:") &&
    url.host === host &&
    normalizeBasePath(url.pathname) === normalizeBasePath(basePath)
  );
}
