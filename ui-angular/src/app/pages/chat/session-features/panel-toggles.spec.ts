import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import {
  BROWSER_PANEL_TOGGLE_EVENT,
  DESKTOP_PANEL_TOGGLE_EVENT,
  LINK_READER_PANEL_TOGGLE_EVENT,
  PLUGIN_PANEL_TOGGLE_EVENT,
  TERMINAL_PANEL_DOCK_BOTTOM_EVENT,
  TERMINAL_PANEL_TOGGLE_EVENT,
} from "@ui/components/panel-toggle-contract.ts";
import { rememberSessionPanelToggle } from "@ui/components/session-panel-toggle-buffer.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SESSION_KEY } from "../live-events/testing/live-chat-fixture";
import { createPaneDouble, type PaneDoubleInit } from "./testing/pane-double";

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

const send = (name: string, detail?: unknown) => {
  const event = new CustomEvent(name, { detail, cancelable: true });
  window.dispatchEvent(event);
  return event;
};
const slots = (pane: ReturnType<typeof createPaneDouble>) =>
  pane.layout().columns.flatMap((column) => column.panels.map((panel) => panel.slot));

const capabilities: NonNullable<ApplicationGatewaySnapshot["pluginCapabilities"]> = {
  ok: true,
  descriptors: [],
  methods: ["forge.item"],
  controlUiLinkReaders: [
    {
      pluginId: "forge",
      id: "items",
      label: "Forge",
      linkReader: {
        hosts: ["forge.example"],
        pathPattern: "^/items/[0-9]+$",
        detailMethod: "forge.item",
      },
    },
  ],
};

it("keeps an event until its panel is mounted, then delivers it once", async () => {
  const pane = createPaneDouble();
  const event = send(BROWSER_PANEL_TOGGLE_EVENT, { open: true });
  expect(slots(pane)).toEqual(["browser"]);
  expect([...pane.toggles.pending()]).toEqual(["browser"]);
  pane.toggles.flush();
  expect(pane.deliverPanelEvent).not.toHaveBeenCalled();
  pane.panelHosts.add("browser");
  pane.toggles.flush();
  pane.toggles.flush();
  await vi.waitFor(() => expect(pane.toggles.pending().size).toBe(0));
  expect(pane.deliverPanelEvent.mock.calls).toEqual([["browser", event]]);
});

it("closes the panel and forgets what waited for it", () => {
  const pane = createPaneDouble();
  send(BROWSER_PANEL_TOGGLE_EVENT, { open: true });
  send(BROWSER_PANEL_TOGGLE_EVENT, { open: false });
  expect(pane.toggles.pending().size).toBe(0);
  expect(pane.layout().open).not.toBe(true);
});

it("ignores events for another session or while the pane is not active", () => {
  const pane = createPaneDouble();
  send(DESKTOP_PANEL_TOGGLE_EVENT, { open: true, sessionKey: "agent:main:elsewhere" });
  pane.active.set(false);
  send(BROWSER_PANEL_TOGGLE_EVENT, { open: true });
  pane.active.set(true);
  pane.presented.set(false);
  send(TERMINAL_PANEL_TOGGLE_EVENT, { open: true });
  expect(slots(pane)).toEqual([]);
});

it("takes an event that arrived before the pane", () => {
  const pane = createPaneDouble();
  const event = new CustomEvent(DESKTOP_PANEL_TOGGLE_EVENT, {
    detail: { open: true, sessionKey: SESSION_KEY, environmentId: "machine" },
  });
  rememberSessionPanelToggle("desktop", event);
  pane.toggles.flush();
  expect(pane.layout().columns[0]?.panels[0]).toMatchObject({
    slot: "desktop",
    environmentId: "machine",
  });
});

it("accepts a link only when a reader of the gateway can open it", async () => {
  const pane = createPaneDouble({ snapshot: { pluginCapabilities: capabilities } });
  const other = send(LINK_READER_PANEL_TOGGLE_EVENT, { url: "https://forge.example/about" });
  expect(other.defaultPrevented).toBe(false);
  expect(slots(pane)).toEqual([]);
  const first = send(LINK_READER_PANEL_TOGGLE_EVENT, { url: "https://forge.example/items/1" });
  const second = send(LINK_READER_PANEL_TOGGLE_EVENT, { url: "https://forge.example/items/2" });
  expect(first.defaultPrevented).toBe(true);
  pane.panelHosts.add("link-reader");
  pane.toggles.flush();
  await vi.waitFor(() => expect(pane.toggles.pending().size).toBe(0));
  expect(pane.deliverPanelEvent.mock.calls).toEqual([
    ["link-reader", first],
    ["link-reader", second],
  ]);
});

it("opens and docks a registered plugin panel", () => {
  const init: PaneDoubleInit = {
    context: {
      plugins: {
        registrations: () => [{ key: "review/document" }],
        subscribe: () => () => undefined,
      },
    },
  };
  const pane = createPaneDouble(init);
  const detail = { pluginId: "review", panelId: "document", sessionKey: SESSION_KEY, open: true };
  send(PLUGIN_PANEL_TOGGLE_EVENT, { ...detail, panelId: "unknown" });
  expect(slots(pane)).toEqual([]);
  send(PLUGIN_PANEL_TOGGLE_EVENT, { ...detail, dock: "bottom" });
  expect(slots(pane)).toEqual(["plugin:review/document"]);
  expect(pane.layout().dock).toBe("bottom");
});

it("moves the terminal out of the pane, and stops listening when it is destroyed", () => {
  const pane = createPaneDouble();
  send(TERMINAL_PANEL_TOGGLE_EVENT, { open: true });
  expect(slots(pane)).toEqual(["terminal"]);
  send(TERMINAL_PANEL_DOCK_BOTTOM_EVENT);
  expect(slots(pane)).toEqual([]);
  pane.close();
  send(BROWSER_PANEL_TOGGLE_EVENT, { open: true });
  expect(slots(pane)).toEqual([]);
});
