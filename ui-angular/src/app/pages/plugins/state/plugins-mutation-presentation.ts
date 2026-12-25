import { computed, signal } from "@angular/core";
import { formatUiError } from "@ui/lib/format-error.ts";
import type { GatewayPageBinding } from "@ui/lib/gateway-page-binding.ts";
import type { PluginListResult } from "@ui/lib/plugins/index.ts";
import { pluginRowKey, type PluginRowMessage } from "./plugin-row-message";
import type { PluginMutationPresentation } from "./plugins-consent";

type ShownMutation = { epoch: number; mutation: PluginMutationPresentation };

/** Shows the requested enabled state while a mutation runs, for the connection that started it. */
export function createPluginsMutationPresentation(options: {
  gateway: GatewayPageBinding;
  read: () => { result: PluginListResult | null };
  isActive: () => boolean;
  lifetime: () => Promise<void>;
  setMessage: (rowKey: string, message: PluginRowMessage | null) => void;
}) {
  const shown = signal<readonly ShownMutation[]>([]);
  const current = computed(() => {
    options.read();
    const { epoch } = options.gateway;
    return shown().filter((entry) => entry.epoch === epoch);
  });
  return {
    enabled(this: void, pluginId: string): boolean | undefined {
      const plugin = options.read().result?.plugins.find((entry) => entry.id === pluginId);
      const newest = current().findLast(
        ({ mutation }) =>
          mutation.action !== "uninstall" && mutation.rowKey === pluginRowKey(pluginId),
      );
      return plugin && newest ? newest.mutation.action === "enable" : plugin?.enabled;
    },
    saving: (): boolean => current().length > 0,
    async present(this: void, mutation: PluginMutationPresentation): Promise<void> {
      const { epoch } = options.gateway;
      const retired = options.lifetime();
      await Promise.resolve();
      const isCurrent = () =>
        options.isActive() &&
        epoch === options.gateway.epoch &&
        options.gateway.isCurrent(mutation.scope);
      const entry: ShownMutation = { epoch, mutation };
      if (isCurrent()) {
        shown.update((entries) => [...entries, entry]);
      }
      try {
        await Promise.race([mutation.result, retired]);
      } catch (error) {
        if (isCurrent()) {
          options.setMessage(mutation.rowKey, { kind: "error", text: formatUiError(error) });
        }
      } finally {
        shown.update((entries) => entries.filter((candidate) => candidate !== entry));
      }
    },
  };
}
