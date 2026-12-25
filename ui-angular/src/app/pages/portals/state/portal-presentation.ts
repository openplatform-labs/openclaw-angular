import type { ClosedPermanentPortal, PortalSummary } from "@openclaw/gateway-protocol";
import { t } from "@ui/lib/reactive/i18n.ts";

/** Attributes of the preview iframe. Portals show arbitrary apps: keep these exact. */
export const PORTAL_FRAME_SANDBOX =
  "allow-forms allow-popups allow-popups-to-escape-sandbox allow-same-origin allow-scripts";
export const PORTAL_FRAME_REFERRER_POLICY = "no-referrer";

export function portalSubtitle(portal: PortalSummary | ClosedPermanentPortal): string {
  const port = t("portalsPage.portLabel", { port: String(portal.port) });
  return "description" in portal && portal.description ? `${port} · ${portal.description}` : port;
}
