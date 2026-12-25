import { CONTROL_UI_PLUGIN_AUTH_GRANT_TTL_MS } from "@openclaw-src/gateway/control-ui-plugin-frame-contract.ts";
import type { GatewayControlUiPluginTab } from "@ui/api/gateway.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { waitFor } from "../../../chat/tools/cards/testing/settle";
import { gatewayClient } from "../../../core/adapters/testing/gateway-fixture";
import { answerProbes, createPage, pluginConfig, postFrom } from "./testing/plugin-page";

/**
 * From ui/src/pages/plugin/plugin-page.session-navigation.browser.test.tsx. The click inside a real
 * frame is in testing/browser/frame.mjs.
 */
const pluginPath = "/plugins/example/panel";
const otherPluginPath = "/plugins/example/other";
const externalPath = "https://unrelated.example/panel";
const sessionKey = "agent:writer:subagent:11111111-2222-4333-8444-555555555555";
const message = { type: "openclaw-plugin-session-open", sessionKey };

beforeEach(() => {
  vi.stubGlobal("isSecureContext", true);
  answerProbes();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type MountOptions = Partial<Pick<GatewayControlUiPluginTab, "requiresGatewayAuth" | "path">> & {
  boardFace?: "dashboard";
};

async function mount(options: MountOptions = {}) {
  const descriptor: GatewayControlUiPluginTab = {
    pluginId: "example-plugin",
    id: "panel",
    label: "Example panel",
    path: options.path ?? pluginPath,
    requiresGatewayAuth: options.requiresGatewayAuth ?? true,
  };
  const config = pluginConfig([
    { pluginId: descriptor.pluginId, path: "/plugins/example", match: "prefix" },
  ]);
  const actions = { setSessionKey: vi.fn(), selectAgent: vi.fn(), navigate: vi.fn() };
  const rows = options.boardFace ? [{ key: sessionKey, boardFace: options.boardFace }] : [];
  const refresh = vi.fn(async () => config);
  const mounted = createPage([descriptor], gatewayClient(), (gateway, hello) => {
    Object.assign(gateway, { connectionRevision: 1, setSessionKey: actions.setSessionKey });
    hello.auth = { role: "operator", scopes: ["operator.read"] };
    return {
      basePath: "/console",
      config: { current: config, refresh },
      agents: { state: { agentsList: { defaultId: "main", agents: [] } } },
      agentSelection: { state: { selectedId: "main" }, set: actions.selectAgent },
      sessions: { state: { result: { sessions: rows } } },
      navigate: actions.navigate,
    } as unknown as ApplicationContext;
  });
  await waitFor(() => expect(mounted.frame()).not.toBeNull());
  return { ...mounted, ...actions, first: mounted.frame()!, descriptor, refresh };
}

it("opens the session with the base path, after its agent is selected", async () => {
  const { first, navigate, selectAgent, setSessionKey } = await mount();
  expect(first.getAttribute("sandbox")).toBe("allow-scripts");
  postFrom(first.contentWindow, message);
  expect(selectAgent).toHaveBeenCalledExactlyOnceWith("writer");
  expect(setSessionKey).toHaveBeenCalledExactlyOnceWith(sessionKey);
  expect(selectAgent.mock.invocationCallOrder[0]).toBeLessThan(
    setSessionKey.mock.invocationCallOrder[0]!,
  );
  expect(navigate).toHaveBeenCalledExactlyOnceWith("chat", {
    pathname: "/console/chat/writer/subagent/11111111-2222-4333-8444-555555555555",
    search: "?__openclawSessionFacePreference=1",
  });
});

it("preserves the existing preferred face and explicit global owner", async () => {
  const { first, navigate, selectAgent, setSessionKey } = await mount({ boardFace: "dashboard" });
  postFrom(first.contentWindow, message, window.location.origin);
  expect(navigate).toHaveBeenLastCalledWith("dashboard", {
    pathname: "/console/dashboard/writer/subagent/11111111-2222-4333-8444-555555555555",
  });
  postFrom(first.contentWindow, { ...message, sessionKey: "global", agentId: "research" });
  expect(selectAgent).toHaveBeenLastCalledWith("research");
  expect(setSessionKey).toHaveBeenLastCalledWith("global");
  expect(navigate).toHaveBeenLastCalledWith("chat", {
    pathname: "/console/chat/research",
    search: "?__openclawSessionFacePreference=1",
  });
});

it("rejects other windows, wrong origins, response channels, and malformed requests", async () => {
  const { first, navigate, selectAgent, setSessionKey } = await mount();
  postFrom(first.contentWindow, message, "https://unrelated.example");
  const other = document.createElement("iframe");
  document.body.append(other);
  postFrom(other.contentWindow, message);
  other.remove();
  const channel = new MessageChannel();
  postFrom(first.contentWindow, message, "null", [channel.port1]);
  channel.port1.close();
  channel.port2.close();
  for (const invalid of [
    null,
    [],
    "openclaw-plugin-session-open",
    { ...message, type: "openclaw-session-open" },
    { ...message, sessionKey: 1 },
    { ...message, sessionKey: "" },
    { ...message, sessionKey: " agent:writer:main" },
    { ...message, sessionKey: "x".repeat(513) },
    { ...message, sessionKey: "agent:writer:bad\nkey" },
    { ...message, sessionKey: "\ud800" },
    { ...message, sessionKey: "agent:writer:" },
    { ...message, sessionKey: "agent:writer::main" },
    { ...message, sessionKey: "https://unrelated.example" },
    { ...message, sessionKey: "agent:../writer:main" },
    { ...message, agentId: null },
    { ...message, agentId: "" },
    { ...message, sessionKey: "global", agentId: "../writer" },
    { ...message, agentId: "other-agent" },
    { ...message, url: "https://unrelated.example" },
    { ...message, prompt: "Do not run" },
  ]) {
    postFrom(first.contentWindow, invalid);
  }
  expect([navigate, selectAgent, setSessionKey].map((fn) => fn.mock.calls)).toEqual([[], [], []]);
  postFrom(first.contentWindow, message);
  expect(navigate).toHaveBeenCalledOnce();
});

it("rejects live descriptor, scope, client, and grant changes before a render", async () => {
  const { first, snapshot, hello, descriptor, gateway, navigate, setSessionKey } = await mount();
  function postWith<T, K extends keyof T>(target: T, key: K, value: T[K]) {
    const original = target[key];
    target[key] = value;
    postFrom(first.contentWindow, message);
    target[key] = original;
  }
  postWith(hello, "controlUiTabs", []);
  postWith(descriptor, "path", externalPath);
  postWith(descriptor, "path", otherPluginPath);
  postWith(descriptor, "requiresGatewayAuth", false);
  postWith(hello, "auth", { role: "operator", scopes: ["operator.approvals"] });
  postWith(snapshot, "phase", "reconnecting");
  postWith(snapshot, "client", gatewayClient());
  postWith(
    gateway as { connectionRevision: number },
    "connectionRevision",
    gateway.connectionRevision + 1,
  );
  postWith(snapshot, "hello", { ...hello });
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + CONTROL_UI_PLUGIN_AUTH_GRANT_TTL_MS + 1);
  postFrom(first.contentWindow, message);
  expect([navigate, setSessionKey].map((fn) => fn.mock.calls)).toEqual([[], []]);
});

it.each(["reconnect", "descriptor"] as const)("retires %s frames", async (change) => {
  const page = await mount();
  const { first, snapshot, descriptor, notify, frame, navigate } = page;
  const staleWindow = first.contentWindow;
  if (change === "reconnect") {
    snapshot.phase = "reconnecting";
    notify();
    expect(frame()).toBeNull();
    snapshot.phase = "connected";
    notify();
    postFrom(staleWindow, message);
    expect(navigate).not.toHaveBeenCalled();
    await waitFor(() => expect(frame() !== null && frame() !== first).toBe(true));
    expect(page.refresh).toHaveBeenCalledTimes(2);
  } else {
    for (const path of [otherPluginPath, pluginPath]) {
      descriptor.path = path;
      notify();
      await waitFor(() => expect(frame()?.getAttribute("src")).toBe(path));
    }
  }
  const current = frame()!;
  expect(current).not.toBe(first);
  postFrom(staleWindow, message);
  expect(navigate).not.toHaveBeenCalled();
  const currentWindow = current.contentWindow;
  postFrom(currentWindow, message);
  expect(navigate).toHaveBeenCalledOnce();
  page.unmount();
  postFrom(currentWindow, message);
  expect(navigate).toHaveBeenCalledOnce();
});

it.each([pluginPath, externalPath])("denies unauthenticated %s", async (path) => {
  const { first, navigate, refresh } = await mount({ requiresGatewayAuth: false, path });
  postFrom(first.contentWindow, message);
  expect(navigate).not.toHaveBeenCalled();
  expect(refresh).not.toHaveBeenCalled();
});
