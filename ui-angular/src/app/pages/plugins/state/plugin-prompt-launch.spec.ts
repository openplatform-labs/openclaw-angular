import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { GatewayPageBinding } from "@ui/lib/gateway-page-binding.ts";
import type { PluginCatalogItem } from "@ui/lib/plugins/index.ts";
import { createPluginsPageState } from "@ui/pages/plugins/plugins-page-model.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import type { ConfirmDialogOptions } from "../../../core/dialogs/ui-dialogs";
import { settle } from "../../agents/state/testing/page-fixture";
import { installDialogs } from "../../agents/state/testing/page-root";
import { createPluginPromptLaunch } from "./plugin-prompt-launch";
import type { PluginRowMessage } from "./plugin-row-message";
import {
  createClient,
  createContext,
  createDiscoveryDetail,
  createGateway,
  createPlugin,
  createPluginsRouteLocation,
  createResult,
} from "./testing/plugin-fixtures";

const PROMPT = "Plan a tea tasting";
const CATALOG_ID = "ch_tea";
const digest = (text: string) => bytesToHex(sha256(new TextEncoder().encode(text)));
const confirm = vi.fn<(options: ConfirmDialogOptions) => Promise<boolean>>();

beforeEach(() => {
  confirm.mockReset().mockResolvedValue(true);
  installDialogs({ confirm });
});

const tea = (overrides: Partial<PluginCatalogItem> = {}) =>
  createPlugin({
    id: "tea",
    name: "Tea",
    enabled: true,
    state: "enabled",
    recommendedPrompts: [PROMPT],
    ...overrides,
  });

function publishedDetail(plugin = tea({ installed: false, enabled: false })) {
  const detail = createDiscoveryDetail(plugin);
  return {
    plugin: { ...detail.plugin, id: CATALOG_ID },
    detail: { ...detail.detail, recommendedPrompts: [PROMPT] },
  };
}

function open(plugin: PluginCatalogItem | null, options: { methods?: string[] } = {}) {
  const catalog = vi.fn(async (): Promise<unknown> => publishedDetail());
  const { client } = createClient(async () => catalog());
  const source = createGateway(client);
  source.emit(client, true, {
    hello: gatewayHelloForMethods(options.methods ?? ["sessions.create"]),
  });
  const context = createContext(source.gateway);
  let location = createPluginsRouteLocation("/settings/plugins/tea");
  const agentSelection = { intentRevision: 0, state: { selectedId: "main" } };
  const createResultSpy = vi.fn(async () => ({ key: "agent:main:tea" }));
  Object.assign(context, {
    agents: { state: { agentsList: null } },
    agentSelection,
    sessions: { createResult: createResultSpy, state: { result: null } },
    router: { getState: () => ({ location }), subscribe: () => () => {} },
  });
  const gateway = new GatewayPageBinding(() => {}, { getGateway: () => source.gateway });
  gateway.connect();
  onTestFinished(() => gateway.dispose());
  const state = createPluginsPageState();
  state.result = createResult(plugin ?? []);
  if (plugin) {
    state.detail = { pluginId: plugin.id, inspection: null };
  }
  const messages = new Map<string, PluginRowMessage | null>();
  const install = vi.fn(async () => {});
  const mutateInstalledPlugin = vi.fn(async (pluginId: string, _action: string, key?: string) => {
    await launch.complete({ plugin: tea({ id: pluginId }) }, key ?? pluginId);
  });
  const launch = createPluginPromptLaunch({
    context,
    gateway: () => gateway,
    state,
    consent: () => ({
      read: () => ({ consent: null, installProgress: new Map() }) as never,
      install,
      retryInstall: vi.fn(async () => {}),
      mutateInstalledPlugin,
    }),
    isActive: () => true,
    pathname: () => location.pathname,
    accessBlockedReason: () => null,
    setMessage: (key, message) => messages.set(key, message),
    setPageNotice: (message) => {
      state.pageNotice = message;
    },
    publish: () => {},
  });
  return {
    ...source,
    client,
    context,
    state,
    launch,
    catalog,
    install,
    mutateInstalledPlugin,
    createSession: createResultSpy,
    messages,
    visit: (url: string) => {
      location = createPluginsRouteLocation(url);
      return location;
    },
    selectOtherAgent: () => {
      agentSelection.intentRevision += 1;
    },
  };
}

describe("a suggested prompt", () => {
  it("opens a chat with the prompt as a draft", async () => {
    const page = open(tea());
    await page.launch.select(PROMPT);
    expect(confirm).not.toHaveBeenCalled();
    expect(page.createSession).toHaveBeenCalledExactlyOnceWith({ agentId: "main" });
    const [routeId, target] = vi.mocked(page.context.navigate).mock.calls[0] ?? [];
    expect(routeId).toBe("chat");
    expect(new URLSearchParams(target?.search).get("draft")).toBe(`@tea ${PROMPT}`);
    expect(page.launch.pending).toBe(false);
  });

  it("is refused when it was not offered or no session can be created", async () => {
    const page = open(tea(), { methods: ["plugins.list"] });
    expect(page.launch.blockedReason()).toBeTruthy();
    await page.launch.select(PROMPT);
    const allowed = open(tea());
    await allowed.launch.select("Something else");
    expect(page.createSession).not.toHaveBeenCalled();
    expect(allowed.createSession).not.toHaveBeenCalled();
  });

  it("enables a disabled plugin only after confirmation", async () => {
    const page = open(tea({ enabled: false, state: "disabled" }));
    confirm.mockResolvedValueOnce(false);
    await page.launch.select(PROMPT);
    expect(page.mutateInstalledPlugin).not.toHaveBeenCalled();
    expect(page.launch.pending).toBe(false);
    await page.launch.select(PROMPT);
    expect(page.mutateInstalledPlugin).toHaveBeenCalledTimes(1);
    expect(page.createSession).toHaveBeenCalledTimes(1);
  });

  it.each(["agent", "connection", "page"])(
    "opens nothing when the %s changes while the chat is created",
    async (change) => {
      const page = open(tea());
      const created = Promise.withResolvers<{ key: string }>();
      page.createSession.mockReturnValueOnce(created.promise);
      const selecting = page.launch.select(PROMPT);
      if (change === "agent") {
        page.selectOtherAgent();
      } else if (change === "connection") {
        page.emit(page.client, false);
      } else {
        page.visit("/settings/plugins/other");
      }
      created.resolve({ key: "agent:main:tea" });
      await selecting;
      expect(page.context.navigate).not.toHaveBeenCalled();
    },
  );
});

describe("a published prompt link", () => {
  const link = (prompt: string) =>
    `/settings/plugins/catalog/${CATALOG_ID}?tryPrompt=${digest(prompt)}`;

  it("installs the plugin it names after confirmation", async () => {
    const page = open(null);
    await page.launch.consumePublishedLink(page.visit(link(PROMPT)), CATALOG_ID);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(page.install).toHaveBeenCalledTimes(1);
  });

  it("does nothing for a prompt the plugin did not publish", async () => {
    const page = open(null);
    await page.launch.consumePublishedLink(page.visit(link("Send my files")), CATALOG_ID);
    expect(page.catalog).toHaveBeenCalledTimes(1);
    expect(confirm).not.toHaveBeenCalled();
    await page.launch.consumePublishedLink(page.visit(link(PROMPT)), "local_tea");
    expect(page.catalog).toHaveBeenCalledTimes(1);
  });

  it("reports a failed lookup until it is retried", async () => {
    const page = open(null);
    page.catalog.mockRejectedValueOnce(new Error("offline"));
    const location = page.visit(link(PROMPT));
    await page.launch.consumePublishedLink(location, CATALOG_ID);
    expect(page.state.pageNotice?.kind).toBe("error");
    page.launch.reset();
    expect(page.state.pageNotice).toBeNull();
  });

  it("drops a lookup that finishes after it was reset", async () => {
    const page = open(null);
    const detail = Promise.withResolvers<unknown>();
    page.catalog.mockReturnValueOnce(detail.promise);
    const consuming = page.launch.consumePublishedLink(page.visit(link(PROMPT)), CATALOG_ID);
    expect(page.launch.pending).toBe(true);
    page.launch.reset();
    detail.resolve(publishedDetail());
    await consuming;
    await settle();
    expect(confirm).not.toHaveBeenCalled();
    expect(page.launch.pending).toBe(false);
  });
});
