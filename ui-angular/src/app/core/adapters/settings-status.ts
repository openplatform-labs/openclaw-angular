import { DestroyRef } from "@angular/core";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { APPLICATION_RUNTIME } from "../runtime/application-runtime.token";
import { storeSignal } from "../state/store-signal";
import { createGatewayResource, type GatewayResource } from "./gateway-resource";
import { adapterInjector, type AdapterOptions } from "./owner-context";

type OperatorAuth = NonNullable<ApplicationGatewaySnapshot["hello"]>["auth"] | null;
type ConfigHashField = "hash" | "appliedConfigHash";

export type SettingsStatusOptions = AdapterOptions & {
  /** A status method without parameters. */
  method: string;
  /** Such as hasOperatorReadAccess. */
  access: (auth: OperatorAuth) => boolean;
  /** Reads again when this hash of the runtime config changes. */
  configHash: ConfigHashField;
};

/**
 * Status beside a settings form: read once per connection and config revision. `current` is
 * false while the shown status belongs to an earlier config or connection.
 */
export function createSettingsStatus<T>(
  options: SettingsStatusOptions,
): GatewayResource<T, true, unknown> {
  const injector = adapterInjector(createSettingsStatus, options);
  const { gateway, runtimeConfig } = injector.get(APPLICATION_RUNTIME);
  const destroyRef = injector.get(DestroyRef);
  const configHash = storeSignal(
    runtimeConfig,
    () => runtimeConfig.state.configSnapshot?.[options.configHash],
    { equal: Object.is, destroyRef },
  );
  const hello = storeSignal(gateway, () => gateway.snapshot.hello, {
    equal: Object.is,
    destroyRef,
  });
  return createGatewayResource<T, true, unknown>({
    injector,
    gateway: () => gateway,
    query: () => [configHash(), hello()],
    access: (snapshot) => options.access(snapshot.hello?.auth ?? null),
    read: ({ client, signal }) => client.request<T>(options.method, {}, { signal }),
  });
}
