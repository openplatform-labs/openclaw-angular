import { patchSettings, loadSettings } from "@ui/app/settings.ts";
import { resetChatThreadState } from "@ui/pages/chat/chat-thread.ts";
import { resetThreadPresentation } from "@ui/pages/chat/components/chat-thread-interactions.ts";
import { insertPane, singlePaneLayout } from "@ui/pages/chat/split-layout.ts";
import { buildLocalUserMessage } from "@ui/pages/chat/user-message-content.ts";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { saved } from "./live-events/testing/live-chat-fixture";
import { SESSION_KEY, sessionRow } from "./pane/testing/pane-core-fixture";
import { memoryStorage } from "./send-engine/testing/chat-send-host";
import { openChatPage, type OpenedChatPage } from "./testing/chat-page-fixture";

const main = sessionRow({ status: "done", displayName: "Main" });
const other = sessionRow({
  key: "agent:main:research",
  sessionId: "session-2",
  status: "done",
  displayName: "Research",
});
const rows = [main, other];
const PENDING = "openclaw-pending-session-create";

const answers = {
  "chat.history": ({ sessionKey }: Record<string, unknown>) => {
    const row = rows.find(({ key }) => key === sessionKey);
    return {
      messages: row ? [saved("assistant", `Transcript of ${row.displayName}`, 1)] : [],
      sessionId: row?.sessionId,
      sessionInfo: row,
    };
  },
};

const button = ({ page }: OpenedChatPage, name: string) =>
  [...page.querySelectorAll("button")].find(
    (candidate) => (candidate.getAttribute("aria-label") ?? candidate.textContent?.trim()) === name,
  );

/** The window of jsdom always has 1024 px. */
const matchMedia = window.matchMedia.bind(window);
const showWidth = (width: number) => {
  vi.stubGlobal("matchMedia", (query: string) => {
    const maximum = /max-width: (\d+)px/u.exec(query)?.[1];
    return matchMedia(maximum && width > Number(maximum) ? "not all" : query);
  });
};

beforeEach(() => {
  vi.stubGlobal("sessionStorage", memoryStorage());
  vi.stubGlobal("localStorage", memoryStorage());
  vi.stubGlobal("indexedDB", new IDBFactory());
  return () => {
    resetThreadPresentation();
    resetChatThreadState();
  };
});

// From ui/src/pages/chat/chat-page-pending-create.test.ts, which mounts the Solid page.
describe("a session that is being created", { timeout: 30_000 }, () => {
  it.each([
    { split: false, agent: true },
    { split: true, agent: true },
    { split: false, agent: false },
  ])("stands in the place of the transcript (split: $split, agent: $agent)", async (scenario) => {
    if (scenario.split) {
      showWidth(1280);
      patchSettings({
        chatSplitLayout: insertPane(
          singlePaneLayout("c1", "p1", SESSION_KEY),
          "p1",
          SESSION_KEY,
          "right",
        ),
      });
    }
    const agentId = "bot-30c3b5be-7f13-4057-866c-17b3c6d51896";
    const sessionKey = `agent:${agentId}:main`;
    const page = await openChatPage("/chat/main", {
      rows,
      handlers: {
        ...answers,
        "sessions.resolve": () => ({ ok: true, key: sessionKey, agentId }),
      },
    });
    await page.until(() => expect(page.texts()).toEqual(["Transcript of Main"]));

    const displayName = scenario.agent ? "New agent" : "New conversation";
    if (scenario.agent) {
      Object.assign(page.context.agents.state, {
        pendingAgent: { id: agentId, name: displayName },
      });
    }
    const clear = page.context.chatSubmissions.beginCreate({
      creation: { sessionKey, admitted: false },
      displayName,
      message: null,
      canDisplay: () => true,
    });
    page.route.open(`/chat/${agentId}`);
    await page.settle();
    const pending = page.page.querySelector(PENDING);
    expect(pending).not.toBeNull();
    expect(pending?.textContent).toContain(displayName);
    const indicator = pending?.querySelector(".chat-thread-inner .chat-working-indicator");
    expect(indicator?.textContent).toContain(scenario.agent ? "Creating new agent" : "Starting");
    expect(pending?.textContent).not.toContain(agentId);
    expect(pending?.textContent).not.toContain("Reconnecting");
    expect(pending?.querySelector(".chat-group.user, .chat-group.assistant .chat-text")).toBeNull();
    expect(pending?.querySelector("textarea")?.disabled).toBe(true);
    clear();
  });

  it("shows the first message, says why the creation failed, and tries again", async () => {
    const sessionKey = "agent:main:dashboard:background-start";
    const page = await openChatPage("/chat/main", {
      rows,
      handlers: { ...answers, "sessions.resolve": () => ({ ok: true, key: sessionKey }) },
    });
    const pending = {
      creation: { sessionKey, admitted: false },
      message: buildLocalUserMessage(
        { text: "Fix the automation timing", createdAt: Date.now() - 22_000 },
        "available",
      ),
      canDisplay: () => true,
    };
    const preview = page.context.chatSubmissions.beginBackgroundCreate(pending);
    page.route.open("/chat/main/dashboard:background-start");
    await page.settle();
    const element = page.page.querySelector(PENDING);
    await page.until(() =>
      expect(element?.querySelector(".chat-group.user")?.textContent).toContain(
        "Fix the automation timing",
      ),
    );
    const indicator = element?.querySelector(".chat-thread-inner .chat-working-indicator");
    expect(indicator?.textContent).toContain("Starting");
    expect(indicator?.textContent).toMatch(/2\ds/u);
    expect(element?.querySelector(".chat-pane__session-title")?.textContent?.trim()).toBe(
      "New session",
    );

    const retry = vi.fn();
    preview.update({ ...pending, failure: { error: "Gateway refused the session", retry } });
    await page.settle();
    expect(element?.textContent).toContain("Gateway refused the session");
    expect(element?.querySelector(".chat-group.user")?.textContent).toContain(
      "Fix the automation timing",
    );
    expect(button(page, "Try again")?.disabled).toBe(false);
    button(page, "Try again")?.click();
    expect(retry).toHaveBeenCalledOnce();
    preview.clear();
  });
});

describe("panes beside each other", { timeout: 30_000 }, () => {
  beforeEach(() => showWidth(1280));

  const split = (secondKey: string) =>
    patchSettings({
      chatSplitLayout: {
        activePaneId: "p1",
        columnWeights: [0.5, 0.5],
        columns: [
          { id: "c1", paneWeights: [1], panes: [{ id: "p1", sessionKey: SESSION_KEY }] },
          { id: "c2", paneWeights: [1], panes: [{ id: "p2", sessionKey: secondKey }] },
        ],
      },
    });

  it("shows two sessions, marks the active one and resizes them", async () => {
    split(other.key);
    const page = await openChatPage("/chat/main", { rows, handlers: answers });
    const cells = [...page.page.querySelectorAll(".chat-split-view__cell")];
    const texts = () =>
      cells.map((cell) => cell.querySelector(".chat-bubble .chat-text")?.textContent?.trim());
    await page.until(() =>
      expect(texts()).toEqual(["Transcript of Main", "Transcript of Research"]),
    );
    expect(cells.map((cell) => cell.getAttribute("aria-current"))).toEqual(["true", null]);
    const divider = page.page.querySelector("app-resizable-divider");
    expect(divider?.getAttribute("role")).toBe("separator");
    expect(divider?.getAttribute("aria-valuenow")).toBe("50");

    cells[1]?.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await page.settle();
    expect(cells.map((cell) => cell.getAttribute("aria-current"))).toEqual([null, "true"]);
    expect(loadSettings().chatSplitLayout?.activePaneId).toBe("p2");
  });

  it("shows only the active one in a narrow window", async () => {
    showWidth(1024);
    split(other.key);
    const page = await openChatPage("/chat/main", { rows, handlers: answers });
    await page.until(() => expect(page.texts()).toEqual(["Transcript of Main"]));
    const hidden = (selector: string) =>
      [...page.page.querySelectorAll(selector)].map((element) =>
        element.classList.contains(`${selector.slice(1)}--narrow-hidden`),
      );
    expect(hidden(".chat-split-view__column")).toEqual([false, true]);
    expect(page.panes().map((pane) => pane.hasAttribute("inert"))).toEqual([false, true]);
    expect(page.page.querySelector("app-resizable-divider")).toBeNull();
  });

  it("asks for a conversation where the saved session is not known, and can close it", async () => {
    split("global");
    const page = await openChatPage("/chat/main", { rows, handlers: answers });
    const unbound = page.page.querySelector<HTMLElement>('[data-unbound-pane-id="p2"]');
    expect(unbound?.getAttribute("role")).toBe("region");
    expect(unbound?.getAttribute("aria-label")).toBe("Choose a session");
    expect(page.panes()).toHaveLength(1);
    unbound?.querySelector("button")?.click();
    await page.settle();
    expect(page.page.querySelector("[data-unbound-pane-id]")).toBeNull();
    expect(page.panes()).toHaveLength(1);
  });
});

describe("an address without a session", { timeout: 30_000 }, () => {
  it("lets the reader choose between the sessions that it can mean", async () => {
    const candidates = ["12345678-0aaa", "12345678-0bbb"].map((start, index) => ({
      key: `agent:main:thread:${start}-4000-8000-00000000000${index}`,
      agentId: "main",
      displayName: `Release ${index}`,
    }));
    const page = await openChatPage("/chat/main/release-notes-of-this-year", {
      rows: [],
      handlers: { ...answers, "sessions.resolve": () => ({ ok: false, candidates }) },
    });
    const state = page.page.querySelector("app-chat-route-state");
    expect(state?.querySelector("h2")?.textContent).toBe("Choose a session");
    expect(state?.textContent).toContain(
      "More than one session matches release-notes-of-this-year.",
    );
    const links = [...(state?.querySelectorAll("a") ?? [])];
    expect(links.map((link) => link.textContent)).toEqual(["Release 0", "Release 1"]);
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/chat/main/release-123456780a",
      "/chat/main/release-123456780b",
    ]);
    expect(page.panes()).toEqual([]);
  });

  it("says that the session is not there, and leads to the main one", async () => {
    const page = await openChatPage("/chat/main/gone-12345678", {
      rows: [],
      handlers: { ...answers, "sessions.resolve": () => ({ ok: false }) },
    });
    const state = page.page.querySelector("app-chat-route-state");
    expect(state?.textContent).toContain("Session not found");
    expect(state?.querySelector('[role="status"]')).not.toBeNull();
    expect(button(page, "View sessions")).toBeDefined();
    expect(page.panes()).toEqual([]);
    button(page, "Go to main session")?.click();
    await page.settle();
    expect(page.route.navigate).toHaveBeenCalledOnce();
    expect(page.route.page.location().pathname).toBe("/chat/main");
    expect(page.page.querySelector("app-chat-route-state")).toBeNull();
    expect(page.panes()).toHaveLength(1);
  });
});
