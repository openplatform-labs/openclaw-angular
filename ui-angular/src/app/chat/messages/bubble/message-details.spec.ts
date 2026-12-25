import { EnvironmentInjector } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { formatChatWorkContext } from "@openclaw-src/chat/work-context.js";
import { i18n } from "@ui/i18n/index.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { buildLocalUserMessage } from "@ui/pages/chat/user-message-content.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flush, settle } from "../../tools/cards/testing/settle";
import { mountView } from "../../tools/rich-cards/testing/mount-view";
import { dismissConfirmedActionPopovers } from "../../transcript/view/rewind-confirmation";
import { MessageMeta } from "./chat-timestamp";
import { MessageWorkContext } from "./message-work-context";
import { RewindButton } from "./rewind-button";
import { provideRewindConfirmationView } from "./rewind-confirmation-view";
import { SubmittedAppContext } from "./submitted-app-context";
import { createAssistantMessage, createMessageGroup } from "./testing/message-fixtures";
import { groupRow, mountMessages, openMeta, stubClipboard } from "./testing/mount-messages";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// Port of chat-message-confirmation.test.ts. Its owner is tested in chat/transcript/view.
describe("the question before a rewind", () => {
  let stop: () => void;
  beforeEach(() => {
    localStorage.removeItem("openclaw:skip-rewind-confirm");
    stop = provideRewindConfirmationView(TestBed.inject(EnvironmentInjector));
  });
  afterEach(() => {
    dismissConfirmedActionPopovers(document.body);
    stop();
  });

  function open() {
    const rewind = vi.fn();
    const { host } = mountView(RewindButton, {}, { outputs: { rewind } });
    const trigger = host.querySelector<HTMLButtonElement>("button.chat-group-rewind")!;
    trigger.click();
    flush();
    const popover = document.querySelector<HTMLElement>(".chat-confirm-popover")!;
    const button = (name: string) =>
      popover.querySelector<HTMLButtonElement>(`.chat-confirm-popover__${name}`)!;
    return { rewind, trigger, popover, cancel: button("cancel"), confirm: button("yes") };
  }

  it("is a dialog that starts at Cancel and keeps the focus", async () => {
    const { popover, cancel, confirm } = open();
    expect(popover.parentElement).toBe(document.body);
    expect(popover.getAttribute("role")).toBe("dialog");
    expect(popover.getAttribute("aria-modal")).toBe("true");
    expect(popover.getAttribute("aria-label")).toBe(
      popover.querySelector(".chat-confirm-popover__text")!.textContent,
    );
    expect(cancel.textContent?.trim()).toBe("Cancel");
    expect(document.activeElement).toBe(cancel);
    await settle();
    const remember = popover.querySelector<HTMLElement>(".chat-confirm-popover__remember")!;
    expect(remember.querySelector("cds-checkbox")).toHaveProperty("labelText", "Don't ask again");
    const tab = (from: HTMLElement, shiftKey: boolean) => {
      from.focus();
      const event = new KeyboardEvent("keydown", {
        key: "Tab",
        bubbles: true,
        cancelable: true,
        shiftKey,
      });
      from.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(tab(confirm, false)).toBe(true);
    expect(remember.contains(document.activeElement)).toBe(true);
    expect(tab(document.activeElement as HTMLElement, true)).toBe(true);
    expect(document.activeElement).toBe(confirm);
    expect(tab(cancel, false)).toBe(false);
  });

  it.each(["cancel", "confirm"] as const)("closes and answers with %s", (name) => {
    const current = open();
    current[name].click();
    expect(current.popover.isConnected).toBe(false);
    expect(current.rewind).toHaveBeenCalledTimes(name === "confirm" ? 1 : 0);
    expect(document.activeElement === current.trigger).toBe(name === "cancel");
  });
});

// Port of chat-message-copy.test.ts.
it.each(["user", "assistant"])("copies the whole markdown of each %s message", async (role) => {
  const writeText = stubClipboard();
  const texts = ["First **message**.", `${"Long prompt 😀\n".repeat(100)}Final line.`];
  const messages = texts.map((content, index) => ({
    key: `copy-message-${index}`,
    message: { role, content, timestamp: index + 1 },
  }));
  const mounted = mountMessages([
    groupRow(createMessageGroup(messages[0]!.message, role, { messages })),
  ]);
  await settle();
  const buttons = mounted.all<HTMLButtonElement>('button[aria-label="Copy as markdown"]');
  expect(buttons).toHaveLength(texts.length);
  buttons.forEach((button) => button.click());
  await settle();
  expect(writeText.mock.calls.map(([text]) => text)).toEqual(texts);
});

// Port of chat-message-context.test.tsx.
describe("context that was sent with a message", () => {
  const snapshot = {
    page: "review:board",
    detail: { filter: "stuck" },
    title: "Parser work",
    file: "src/parser.ts",
    selection: "<img src=x onerror=alert(1)>",
  };
  const text = "Please explain this";
  const written = `${text}\n\n${formatChatWorkContext(snapshot)}`;

  it.each([
    [
      "just sent",
      true,
      buildLocalUserMessage({ text, workContext: snapshot, createdAt: 123 }) as unknown,
    ],
    [
      "from the history",
      true,
      { role: "user", content: written, __openclaw: { workContext: { snapshot, text } } },
    ],
    ["only pasted", false, { role: "user", content: written }],
  ])("is shown apart when it was %s: %s", (_, shown, message) => {
    const { host } = mountView(MessageWorkContext, { message });
    const details = host.querySelector("details");
    expect(details !== null).toBe(shown);
    if (details) {
      expect(details.open).toBe(false);
      expect(details.querySelector("summary")?.textContent).toContain("Parser work");
      expect(details.querySelector("dl")?.textContent).toContain(snapshot.title);
      expect(details.querySelector("pre")?.textContent).toBe(JSON.stringify(snapshot, null, 2));
      expect(host.querySelector("img")).toBeNull();
    }
  });

  it("has a name without a title", () => {
    const message = buildLocalUserMessage({
      text,
      workContext: { page: "review:board" },
      createdAt: 123,
    });
    const { host } = mountView(MessageWorkContext, { message });
    expect(host.querySelector("summary")?.textContent).toContain("Context attached");
    expect(host.querySelector("dd")?.textContent?.trim()).toBe("review:board");
  });

  // Port of submitted-app-context.test.tsx.
  it("names the apps, which can no longer be removed", () => {
    const { host } = mountView(SubmittedAppContext, {
      message: {
        role: "user",
        content: "Describe this shell.",
        __openclaw: {
          appContext: [
            {
              title: "Helmet shell",
              icon: "https://example.test/shell.png",
              description: "Shared specimen facts",
            },
          ],
        },
      },
    });
    expect(host.textContent).toContain("Helmet shell");
    expect(host.querySelector("img")?.getAttribute("src")).toBe("https://example.test/shell.png");
    expect(host.querySelector("button")).toBeNull();
    expect(host.querySelector(".mcp-app-context__item")?.getAttribute("title")).toBe(
      "Shared specimen facts",
    );
  });
});

// Port of chat-timestamp-locale.test.tsx.
it("writes times in the language of the interface", () => {
  vi.spyOn(i18n, "getLocale").mockReturnValue("de");
  const timestamp = Date.UTC(2020, 2, 4, 12, 34, 56);
  const date = new Date(timestamp);
  const day: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" };
  const minute: Intl.DateTimeFormatOptions = {
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  };
  const { host } = mountView(MessageMeta, { timestamp, durationMs: 13_000 });
  expect(host.querySelector(".chat-group-timestamp")?.textContent?.trim()).toBe(
    date.toLocaleDateString("de", day),
  );
  expect(host.querySelector(".msg-meta__summary")?.getAttribute("aria-label")).toBe(
    t("chat.messages.contextFor", {
      timestamp: date.toLocaleString("de", {
        ...day,
        ...minute,
        weekday: "long",
        month: "long",
        second: "2-digit",
      }),
    }),
  );
  expect(openMeta(host)?.querySelector(".msg-meta__time")?.textContent?.trim()).toBe(
    date.toLocaleString("de", { ...day, ...minute }),
  );
});

// Port of the component part of chat-message-interruption.test.ts.
it.each([
  [
    "reloaded after a stop",
    {
      openclawAbort: { aborted: true, origin: "rpc", runId: "stopped-run" },
      stopReason: "stop",
    },
    true,
  ],
  ["timed out", { stopReason: "timeout" }, true],
  ["complete", { stopReason: "stop" }, false],
])("marks an answer that was cut off (%s)", async (_, recorded, interrupted) => {
  const mounted = mountMessages();
  mounted.message(createAssistantMessage("From the earliest river", recorded));
  await settle();
  expect(mounted.text(".chat-bubble")).toContain("From the earliest river");
  expect(mounted.text(".chat-bubble [role=status]")).toBe(interrupted ? "Interrupted" : undefined);
  const recap = mounted.one<HTMLElement>(".chat-turn-recap");
  // Its look came with the working indicator, which an old answer does not have.
  expect(recap && getComputedStyle(recap).display).toBe(interrupted ? "inline-flex" : null);
});

// Port of the component part of chat-message-context.node.test.tsx.
describe("what an answer used", () => {
  const used = (usage: Record<string, unknown>) => {
    const mounted = mountMessages([
      groupRow(
        createMessageGroup(createAssistantMessage("The report is ready.", { usage }), "assistant"),
        { contextWindow: 200_000 },
      ),
    ]);
    return openMeta(mounted.view)!;
  };
  const text = (root: ParentNode, name: string) =>
    [...root.querySelectorAll(`.msg-meta__${name}`)].map((item) => item.textContent?.trim());

  it.each([
    ["nothing", { state: "unavailable" }, []],
    ["a tenth", { state: "available", promptTokens: 20_000, totalTokens: 20_010 }, ["10% ctx"]],
    ["zero", { state: "available", promptTokens: 0, totalTokens: 0 }, []],
    ["no snapshot", undefined, []],
  ])("shows %s of the context apart from what was billed", (_, contextUsage, expected) => {
    const details = used({
      input: 75_000,
      output: 100,
      cacheRead: 75_000,
      cacheWrite: 25_000,
      cost: { total: 0.25 },
      contextUsage,
    });
    expect(text(details, "ctx")).toEqual(expected);
    expect(text(details, "cost")).toEqual(["$0.250"]);
    expect(text(details, "tokens")).toEqual(["↑75k", "↓100"]);
    expect(text(details, "cache")[0]).toBe("R75k");
  });

  it.each([
    [{ total: 0.00499432, status: "partial" }, "≥ $0.0049"],
    [{ total: 0.25, status: "partial" }, "≥ $0.250"],
    [{ total: 0.25, status: "complete" }, "$0.250"],
    [{ total: 0.25, totalOrigin: "provider-billed" }, "$0.250"],
  ])("shows a cost of %j as %s", (cost, expected) => {
    expect(text(used({ input: 10, output: 1, cost }), "cost")).toEqual([expected]);
  });
});
