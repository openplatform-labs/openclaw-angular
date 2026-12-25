import { signal, type Signal } from "@angular/core";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import type { ExecApprovalDefaults } from "@ui/pages/config/security-model.ts";
import {
  createGatewayPage,
  type GatewayConnectionScope,
} from "../../../core/adapters/gateway-page";

const METHOD = "exec.approvals.get";

/**
 * What the host of the gateway allows commands to do. Null while nobody may read it, or when the
 * read failed: the page then says that it is unknown.
 */
export function createHostPolicy(gateway: ApplicationGateway): Signal<ExecApprovalDefaults | null> {
  const defaults = signal<ExecApprovalDefaults | null>(null);
  let requested: GatewayConnectionScope | null = null;
  const clear = () => {
    requested = null;
    defaults.set(null);
  };
  const page = createGatewayPage({
    gateway: () => gateway,
    invalidateRequests: clear,
    onSnapshot: ({ snapshot }) => {
      if (!canCallGatewayMethod(snapshot, METHOD, "operator.admin")) {
        clear();
        return;
      }
      if (requested && page.isCurrent(requested)) return;
      const scope = page.capture();
      if (!scope) return;
      requested = scope;
      void scope.client
        .request<{ resolvedDefaults?: ExecApprovalDefaults }>(METHOD, {})
        .then((result) => {
          if (
            requested === scope &&
            page.isCurrent(scope) &&
            canCallGatewayMethod(page.snapshot(), METHOD, "operator.admin")
          ) {
            defaults.set(result.resolvedDefaults ?? null);
          }
        })
        .catch(() => undefined);
    },
  });
  return defaults.asReadonly();
}
