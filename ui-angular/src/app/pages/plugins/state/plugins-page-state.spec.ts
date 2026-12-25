import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { i18n } from "@ui/i18n/index.ts";
import type { PluginsInspectResult } from "@ui/lib/plugins/index.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import type {
  ConfirmDialogChoice,
  ConfirmDialogChoiceOptions,
  ConfirmDialogOptions,
} from "../../../core/dialogs/ui-dialogs";
import { settle } from "../../agents/state/testing/page-fixture";
import { createRoot, installDialogs, waitForSettled } from "../../agents/state/testing/page-root";
import { createPluginsPage } from "./plugins-page-state";
import { loadPluginsRouteData, pluginsRouteKey } from "./route";
import {
  createClient,
  createContext,
  createGateway,
  createInspectResult,
  createPlugin,
  createPluginCapabilities,
  createPluginsRouteLocation,
  createResult,
} from "./testing/plugin-fixtures";

const removable = () =>
  createPlugin({ id: "thing", name: "Thing", origin: "global", removable: true });
const confirm = vi.fn<(options: ConfirmDialogOptions) => Promise<boolean>>();
const choice = vi.fn<(options: ConfirmDialogChoiceOptions) => Promise<ConfirmDialogChoice>>();
let closePage = () => {};

beforeEach(async () => {
  await i18n.setLocale("en");
  confirm.mockReset().mockResolvedValue(true);
  choice.mockReset().mockResolvedValue(null);
  installDialogs({ confirm, choice });
  vi.spyOn(window, "open").mockReturnValue(null);
});
afterEach(() => {
  closePage();
  vi.restoreAllMocks();
});

function openPlugins(
  path: string,
  handlers: Record<string, (params: unknown) => unknown>,
  options: { methods?: string[]; config?: Record<string, unknown> } = {},
) {
  const { client, request } = createClient(async (method, params) => {
    const handler = handlers[method];
    if (!handler) {
      throw new Error(`Unexpected request: ${method}`);
    }
    return handler(params);
  });
  const source = createGateway(client);
  if (options.methods) {
    const known = source.gateway.snapshot.hello?.features?.methods ?? [];
    source.emit(client, true, { hello: gatewayHelloForMethods([...known, ...options.methods]) });
  }
  const context: ApplicationContext = createContext(source.gateway);
  if (options.config) {
    Object.assign(context.runtimeConfig.state, {
      configSnapshot: { config: options.config, sourceConfig: options.config, hash: "h" },
    });
  }
  const element = document.createElement("div");
  const page = createRoot((dispose) => {
    closePage = dispose;
    return createPluginsPage({ context, element: () => element });
  });
  const visit = (next: string) =>
    page.setRoute(
      loadPluginsRouteData(context, createPluginsRouteLocation(next), new AbortController().signal),
      next.startsWith("/settings") ? "settings" : "discovery",
    );
  visit(path);
  return {
    ...source,
    client,
    context,
    page,
    visit,
    handlers,
    calls: (method: string) => request.mock.calls.filter(([name]) => name === method),
    publishGeneration: (generation: number) =>
      source.emit(client, true, {
        hello: source.gateway.snapshot.hello,
        pluginCapabilities: createPluginCapabilities(generation),
      }),
  };
}

describe("installed plugins", () => {
  it("keeps the list through a failed refresh and its retry", async () => {
    const test = openPlugins("/settings/plugins", { "plugins.list": () => createResult() });
    await waitForSettled(() => expect(test.page.read().result?.plugins).toHaveLength(1));
    test.handlers["plugins.list"] = () => {
      throw new Error("Inventory unavailable");
    };
    test.publishGeneration(1);
    await waitForSettled(() => expect(test.page.read().error).toContain("Inventory unavailable"));
    expect(test.page.read().result?.plugins).toHaveLength(1);
    test.handlers["plugins.list"] = () => createResult(createPlugin({ name: "Updated" }));
    await test.page.refreshCatalog();
    expect(test.page.read().result?.plugins[0]?.name).toBe("Updated");
    expect(test.page.read().error).toBeNull();
  });

  it("clears the list for a new client and reads it again", async () => {
    const test = openPlugins("/settings/plugins", { "plugins.list": () => createResult() });
    await waitForSettled(() => expect(test.page.read().result).not.toBeNull());
    const next = createDeferred<unknown>();
    const replacement = createClient(() => next.promise);
    test.emit(replacement.client, true);
    expect(test.page.read().result).toBeNull();
    next.resolve(createResult([]));
    await waitForSettled(() => expect(test.page.read().result?.plugins).toEqual([]));
  });

  it("shows nothing and allows no change after access is lost", async () => {
    const test = openPlugins("/settings/plugins", { "plugins.list": () => createResult() });
    await waitForSettled(() => expect(test.page.canMutate()).toBe(true));
    test.emit(test.client, true, { hello: gatewayHelloForMethods(["plugins.list"], []) });
    expect(test.page.read().result).toBeNull();
    expect(test.page.canMutate()).toBe(false);
    expect(test.page.accessBlockedReason()).toBeTruthy();
  });

  it("ignores an inspection that belongs to a plugin no longer shown", async () => {
    const first = createDeferred<unknown>();
    const alpha = createPlugin({ id: "alpha", name: "Alpha" });
    const beta = createPlugin({ id: "beta", name: "Beta" });
    const inspected = (plugin: typeof alpha) => createInspectResult({ plugin });
    const test = openPlugins("/settings/plugins/alpha", {
      "plugins.list": () => createResult([alpha, beta]),
      "plugins.inspect": (params) =>
        (params as { pluginId: string }).pluginId === "alpha" ? first.promise : inspected(beta),
    });
    await waitForSettled(() => expect(test.calls("plugins.inspect")).not.toHaveLength(0));
    test.visit("/settings/plugins/beta");
    await waitForSettled(() => expect(test.page.read().detail?.inspection?.plugin.id).toBe("beta"));
    first.resolve(inspected(alpha));
    await settle();
    expect(test.page.read().detail?.pluginId).toBe("beta");
  });
});

describe("removing a plugin", () => {
  const open = (options: Parameters<typeof openPlugins>[2] = {}, providers: string[] = []) => {
    const inspection = createInspectResult({ plugin: removable() });
    inspection.declared.providers = providers;
    return openPlugins(
      "/settings/plugins/thing",
      {
        "plugins.list": () => createResult([createPlugin(), removable()]),
        "plugins.inspect": () => inspection,
        "plugins.uninstall": () => ({
          ok: true,
          pluginId: "thing",
          removed: [],
          warnings: ["Some plugin files could not be removed."],
        }),
      },
      options,
    );
  };
  const ready = (test: ReturnType<typeof open>) =>
    waitForSettled(() => expect(test.page.read().detail?.inspection).toBeTruthy());

  it("sends nothing when the confirmation is cancelled", async () => {
    const test = open();
    await ready(test);
    confirm.mockResolvedValueOnce(false);
    await test.page.uninstall("thing", "plugin:thing");
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Remove Thing?", danger: true }),
    );
    expect(test.calls("plugins.uninstall")).toHaveLength(0);
  });

  it("removes it, reports warnings and leaves its page", async () => {
    const test = open();
    await ready(test);
    await test.page.uninstall("thing", "plugin:thing");
    expect(test.calls("plugins.uninstall")).toEqual([["plugins.uninstall", { pluginId: "thing" }]]);
    expect(test.page.read().pageNotice?.text).toContain("Some plugin files could not be removed.");
    expect(test.context.replace).toHaveBeenCalledWith("plugin-settings", {
      pathname: "/settings/plugins",
    });
    expect(test.page.read().busy["plugin:thing"]).toBeUndefined();
  });

  it("does not remove it after the gateway was replaced during confirmation", async () => {
    const test = open();
    await ready(test);
    const answer = createDeferred<boolean>();
    confirm.mockReturnValueOnce(answer.promise);
    const removal = test.page.uninstall("thing", "plugin:thing");
    await waitForSettled(() => expect(confirm).toHaveBeenCalled());
    const replacement = createClient(async () => createResult([removable()]));
    test.emit(replacement.client, true);
    answer.resolve(true);
    await removal;
    expect(test.calls("plugins.uninstall")).toHaveLength(0);
    expect(replacement.request.mock.calls.map(([method]) => method)).not.toContain(
      "plugins.uninstall",
    );
  });

  it("warns when it provides the default model and keeps the selection explicit", async () => {
    const config = { agents: { defaults: { model: { primary: "audit/chat" } } } };
    const test = open({ config }, ["audit"]);
    await ready(test);
    choice.mockResolvedValueOnce("alternative");
    await test.page.uninstall("thing", "plugin:thing");
    expect(choice).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining("audit/chat") }),
    );
    expect(test.context.navigate).toHaveBeenCalledWith("model-providers");
    expect(test.calls("plugins.uninstall")).toHaveLength(0);
    choice.mockResolvedValueOnce("confirm");
    await test.page.uninstall("thing", "plugin:thing");
    expect(test.calls("plugins.uninstall")).toHaveLength(1);
  });

  it("warns when the model cannot be checked", async () => {
    const test = open({}, ["audit"]);
    await ready(test);
    await test.page.uninstall("thing", "plugin:thing");
    expect(choice).toHaveBeenCalledOnce();
    expect(confirm).not.toHaveBeenCalled();
    expect(test.calls("plugins.uninstall")).toHaveLength(0);
  });
});

describe("plugin accounts", () => {
  type AuthState = NonNullable<PluginsInspectResult["mcpAuth"]>[number]["state"];
  const inspectionWith = (state: AuthState) =>
    createInspectResult({ mcpAuth: [{ serverName: "server", state }] });
  const enabled = createResult(createPlugin({ enabled: true, state: "enabled" }));
  const open = (
    handlers: Record<string, () => unknown>,
    methods = ["mcp.authLogin", "mcp.authLogout"],
  ) =>
    openPlugins(
      "/settings/plugins/workboard",
      { "plugins.list": () => enabled, ...handlers },
      { methods },
    );
  const account = (test: ReturnType<typeof open>) =>
    test.page.read().detail?.inspection?.mcpAuth?.[0]?.state;

  it("signs in and then shows the state the gateway reports", async () => {
    let done = false;
    const test = open({
      "plugins.inspect": () => inspectionWith(done ? "authorized" : "requires-authorization"),
      "mcp.authLogin": () => {
        done = true;
        return { done: true, status: "done" };
      },
    });
    await waitForSettled(() => expect(account(test)).toBe("requires-authorization"));
    await test.page.mcpLogin.start("server");
    expect(test.calls("mcp.authLogin")[0]?.[1]).toEqual({
      serverName: "server",
      sessionId: expect.any(String),
    });
    await waitForSettled(() => expect(account(test)).toBe("authorized"));
    expect(test.page.mcpLogin.busy).toBe(false);
  });

  it("signs out only after confirmation", async () => {
    let signedOut = false;
    const test = open({
      "plugins.inspect": () => inspectionWith(signedOut ? "unauthenticated" : "authorized"),
      "mcp.authLogout": () => {
        signedOut = true;
        return { serverName: "server" };
      },
    });
    await waitForSettled(() => expect(account(test)).toBe("authorized"));
    confirm.mockResolvedValueOnce(false);
    await test.page.mcpLogin.signOut("server");
    expect(test.calls("mcp.authLogout")).toHaveLength(0);
    await test.page.mcpLogin.signOut("server");
    expect(test.calls("mcp.authLogout")).toHaveLength(1);
    expect(account(test)).toBe("unauthenticated");
  });

  it.each([
    ["the dialog cannot open", "Your account is still signed in."],
    ["the gateway refuses", "Credential store is unavailable."],
  ])("keeps the account when %s", async (reason, text) => {
    const test = open({
      "plugins.inspect": () => inspectionWith("authorized"),
      "mcp.authLogout": () => {
        throw new Error("Credential store is unavailable.");
      },
    });
    await waitForSettled(() => expect(account(test)).toBe("authorized"));
    if (reason === "the dialog cannot open") {
      confirm.mockRejectedValueOnce(new Error("chunk failed to load"));
    }
    await test.page.mcpLogin.signOut("server");
    expect(test.page.read().messages["plugin:workboard"]).toMatchObject({
      kind: "error",
      text: expect.stringContaining(text),
    });
    expect(account(test)).toBe("authorized");
    expect(test.page.mcpLogin.busy).toBe(false);
  });

  it("does not sign in when the gateway does not offer it", async () => {
    const test = open({ "plugins.inspect": () => inspectionWith("requires-authorization") }, []);
    await waitForSettled(() => expect(account(test)).toBe("requires-authorization"));
    await test.page.mcpLogin.start("server");
    expect(test.calls("mcp.authLogin")).toHaveLength(0);
    expect(window.open).not.toHaveBeenCalled();
  });
});

describe("enabling a plugin", () => {
  it.each([true, false])("shows the chosen state while saving (rejected=%s)", async (rejected) => {
    const saving = createDeferred<unknown>();
    const plugin = createPlugin();
    const enabled = createPlugin({ enabled: true, state: "enabled" });
    let saved = false;
    const test = openPlugins("/settings/plugins", {
      "plugins.list": () => createResult(saved ? enabled : plugin),
      "plugins.setEnabled": () => saving.promise,
    });
    await waitForSettled(() => expect(test.page.read().result).not.toBeNull());
    const change = test.page.consent.mutateInstalledPlugin(
      "workboard",
      "enable",
      "plugin:workboard",
    );
    await waitForSettled(() => expect(test.calls("plugins.setEnabled")).toHaveLength(1));
    expect(test.page.presentedEnabled("workboard")).toBe(true);
    expect(test.page.mutationSaving()).toBe(true);
    if (rejected) {
      saving.reject(new Error("refused"));
    } else {
      saved = true;
      saving.resolve({ ok: true, plugin: enabled, restartRequired: false });
    }
    await change;
    await waitForSettled(() => expect(test.page.mutationSaving()).toBe(false));
    expect(test.page.presentedEnabled("workboard")).toBe(!rejected);
    expect(Boolean(test.page.read().messages["plugin:workboard"]?.kind === "error")).toBe(rejected);
  });
});

describe("addresses", () => {
  it("does not read the page again when only a filter changes", () => {
    const key = (url: string) => pluginsRouteKey(createPluginsRouteLocation(url));
    expect(key("/plugins?category=tools&intent=x&capabilities=y")).toBe(key("/plugins"));
    expect(key("/plugins?view=settings")).not.toBe(key("/plugins"));
    expect(key("/plugins/a")).not.toBe(key("/plugins/b"));
  });

  it("starts no inventory read for an aborted visit or without access", () => {
    const { client, request } = createClient(async () => createResult());
    const { gateway, emit } = createGateway(client);
    const location = createPluginsRouteLocation("/settings/plugins");
    const aborted = AbortSignal.abort();
    expect(loadPluginsRouteData({ gateway }, location, aborted).inventory).toBeUndefined();
    emit(client, true, { hello: gatewayHelloForMethods(["plugins.list"], []) });
    const { signal } = new AbortController();
    expect(loadPluginsRouteData({ gateway }, location, signal).inventory).toBeUndefined();
    expect(request).not.toHaveBeenCalled();
  });
});
