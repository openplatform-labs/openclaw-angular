import { TestBed } from "@angular/core/testing";
import { publishMcpAppContext } from "@ui/lib/mcp-app-context.ts";
import { resetChatThreadState } from "@ui/pages/chat/chat-thread.ts";
import { resetThreadPresentation } from "@ui/pages/chat/components/chat-thread-interactions.ts";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prepareJsdomForPopovers } from "../../shared/floating/testing/popover-dom";
import { createFakeViewOwner, loadedView } from "../../shared/mcp-app/testing/fake-view-owner";
import { McpAppView } from "../../shared/mcp-app/view/mcp-app-view";
import { MCP_APP_VIEW } from "../../shared/mcp-app/view/mcp-app-view.token";
import { MCP_APP_VIEW_OWNER } from "../../shared/mcp-app/view/mcp-app-view-owner";
import { saved } from "./live-events/testing/live-chat-fixture";
import { SESSION_KEY, sessionRow } from "./pane/testing/pane-core-fixture";
import { memoryStorage } from "./send-engine/testing/chat-send-host";
import { openChatPage } from "./testing/chat-page-fixture";

prepareJsdomForPopovers();

const DISCOVER = ["mcp.app.discover", "mcp.app.mention", "mcp.app.launch"];
const main = sessionRow({ status: "done", displayName: "Main" });
const parts = {
  serverName: "parts",
  label: "Parts plugin",
  mentionTool: "search",
  entrypoints: [
    {
      title: "Parts tray",
      toolName: "tray",
      resourceUri: "ui://parts/tray",
      entrypoint: { type: "thread" },
    },
  ],
};
const appMessage = {
  ...saved("assistant", "", 1),
  content: [
    {
      type: "canvas",
      preview: {
        kind: "canvas",
        surface: "assistant_message",
        render: "url",
        title: "Seat map",
        preferredHeight: 320,
        mcpApp: { viewId: "view-seats" },
      },
      rawText: '{"seats":4}',
    },
  ],
};

async function openPage(methods: string[], messages: unknown[] = [saved("assistant", "Hello", 1)]) {
  const runs = createFakeViewOwner();
  TestBed.configureTestingModule({
    providers: [
      { provide: MCP_APP_VIEW, useValue: loadedView(McpAppView) },
      { provide: MCP_APP_VIEW_OWNER, useValue: runs.create },
    ],
  });
  const page = await openChatPage("/chat/main", {
    rows: [main],
    methods,
    handlers: {
      "chat.history": () => ({ messages, sessionId: main.sessionId, sessionInfo: main }),
      "mcp.app.discover": () => ({ servers: [parts] }),
      "mcp.app.launch": () => ({ viewId: "view-tray" }),
    },
  });
  Object.assign(page.context.runtimeConfig, { ensureLoaded: async () => undefined });
  const find = (selector: string) => page.visiblePane().querySelector<HTMLElement>(selector);
  const button = (text: string) =>
    [...page.visiblePane().querySelectorAll("button")].find((candidate) =>
      candidate.textContent?.includes(text),
    );
  return { ...page, runs, find, button };
}

beforeEach(() => {
  vi.stubGlobal("sessionStorage", memoryStorage());
  vi.stubGlobal("localStorage", memoryStorage());
  vi.stubGlobal("indexedDB", new IDBFactory());
  return () => {
    resetThreadPresentation();
    resetChatThreadState();
  };
});

describe("MCP apps in a conversation", { timeout: 30_000 }, () => {
  it("runs the app of a message in its place", async () => {
    const page = await openPage([], [appMessage]);
    await page.until(() => expect(page.find("mcp-app-view")).not.toBeNull());
    const app = page.find("mcp-app-view")!;
    expect(app).toMatchObject({
      sessionKey: SESSION_KEY,
      viewId: "view-seats",
      title: "Seat map",
      height: 320,
    });
    expect(app.closest(".chat-virtual-row")).not.toBeNull();
    expect(page.runs.calls).toContain("start");

    expect(page.find(".chat-tool-card__widget-raw pre")).toBeNull();
    page.find(".chat-tool-card__widget-actions-trigger")!.click();
    await page.until(() => expect(page.button("Show raw details")).toBeDefined());
    page.button("Show raw details")!.click();
    await page.until(() =>
      expect(page.find(".chat-tool-card__widget-raw pre")?.textContent).toContain('"seats"'),
    );
  });

  // From ui/src/e2e/mcp-app-resources.e2e.test.ts.
  it("asks for no apps when the gateway does not offer them", async () => {
    const page = await openPage([]);
    expect(page.find("openclaw-mcp-app-catalog")).toBeNull();
    expect(page.calls("mcp.app.discover")).toEqual([]);
    expect(page.find("openclaw-mcp-app-context-strip")?.textContent).toBe("");
  });

  it("opens an app of the session in the side panel", async () => {
    const page = await openPage(DISCOVER);
    await page.until(() => expect(page.button("Conversation apps")).toBeDefined());
    expect(page.find(".agent-chat__composer-lede openclaw-mcp-app-catalog")).not.toBeNull();
    expect(page.calls("mcp.app.discover")[0]?.params).toMatchObject({ sessionKey: SESSION_KEY });
    page.button("Conversation apps")!.click();
    await page.until(() => expect(page.button("Parts tray")).toBeDefined());
    page.button("Parts tray")!.click();
    await page.until(() =>
      expect(page.find("openclaw-mcp-app-panel mcp-app-view")).toMatchObject({
        viewId: "view-tray",
      }),
    );
    expect(page.calls("mcp.app.launch")[0]?.params).toMatchObject({
      sessionKey: SESSION_KEY,
      serverName: "parts",
      toolName: "tray",
    });

    page.disconnect();
    await page.settle();
    expect(page.find("openclaw-mcp-app-catalog")).not.toBeNull();
  });

  it("offers the resources of the apps in the plus menu", async () => {
    const page = await openPage(DISCOVER);
    await page.until(() => expect(page.button("Conversation apps")).toBeDefined());
    page.find('button[aria-label="Add attachment"]')!.click();
    await page.until(() => expect(page.find('[data-value="open-resources"]')).not.toBeNull());
  });

  it("offers no resources beside the app of the page of the apps", async () => {
    const page = await openPage([]);
    page.page.classList.add("mcp-app-workspace");
    const { client, hello } = page.gateway.snapshot;
    page.publish({
      client,
      hello: hello && {
        ...hello,
        features: { ...hello.features, methods: [...(hello.features?.methods ?? []), ...DISCOVER] },
      },
    });
    await page.until(() => expect(page.button("Conversation apps")).toBeDefined());
    page.find('button[aria-label="Add attachment"]')!.click();
    await page.settle();
    expect(page.find('[data-value="open-resources"]')).toBeNull();
  });

  it("shows above the text what an app adds to the message", async () => {
    const page = await openPage([]);
    publishMcpAppContext(page.gateway.snapshot.client!, {
      sessionKey: SESSION_KEY,
      agentId: "main",
      viewId: "view-seats",
      title: "Seat map",
      state: {
        updateId: "update-1",
        content: [{ type: "text", text: "Seat 12A", _meta: { "openai/title": "Seat 12A" } }],
      },
    });
    await page.until(() =>
      expect(
        page.find(".agent-chat__composer-lede openclaw-mcp-app-context-strip")?.textContent,
      ).toContain("Seat 12A"),
    );
  });
});
