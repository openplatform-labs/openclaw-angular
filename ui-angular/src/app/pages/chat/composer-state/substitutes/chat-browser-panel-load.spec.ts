import type { SidebarPanelDefinitionParams } from "@ui/pages/chat/chat-pane-embedded-types.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { expect, it, vi } from "vitest";
import { createComposerHost } from "../testing/chat-pane";
import {
  Browser,
  prepareChatBrowserPanel,
  registerChatBrowserPanelView,
} from "./chat-browser-panel-load";

function panel(available = true) {
  const { host: state, request } = createComposerHost({
    hello: gatewayHelloForMethods(["browser.request"]),
    respond: () => ({ tabs: [] }),
  });
  state.browserPanelAvailable = available;
  // SAFETY: preparing the panel reads only the page state.
  const props = { state } as SidebarPanelDefinitionParams;
  return { props, state, request };
}

it("rejects while no Browser panel is registered and loads the registered one", async () => {
  await expect(Browser.preload()).rejects.toThrow("not registered");
  const view = {};
  const load = vi.fn(async () => view);
  const release = registerChatBrowserPanelView(load);
  await expect(Browser.preload()).resolves.toBe(view);
  const replaced = registerChatBrowserPanelView(async () => "newer");
  release();
  await expect(Browser.preload()).resolves.toBe("newer");
  replaced();
  await expect(Browser.preload()).rejects.toThrow("not registered");
});

it("reads the session's tabs ahead of the panel", async () => {
  const { props, request } = panel();
  prepareChatBrowserPanel(props);
  await vi.waitFor(() => expect(request).toHaveBeenCalled());
  expect(request.mock.calls[0]?.[0]).toBe("browser.request");
});

it.each(["unavailable", "offline"])("reads nothing while the browser is %s", async (reason) => {
  const { props, state, request } = panel(reason !== "unavailable");
  state.connected = reason !== "offline";
  prepareChatBrowserPanel(props);
  await vi.dynamicImportSettled();
  expect(request).not.toHaveBeenCalled();
});
