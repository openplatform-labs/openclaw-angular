import { runInInjectionContext } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationContext } from "@ui/app/context.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { beforeEach, expect, it, vi } from "vitest";
import { createComposerPage, stubStorage } from "../testing/composer-page";
import { createChatComposerCapabilities } from "./chat-composer-capabilities";

beforeEach(() => {
  stubStorage();
});

function setup() {
  const listeners = new Set<() => void>();
  const runtimeConfig = {
    state: { configLoading: false, configSnapshot: { runtimeConfig: {} } },
    ensureLoaded: vi.fn(async () => undefined),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const tools = vi.fn(async (): Promise<unknown> => ({
    agentId: "main",
    profile: "full",
    groups: [],
  }));
  const page = createComposerPage({
    hello: gatewayHelloForMethods(["sessions.patch", "tools.effective"]),
    // SAFETY: the menu reads only the fields above.
    context: { runtimeConfig: runtimeConfig as unknown as ApplicationContext["runtimeConfig"] },
    respond: (method) => (method === "tools.effective" ? tools() : {}),
  });
  const capabilities = runInInjectionContext(page.injector, () =>
    createChatComposerCapabilities(page.state),
  );
  const configure = (config: object) => {
    runtimeConfig.state = {
      configLoading: false,
      configSnapshot: { runtimeConfig: config },
    };
    for (const listener of listeners) {
      listener();
    }
  };
  return { ...page, capabilities, configure, listeners, tools };
}

it("follows the configuration, the connection and the conversation", () => {
  const { capabilities, configure, publishGateway, state } = setup();
  expect(capabilities.menu()?.mcpServers).toEqual([]);
  configure({ mcp: { servers: { docs: { command: "docs-mcp", enabled: false } } } });
  expect(capabilities.menu()?.mcpServers).toMatchObject([{ name: "docs", enabled: false }]);
  expect(capabilities.menu()?.canAdmin).toBe(true);
  publishGateway({ hello: gatewayHelloForMethods([], ["operator.read"]) });
  expect(capabilities.menu()?.canAdmin).toBe(false);
  state.sessionKey = "agent:main:catalog:claude:gateway:42";
  expect(capabilities.menu()).toBeNull();
  expect(capabilities.dialogs()).toBeNull();
});

it("shows a tool read and repeats it once a run has ended with the menu closed", async () => {
  const { capabilities, state, tools } = setup();
  const discovery = {
    agentId: "main",
    profile: "pending",
    groups: [],
    notices: [
      { id: "mcp-not-yet-connected", severity: "info", message: "Later", servers: ["github"] },
    ],
  };
  tools.mockResolvedValueOnce(discovery);
  state.chatRunId = "run-1";
  TestBed.tick();
  capabilities.menu()?.onOpenToolAccess?.("github");
  expect(capabilities.menu()?.toolsEffectiveLoading).toBe(true);
  await vi.waitFor(() =>
    expect(capabilities.menu()?.toolsEffectiveResult?.profile).toBe("pending"),
  );
  capabilities.menu()?.onLoadView?.("connectors");
  expect(tools).toHaveBeenCalledOnce();
  // Nobody reads the menu while the run ends and the next one starts.
  state.chatRunId = null;
  state.chatRunId = "run-2";
  capabilities.menu()?.onLoadView?.("connectors");
  await vi.waitFor(() => expect(capabilities.menu()?.toolsEffectiveResult?.profile).toBe("full"));
  expect(tools).toHaveBeenCalledTimes(2);
});

it("opens the add-server dialog and stops listening with its page", () => {
  const { capabilities, leave, listeners } = setup();
  expect(capabilities.dialogs()?.addServer.open).toBe(false);
  capabilities.menu()?.onAddServer?.();
  expect(capabilities.dialogs()?.addServer.open).toBe(true);
  capabilities.dialogs()?.addServer.onCancel();
  expect(capabilities.dialogs()?.addServer.open).toBe(false);
  leave();
  expect(listeners.size).toBe(0);
});
