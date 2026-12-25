import { computed, DestroyRef, inject, signal, untracked, type Signal } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ToolsEffectiveResult } from "@ui/api/types.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import type { PluginListResult } from "@ui/lib/plugins/index.ts";
import type { PaneConversation, PaneCore } from "../../../chat/contracts";
import { storeSignal } from "../../../core/state/store-signal";

export type PluginToolIcon = {
  readonly url: string;
  readonly branding?: boolean;
  /** Tries the next source of the picture. */
  readonly onError: () => void;
};
/** Undefined until the picture is known; asking for it loads it. Reading it tracks it. */
export type PluginToolIcons = { get(toolName: string): PluginToolIcon | undefined };

type Artwork = typeof import("@ui/pages/chat/chat-tool-icon-artwork.ts");
type Binding = {
  readonly client: GatewayBrowserClient;
  readonly session: PaneConversation;
  readonly revision: number;
};

const sameBinding = (left: Binding | null, right: Binding | null) =>
  left === right ||
  (left?.client === right?.client &&
    left?.revision === right?.revision &&
    left?.session.sessionKey === right?.session.sessionKey &&
    left?.session.agentId === right?.session.agentId);

/** The pictures of plugin tools in the conversation. Angular version of createChatToolIcons. */
export function createPluginToolIcons(
  core: Pick<PaneCore, "context" | "catalogSession" | "resolveChatReadTarget">,
): PluginToolIcons {
  const { gateway } = core.context;
  const snapshot = storeSignal(gateway, () => gateway.snapshot);
  const binding = computed(
    (): Binding | null => {
      const current = snapshot();
      const session = core.catalogSession() ? undefined : core.resolveChatReadTarget();
      return current.client &&
        session &&
        canCallGatewayMethod(current, "plugins.list", "operator.read")
        ? { client: current.client, session, revision: gateway.connectionRevision }
        : null;
    },
    { equal: sameBinding },
  );
  let destroyed = false;
  let active: { stop(): void } | undefined;
  const catalog: Signal<PluginToolIcons | undefined> = computed(() => {
    const current = binding();
    return untracked(() => {
      active?.stop();
      active = undefined;
      if (!current || destroyed) {
        return undefined;
      }
      const next = createToolIconCatalog(
        core.context,
        current,
        () => !destroyed && untracked(binding) === current,
      );
      active = next;
      return next;
    });
  });
  inject(DestroyRef).onDestroy(() => {
    destroyed = true;
    active?.stop();
  });
  return { get: (toolName) => catalog()?.get(toolName) };
}

function createToolIconCatalog(
  context: PaneCore["context"],
  { client, session }: Binding,
  isBound: () => boolean,
) {
  const controller = new AbortController();
  const options = { signal: controller.signal };
  const toolKeys = signal<ReadonlyMap<string, readonly string[]>>(new Map());
  const urls = signal<Record<string, string>>({});
  const artwork = new Map<string, { pluginId: string; tool?: string; branding: boolean }>();
  const known = new Set<string>();
  const requested = new Set<string>();
  const pending = new Set<string>();
  let loader: ReturnType<Artwork["createToolArtworkLoader"]> | undefined;
  let plugins: Promise<PluginListResult> | undefined;
  let loading = false;
  const isCurrent = () => !controller.signal.aborted && isBound();

  const listPlugins = () =>
    (plugins ??= client
      .request<PluginListResult>("plugins.list", {}, options)
      .catch((error: unknown) => {
        plugins = undefined;
        throw error;
      }));

  const read = async () => {
    const [{ createToolArtworkLoader, resolveToolArtwork }, tools, installed] = await Promise.all([
      import("@ui/pages/chat/chat-tool-icon-artwork.ts"),
      client.request<ToolsEffectiveResult>("tools.effective", session, options),
      listPlugins(),
    ]);
    if (!isCurrent()) {
      return;
    }
    loader ??= createToolArtworkLoader(
      () => context,
      isCurrent,
      artwork,
      () => urls.update((previous) => ({ ...previous })),
      (next) => {
        if (!controller.signal.aborted) {
          urls.set(next);
        }
      },
    );
    const keys = resolveToolArtwork(tools, installed, artwork);
    for (const key of keys.keys()) {
      known.add(key);
      pending.delete(key);
    }
    toolKeys.update((previous) => new Map([...previous, ...keys]));
    loader.reconcileKeys(new Set(artwork.keys()));
    for (const name of requested) {
      const key = keys.get(name)?.[0];
      if (key) {
        loader.load(key);
      }
    }
  };

  const refresh = () => {
    if (!isCurrent() || loading || pending.size === 0) {
      return;
    }
    for (const name of pending) {
      known.add(name);
    }
    pending.clear();
    loading = true;
    void read()
      // A tool without a picture shows its general icon.
      .catch(() => undefined)
      .finally(() => {
        loading = false;
        refresh();
      });
  };

  return {
    stop(): void {
      controller.abort();
      loader?.reset();
    },
    get(toolName: string): PluginToolIcon | undefined {
      const keys = toolKeys().get(toolName) ?? [];
      const images = urls();
      return untracked(() => {
        if (!isCurrent()) {
          return undefined;
        }
        requested.add(toolName);
        if (!known.has(toolName)) {
          if (pending.size === 0) {
            queueMicrotask(refresh);
          }
          pending.add(toolName);
        }
        const key = keys.find((candidate) => loader && !loader.isUnavailable(candidate));
        if (!key || !loader) {
          return undefined;
        }
        const currentLoader = loader;
        currentLoader.load(key);
        const url = images[key];
        return url
          ? {
              url,
              branding: artwork.get(key)?.branding,
              onError: () => currentLoader.handleError(key),
            }
          : undefined;
      });
    },
  };
}
