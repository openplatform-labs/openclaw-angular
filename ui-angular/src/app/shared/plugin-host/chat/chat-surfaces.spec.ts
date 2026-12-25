import type {
  ControlUiAction,
  ControlUiReplacement,
  ControlUiSurface,
  ControlUiSurfaceProps,
  ControlUiViewContext,
} from "@openclaw-src/plugin-sdk/control-ui.ts";
import { createNestedToolActivity } from "@openclaw-src/sessions/nested-tool-activity.ts";
import { resetChatThreadState } from "@ui/pages/chat/chat-thread.ts";
import { resetThreadPresentation } from "@ui/pages/chat/components/chat-thread-interactions.ts";
import { createInertViewHost } from "@ui/plugins/control-ui-view.test-support.ts";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { saved } from "../../../pages/chat/live-events/testing/live-chat-fixture";
import { SESSION_KEY, sessionRow } from "../../../pages/chat/pane/testing/pane-core-fixture";
import { memoryStorage } from "../../../pages/chat/send-engine/testing/chat-send-host";
import { openChatPage } from "../../../pages/chat/testing/chat-page-fixture";

type AnyReplacement = {
  [S in ControlUiSurface]: ControlUiReplacement<S>;
}[ControlUiSurface];

const session = sessionRow({ status: "done", displayName: "Main" });
const now = Date.now();
const stored = (role: string, text: string, seq: number, extra = {}) => ({
  ...saved(role, text, seq),
  timestamp: now + seq,
  ...extra,
});
const QUESTION = stored("assistant", "Which audience?", 2, {
  openclawAsyncDelivery: {
    itemId: "audience",
    questions: [{ title: "Which audience?", options: ["Engineers", "Everyone"] }],
  },
});

beforeEach(() => {
  vi.stubGlobal("sessionStorage", memoryStorage());
  vi.stubGlobal("localStorage", memoryStorage());
  vi.stubGlobal("indexedDB", new IDBFactory());
  return () => {
    resetThreadPresentation();
    resetChatThreadState();
  };
});

/** The chat page with one plugin that brings these views and actions. */
async function openPluginChat(options: {
  replacements?: readonly AnyReplacement[];
  actions?: readonly ControlUiAction[];
  /** Its view for the block `review/connection` in a message. */
  inlineView?: ControlUiReplacement<"workspace">["mount"];
  messages?: readonly unknown[];
  selected?: boolean;
}) {
  const lifetime = new AbortController();
  onTestFinished(() => lifetime.abort());
  const host = createInertViewHost(lifetime.signal);
  const listeners = new Set<() => void>();
  const reportError = vi.fn();
  let selected = options.selected ?? true;
  const register = <T extends { id: string }>(value: T) => ({
    key: `fixture/${value.id}`,
    pluginId: "fixture",
    signal: lifetime.signal,
    host,
    value,
  });
  const replacements = (options.replacements ?? []).map(register);
  const actions = (options.actions ?? []).map(register);
  const inlineViews = options.inlineView
    ? [
        {
          ...register({ id: "connection", label: "Connection", mount: options.inlineView }),
          key: "review/connection@1",
          pluginId: "review",
        },
      ]
    : [];
  const messages = [...(options.messages ?? [stored("user", "Hello", 1)])];
  const page = await openChatPage("/chat/main", {
    rows: [session],
    agentModel: "openai/gpt-5",
    handlers: {
      "chat.history": () => ({
        messages: [...messages],
        sessionId: session.sessionId,
        sessionInfo: session,
      }),
    },
    context: {
      plugins: {
        registrations: (kind: string) =>
          kind === "actions" ? actions : kind === "inlineViews" ? inlineViews : [],
        inlineViewLabel: () => "Connection",
        errors: [],
        selectedReplacement: (surface: ControlUiSurface) =>
          selected ? replacements.find(({ value }) => value.surface === surface) : undefined,
        subscribe: (listener: () => void) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
        isLoading: () => false,
        reportError,
      },
    },
  });
  const pane = page.visiblePane();
  const all = (selector: string) => [...pane.querySelectorAll<HTMLElement>(selector)];
  return {
    page,
    pane,
    all,
    reportError,
    save: (...next: unknown[]) => messages.push(...next),
    count: (selector: string) => all(selector).length,
    get(selector: string): HTMLElement {
      const [found] = all(selector);
      if (!found) {
        throw new Error(`Nothing matches ${selector}.`);
      }
      return found;
    },
    select(next: boolean) {
      selected = next;
      listeners.forEach((listener) => listener());
    },
  };
}

const OWN_COMPOSER = ".agent-chat__composer-combobox textarea";

describe("the composer of a plugin", { timeout: 30_000 }, () => {
  it.each([
    { mode: "nondelegating", action: "advance" },
    { mode: "delegated", action: "skip" },
    { mode: "failing", action: "advance" },
  ] as const)("keeps one usable question ($mode)", async ({ mode, action }) => {
    const composer: ControlUiReplacement<"composer"> = {
      id: "custom-draft",
      label: "Custom draft",
      surface: "composer",
      mount(container, view) {
        if (mode === "failing") {
          throw new Error("Synthetic composer mount failure");
        }
        if (mode === "delegated") {
          return { dispose: view.mountDefault(container) };
        }
        const input = document.createElement("textarea");
        input.setAttribute("aria-label", "Custom draft");
        input.value = "Keep the plugin draft.";
        container.append(input);
        return undefined;
      },
    };
    const chat = await openPluginChat({
      replacements: [composer],
      selected: false,
      messages: [stored("user", "Hello", 1), QUESTION],
    });
    const { page, count, get, select, reportError } = chat;
    await page.until(() => expect(count("openclaw-chat-question-panel")).toBe(1));
    select(true);
    const own = mode === "nondelegating" ? 0 : 1;
    await page.until(() => {
      expect(count("openclaw-chat-question-panel")).toBe(1);
      expect(count('textarea[aria-label="Custom draft"]')).toBe(1 - own);
      expect(count(OWN_COMPOSER)).toBe(own);
    });
    expect(reportError).toHaveBeenCalledTimes(mode === "failing" ? 1 : 0);
    const answer = get(".chat-question-panel__other") as HTMLInputElement;
    answer.value = "New contributors";
    answer.dispatchEvent(new Event("input", { bubbles: true }));
    await page.settle();
    get(`.chat-question-panel__${action}`).click();
    await page.until(() => {
      expect(count("openclaw-chat-question-panel")).toBe(0);
      expect(get(".chat-question-summary").textContent).toContain(
        action === "advance" ? "New contributors" : "Dismissed",
      );
    });
    expect(page.calls("chat.send").map(({ params }) => params["message"])).toEqual(
      action === "advance" ? ["> Which audience?\n\nNew contributors"] : [],
    );
    expect(count(OWN_COMPOSER)).toBe(own);
    if (mode === "nondelegating") {
      expect(get('textarea[aria-label="Custom draft"]')).toHaveProperty(
        "value",
        "Keep the plugin draft.",
      );
    }
  });

  it("writes and sends the draft, and gets the focus of the pane", async () => {
    const seen: ControlUiViewContext<ControlUiSurfaceProps["composer"]>[] = [];
    const focus = vi.fn();
    const { page, get, count } = await openPluginChat({
      replacements: [
        {
          id: "bare",
          label: "Bare",
          surface: "composer",
          mount(container, view) {
            seen.push(view);
            container.innerHTML = `<textarea aria-label="Bare"></textarea>`;
            return { focus, update: (next) => void seen.push(next) };
          },
        },
      ],
    });
    await page.until(() => expect(seen.at(-1)?.props).toMatchObject({ canSend: true }));
    expect(seen.at(-1)?.props).toMatchObject({ sessionKey: SESSION_KEY, agentId: "main" });
    expect(get("[data-plugin-composer]").contains(get('textarea[aria-label="Bare"]'))).toBe(true);
    seen.at(-1)?.props.setDraft("From the plugin");
    await page.until(() => expect(seen.at(-1)?.props.draft).toBe("From the plugin"));
    await seen.at(-1)?.props.send();
    await page.settle();
    expect(page.calls("chat.send")[0]?.params).toMatchObject({ message: "From the plugin" });
    expect(count(OWN_COMPOSER)).toBe(0);
  });

  it("keeps one queued message that can be removed", async () => {
    const { page, count, get } = await openPluginChat({
      replacements: [
        {
          id: "custom-queue",
          label: "Custom queue",
          surface: "composer",
          mount: (container) => void (container.textContent = "Custom draft"),
        },
      ],
    });
    page.disconnect();
    await page.settle();
    page.pane().chatProps().onDraftChange("Keep this editable");
    void page.pane().chatProps().onSend();
    await page.until(() => expect(count(".chat-queue__item")).toBe(1));
    expect(get(".chat-queue__item").textContent).toContain("Keep this editable");
    get(".chat-queue__remove").click();
    await page.until(() => expect(count(".chat-queue__item")).toBe(0));
  });
});

describe("the transcript of a plugin", { timeout: 30_000 }, () => {
  it("gets the session of the pane, and leaves the error of the last run to us", async () => {
    const seen: ControlUiViewContext<ControlUiSurfaceProps["transcript"]>[] = [];
    const { page, get, count } = await openPluginChat({
      replacements: [
        {
          id: "plain",
          label: "Plain",
          surface: "transcript",
          mount(container, view) {
            seen.push(view);
            container.dataset["nativeOwner"] = "transcript";
            container.textContent = `${view.props.agentId}/${view.props.sessionKey}`;
            return { update: (next) => void seen.push(next) };
          },
        },
      ],
    });
    await page.until(() =>
      expect(get("[data-native-owner]").textContent).toBe(`main/${SESSION_KEY}`),
    );
    expect(seen.at(-1)?.props.messages).toHaveLength(1);
    expect(count(".chat-bubble")).toBe(0);
    page.pane().chatProps().onDraftChange("What now?");
    await page.settle();
    void page.pane().chatProps().onSend();
    await page.settle();
    const runId = String(page.calls("chat.send")[0]?.params["idempotencyKey"]);
    page.chat(runId, "error", { errorMessage: "The model is overloaded." });
    await page.until(() =>
      expect(get(".chat-conversation-notices").textContent).toContain("The model is overloaded."),
    );
    expect(count(".chat-conversation-notices")).toBe(1);
  });
});

describe("the actions of a plugin", { timeout: 30_000 }, () => {
  it("stand in the toolbar with an icon and above the composer without one", async () => {
    const run = vi.fn<ControlUiAction["run"]>();
    const action = (id: string, extra: Partial<ControlUiAction>): ControlUiAction => ({
      id,
      label: id,
      placement: "composer",
      run,
      ...extra,
    });
    const { page, get, all, pane } = await openPluginChat({
      actions: [
        action("Improve", { icon: "sparkles" }),
        action("Translate", {}),
        action("Review", { placement: "header" }),
      ],
    });
    const named = (name: string) =>
      all("button").filter(
        (button) => (button.getAttribute("aria-label") ?? button.textContent?.trim()) === name,
      );
    await page.until(() => expect(named("Improve")).toHaveLength(1));
    expect(named("Translate")).toHaveLength(1);
    expect(named("Review")).toHaveLength(1);
    const input = get(OWN_COMPOSER);
    const follows = (element: Element | undefined) =>
      Boolean(element && input.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect([follows(named("Improve")[0]), follows(named("Translate")[0])]).toEqual([true, false]);
    expect(pane.contains(named("Review")[0]!)).toBe(true);

    page.pane().chatProps().onDraftChange("Rough words");
    await page.settle();
    named("Improve")[0]?.click();
    await page.until(() => expect(run).toHaveBeenCalledOnce());
    expect(run.mock.calls[0]?.[0].composer?.draft).toBe("Rough words");
  });
});

describe("a view of a plugin in a message", { timeout: 30_000 }, () => {
  const block = (payload: object) => ({
    type: "plugin_view",
    pluginId: "review",
    viewId: "connection",
    version: 1,
    toolName: "show_connection",
    toolCallId: "call-0",
    summary: "Connection controls",
    payload,
  });
  const result = (payload: object) => ({
    content: [{ type: "text", text: "OK" }],
    details: { pluginView: block(payload) },
  });

  it("keeps its form and draft while the turn ends and its history arrives", async () => {
    const seen: unknown[] = [];
    const dispose = vi.fn();
    const mount = vi.fn<ControlUiReplacement<"workspace">["mount"]>((container, view) => {
      seen.push(view.props);
      const input = container.appendChild(document.createElement("input"));
      // The simulated layout measures nothing else.
      input.dataset["height"] = "80";
      return { dispose, update: (next) => void seen.push(next.props) };
    });
    const { page, get, count, save } = await openPluginChat({ inlineView: mount });
    page.pane().chatProps().onDraftChange("Connect the app");
    await page.settle();
    void page.pane().chatProps().onSend();
    await page.settle();
    const runId = String(page.calls("chat.send")[0]?.params["idempotencyKey"]);
    const tool = (seq: number, phase: string, more: object) =>
      page.emit("agent", {
        sessionKey: SESSION_KEY,
        runId,
        seq,
        ts: now + 10,
        stream: "tool",
        data: { phase, name: "show_connection", toolCallId: "call-0", ...more },
      });
    tool(1, "start", { args: {} });
    tool(2, "result", { result: result({ source: "live" }) });
    const form = "[data-plugin-inline-view] input";
    await page.until(() => expect(count(form)).toBe(1));
    const input = get(form) as HTMLInputElement;
    input.value = "Unsaved draft";

    page.chat(runId, "delta", { message: { role: "assistant", content: "Here are" } });
    await page.settle();
    expect(input.isConnected).toBe(true);

    const own = (id: string, seq: number) => ({ __openclaw: { id, seq, runId } });
    const reply = {
      role: "assistant",
      content: "Here are your controls.",
      timestamp: now + 12,
      stopReason: "stop",
      ...own("reply", 4),
    };
    save(
      { ...stored("user", "Connect the app", 2), ...own("ask", 2) },
      {
        role: "toolResult",
        toolCallId: "call-0",
        toolName: "show_connection",
        timestamp: now + 11,
        isError: false,
        ...result({ source: "saved" }),
        ...own("saved-0", 3),
      },
      reply,
    );
    page.emit("session.message", {
      sessionKey: SESSION_KEY,
      runId,
      hasActiveRun: false,
      message: reply,
    });
    await page.settle();
    expect(input.isConnected).toBe(true);
    page.chat(runId, "final", { message: reply });
    await page.until(() => expect(seen.at(-1)).toMatchObject({ payload: { source: "saved" } }));
    expect(page.texts().at(-1)).toBe("Here are your controls.");
    expect(count("[data-plugin-inline-view]")).toBe(1);
    expect(get(form)).toBe(input);
    expect(input.value).toBe("Unsaved draft");
    expect(mount).toHaveBeenCalledOnce();
    expect(dispose).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    "stands below the tool that brought it, live and from history (nested=%s)",
    async (nested) => {
      const dispose = vi.fn();
      const mount = vi.fn<ControlUiReplacement<"workspace">["mount"]>((container) => {
        container.appendChild(document.createElement("input")).dataset["height"] = "80";
        return { dispose };
      });
      const { page, all, count, save } = await openPluginChat({ inlineView: mount });
      page.pane().chatProps().onDraftChange("Connect the app");
      await page.settle();
      void page.pane().chatProps().onSend();
      await page.settle();
      const runId = String(page.calls("chat.send")[0]?.params["idempotencyKey"]);
      const own = (id: string, seq: number) => ({ __openclaw: { id, seq, runId } });
      const views = ["show_connection", "show_details"];
      const rows = ["read", "read", ...views].map((name, index) => {
        const toolCallId = `call-${index}`;
        const isView = name !== "read";
        const args = isView ? {} : { path: `note-${index}.md` };
        const answer = {
          content: [{ type: "text", text: "OK" }],
          details: isView ? { pluginView: { ...block({}), toolName: name, toolCallId } } : {},
        };
        const timestamp = now + 10 + index;
        for (const [step, data] of [
          { phase: "start", args },
          { phase: "result", result: answer },
        ].entries()) {
          page.emit("agent", {
            sessionKey: SESSION_KEY,
            runId,
            seq: index * 2 + step + 1,
            ts: timestamp,
            stream: "tool",
            data: { name, toolCallId, ...data },
          });
        }
        const row =
          nested && isView
            ? createNestedToolActivity({
                runId,
                scopeId: "scope",
                afterEntryId: null,
                startOrder: index,
                toolCallId,
                toolName: name,
                input: args,
                result: answer,
                isError: false,
                startedAt: timestamp,
                timestamp,
              })
            : {
                role: "toolResult",
                toolCallId,
                toolName: name,
                timestamp,
                isError: false,
                ...answer,
              };
        return { ...row, ...own(`saved-${index}`, index + 4) };
      });
      const order = () =>
        all(
          '.chat-activity-group__summary[aria-expanded="false"], .chat-tool-row__title, [data-plugin-inline-view], .chat-group.assistant .chat-group-footer__meta',
        ).map(
          (node) =>
            node.dataset["pluginInlineView"] ??
            (node.matches(".chat-group-footer__meta") ? "footer" : node.textContent?.trim()),
        );
      const expected = ["Read files", "Show Connection", "call-2", "Show Details", "call-3"];
      await page.until(() => expect(order()).toEqual(expected));

      const calls = {
        role: "assistant",
        timestamp: now + 11,
        content: views.map((name, index) => ({
          type: "toolCall",
          id: `call-${index + 2}`,
          name,
          arguments: {},
        })),
        ...own("calls", 6),
      };
      save(
        { ...stored("user", "Connect the app", 2), ...own("ask", 2) },
        ...rows.slice(0, 2),
        ...(nested ? [] : [calls]),
        ...rows.slice(2),
      );
      page.chat(runId, "final", {});
      await page.until(() => expect(order()).toEqual([...expected, "footer"]));
      expect(count("[data-plugin-inline-view]")).toBe(2);
      expect(mount).toHaveBeenCalledTimes(2);
      expect(dispose).not.toHaveBeenCalled();
    },
  );
});
