import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { registerAgentCreationEnglish } from "@ui/i18n/locales/en-agent-creation.ts";
import { canCallGatewayMethod, isGatewayMethodAdvertised } from "@ui/lib/gateway-methods.ts";
import { t } from "@ui/lib/reactive/i18n.ts";

registerAgentCreationEnglish();

/** Why nobody can create an agent here right now, or null. For a tooltip of "New agent". */
export function agentCreationRefusal(
  snapshot: ApplicationGatewaySnapshot | undefined,
): string | null {
  if (canCallGatewayMethod(snapshot, "agents.create", "operator.admin")) {
    return null;
  }
  if (!snapshot?.client || snapshot.phase !== "connected" || !snapshot.hello) {
    return t("agentChip.creationRequiresConnection");
  }
  return t(
    isGatewayMethodAdvertised(snapshot, "agents.create") === true
      ? "agentChip.creationRequiresAdmin"
      : "agentChip.creationUnsupported",
  );
}
