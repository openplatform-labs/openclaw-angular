import { createRuntimeConfigCapability } from "@ui/lib/config/runtime-config-capability.ts";

type Options = Parameters<typeof createRuntimeConfigCapability>;

/**
 * The configuration store of ui/src. There a page opens after the gateway has answered. Here it may
 * open before, and the store forgets a request of that time when the connection comes while its
 * editor is still loading. So this one asks again.
 */
export function createRuntimeConfig(...[gateway, bootstrap]: Options) {
  const store = createRuntimeConfigCapability(gateway, bootstrap);
  const { dispose, ensureLoaded } = store;
  let early = false;
  const stop = gateway.subscribe(({ phase }) => {
    if (early && phase === "connected") {
      early = false;
      // The state of the store has the failure.
      ensureLoaded().catch(() => undefined);
    }
  });
  return Object.assign(store, {
    ensureLoaded: () => {
      early ||= gateway.snapshot.phase !== "connected";
      return ensureLoaded();
    },
    dispose: () => {
      stop();
      dispose();
    },
  });
}
