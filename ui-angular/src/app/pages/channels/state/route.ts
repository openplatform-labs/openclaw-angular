import type { ApplicationContext } from "@ui/app/context.ts";
import { createChannelCapability } from "@ui/lib/channels/index.ts";

/** Starts the reads the channels page needs, without waiting for them. */
export function warmChannelsRoute(
  context: Pick<ApplicationContext, "acquireChannels" | "runtimeConfig">,
): void {
  const primaryRefresh = Promise.all([
    context.acquireChannels(createChannelCapability).refresh(false),
    context.runtimeConfig.ensureLoaded(),
  ]);
  void primaryRefresh.then(
    () => {
      void context.runtimeConfig.ensureSchemaLoaded();
    },
    () => undefined,
  );
}
