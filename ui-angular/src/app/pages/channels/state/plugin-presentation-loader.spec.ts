import { expect, it, vi } from "vitest";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { PluginListResult } from "@ui/lib/plugins/index.ts";
import { createApplicationGateway } from "@ui/test-helpers/application-context-fixtures.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { createRoot, waitForSettled } from "../../agents/state/testing/page-root";
import { NO_NATIVE_CHANNEL_SETTINGS } from "./channel-props";
import { createChannelPluginPresentation } from "./plugin-presentation-loader";

function setup(client: ReturnType<typeof createTestGatewayClient>, getChannelIds: () => string[]) {
  const { gateway } = createApplicationGateway();
  Object.assign(gateway.snapshot, {
    client,
    phase: "connected",
    hello: gatewayHelloForMethods(["plugins.list"], ["operator.read"]),
  });
  // SAFETY: the loader only consumes the Gateway and resource path from this application fixture.
  const context = { gateway, resourceBasePath: "" } as ApplicationContext;
  let dispose!: () => void;
  const presentation = createRoot((stop) => {
    dispose = stop;
    return createChannelPluginPresentation({
      details: NO_NATIVE_CHANNEL_SETTINGS,
      getContext: () => context,
      getChannelIds,
      isConnected: () => gateway.snapshot.phase === "connected",
    });
  });
  return { gateway, presentation, dispose };
}

it.each(["pending", "loaded"] as const)(
  "retires %s channel plugin metadata when read access is revoked",
  async (phase) => {
    const pending = createDeferred<PluginListResult>();
    const result: PluginListResult = {
      plugins: [
        {
          id: "slack",
          name: "Private workspace",
          installed: true,
          enabled: true,
          state: "enabled",
        },
      ],
      diagnostics: [],
      mutationAllowed: false,
    };
    const client = createTestGatewayClient(
      vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValue(result),
    );
    const request = vi.spyOn(client, "request");
    const { gateway, presentation, dispose } = setup(client, () => []);
    try {
      presentation.ensure(client);
      expect(request).toHaveBeenCalledOnce();
      if (phase === "loaded") {
        pending.resolve(result);
        await waitForSettled(() =>
          expect(presentation.pluginCatalog?.plugins[0]?.name).toBe("Private workspace"),
        );
      }

      gateway.snapshot.hello = gatewayHelloForMethods(["plugins.list"], []);
      presentation.ensure(client);
      expect(presentation.pluginCatalog).toBeNull();
      pending.resolve(result);
      await request.mock.results[0]!.value;
      expect(presentation.pluginCatalog).toBeNull();
      expect(request).toHaveBeenCalledOnce();

      gateway.snapshot.hello = gatewayHelloForMethods(["plugins.list"], ["operator.read"]);
      presentation.ensure(client);
      await waitForSettled(() =>
        expect(presentation.pluginCatalog?.plugins[0]?.name).toBe("Private workspace"),
      );
      expect(request).toHaveBeenCalledTimes(2);
    } finally {
      dispose();
    }
  },
);

it("uses direct artwork before the first eligible alias without rescanning on refresh", async () => {
  let visits = 0;
  const plugin = (id: string, channelIds: string[], hasIcon = true) => ({
    id,
    name: id,
    installed: true,
    enabled: true,
    state: "enabled" as const,
    channelIds,
    get hasIcon() {
      visits++;
      return hasIcon;
    },
  });
  const result: PluginListResult = {
    plugins: [
      plugin("first", ["direct", "shared", "other"]),
      plugin("second", ["shared", "later"]),
      plugin("shared", [], false),
      plugin("direct", []),
    ],
    diagnostics: [],
    mutationAllowed: false,
  };
  const client = createTestGatewayClient(async () => result);
  const channels = ["direct", "shared", "other"];
  const { gateway, presentation, dispose } = setup(client, () => channels);
  gateway.connection.gatewayUrl = "";
  let missing = 1;
  const owners = new WeakMap<Blob, string>();
  const fetchIcon = vi.fn(async (url: string) => {
    if (missing-- > 0) {
      return new Response(null, { status: 404 });
    }
    const response = new Response("icon", { headers: { "content-type": "image/png" } });
    const icon = new Blob(["icon"]);
    owners.set(icon, url.match(/first|second|direct/u)?.[0] ?? url);
    return Object.assign(response, { blob: async () => icon });
  });
  vi.stubGlobal("fetch", fetchIcon);
  const objectUrl = vi
    .spyOn(URL, "createObjectURL")
    .mockImplementation((icon) => `blob:${icon instanceof Blob ? owners.get(icon) : ""}`);
  try {
    presentation.ensure(client);
    await waitForSettled(() =>
      expect(presentation.pluginIconUrls).toEqual({ shared: "blob:first", other: "blob:first" }),
    );
    expect(fetchIcon).toHaveBeenCalledTimes(2);
    const loadedVisits = visits;
    channels.push("later");
    presentation.ensure(client);
    await waitForSettled(() =>
      expect(presentation.pluginIconUrls).toEqual({
        direct: "blob:direct",
        shared: "blob:first",
        other: "blob:first",
        later: "blob:second",
      }),
    );
    presentation.ensure(client);
    expect(fetchIcon).toHaveBeenCalledTimes(4);
    expect(visits).toBe(loadedVisits);
  } finally {
    vi.unstubAllGlobals();
    objectUrl.mockRestore();
    dispose();
  }
});
