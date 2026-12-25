import type { MessageReactionSummary } from "@openclaw/gateway-protocol";
import { describe, expect, it, vi } from "vitest";
import { flush, waitFor } from "../../tools/cards/testing/settle";
import { createMessageGroup, type TestMessage } from "./testing/message-fixtures";
import { groupRow, type MountedMessages, mountMessages } from "./testing/mount-messages";

// Port of ui/src/pages/chat/components/chat-message-reactions.test.ts.

const reactions: MessageReactionSummary[] = [
  {
    emoji: "👍",
    count: 2,
    identities: [
      { id: "peer", label: "Riley" },
      { id: "self", label: "Alex" },
    ],
  },
  {
    emoji: "🎉",
    count: 5,
    identities: ["Ana", "Ben", "Cy", "Dee", "Eli"].map((label) => ({ id: label, label })),
  },
];
type Reactions = Map<string, MessageReactionSummary[]>;
type Access = {
  role?: string;
  persisted?: boolean;
  streaming?: boolean;
  writable?: boolean;
};

const PICKER = "openclaw-message-reaction-picker";

function show(access: Access = {}, first: Reactions = new Map([["message-1", reactions]])) {
  const role = access.role ?? "user";
  const onReact = vi.fn();
  const message = {
    role,
    content: [{ type: "text", text: "A shared prompt" }],
    timestamp: 1,
    ...(access.persisted === false ? {} : { __openclaw: { id: "message-1" } }),
  };
  const group = createMessageGroup(message, role, { isStreaming: access.streaming ?? false });
  const mounted = mountMessages();
  const render = (messageReactions: Reactions) => {
    mounted.show(
      groupRow(group, {
        showReasoning: false,
        userId: "self",
        messageReactions,
        onReact: access.writable === false ? undefined : onReact,
      }),
    );
    return mounted.all(PICKER);
  };
  return { mounted, onReact, pickers: render(first), render, role };
}

const labelled = (root: ParentNode, label: string) =>
  [...root.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => button.getAttribute("aria-label") === label,
  );
const tabOf = ({ view }: MountedMessages, id = "message-1") =>
  view.querySelector<HTMLButtonElement>(
    `.chat-message-reactions[data-message-id="${id}"] .chat-reaction-tab`,
  )!;

async function openTab(mounted: MountedMessages, id?: string): Promise<HTMLElement> {
  const tab = tabOf(mounted, id);
  const picker = tab.closest<HTMLElement>(PICKER)!;
  tab.click();
  await waitFor(() => expect(picker.querySelector(".palette")).not.toBeNull());
  return picker;
}

const hidden = (picker: Element) =>
  new Promise<void>((resolve) => {
    picker
      .querySelector(".chat-reaction-picker")!
      .addEventListener("overlay-after-hide", () => resolve(), { once: true });
  });

async function openSearch() {
  const { mounted, pickers, onReact } = show();
  const root = pickers[0]!;
  root.querySelector<HTMLButtonElement>(".trigger")!.click();
  await waitFor(() => expect(root.querySelector(".palette")).not.toBeNull());
  root.querySelector<HTMLButtonElement>(".more")!.click();
  await waitFor(() => expect(root.querySelector("app-emoji-search-panel input")).not.toBeNull());
  return {
    mounted,
    root,
    onReact,
    input: root.querySelector<HTMLInputElement>("app-emoji-search-panel input")!,
  };
}

function enter(input: HTMLInputElement, value: string, isComposing = false) {
  input.value = value;
  input.dispatchEvent(new InputEvent("input", { bubbles: true, isComposing }));
  flush();
}
const press = (input: HTMLElement, key: string) => {
  input.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  flush();
};

it.each([
  [{ role: "user" }, "writable"],
  [{ role: "assistant" }, "writable"],
  [{ writable: false }, "readonly"],
  [{ persisted: false }, "ineligible"],
  [{ streaming: true }, "ineligible"],
  [{ role: "system" }, "ineligible"],
] as const)("shows %j reactions as %s", async (access, expected) => {
  const { mounted, onReact, pickers, render, role } = show(access);
  if (expected === "ineligible") {
    expect(pickers).toHaveLength(0);
    expect(mounted.one(".chat-message-reactions")).toBeNull();
    return;
  }
  expect(pickers).toHaveLength(expected === "writable" ? 2 : 1);
  const summary = mounted.one(".chat-message-reactions")!;
  expect(
    summary.closest(role === "assistant" ? ".chat-group-footer" : ".chat-bubble"),
  ).not.toBeNull();
  expect(summary.classList).toContain("chat-message-reactions--own");
  const tab = tabOf(mounted);
  expect(tab.textContent?.replace(/\s/gu, "")).toBe("🎉👍7");
  expect(tab.getAttribute("aria-label")).toBe("🎉 Ana, Ben, Cy and 2 others; 👍 You, Riley");

  if (expected === "readonly") {
    const all = [
      ...reactions,
      ...["👀", "🚀", "😂", "🙏", "🔥", "✅", "🦞"].map((emoji, index) => ({
        emoji,
        count: index + 1,
        identities: [{ id: "peer" }],
      })),
    ];
    render(new Map([["message-1", all]]));
    expect(tabOf(mounted).disabled).toBe(false);
    tabOf(mounted).click();
    await waitFor(() => expect(summary.querySelectorAll(".chat-reaction-chip")).toHaveLength(9));
    for (const reaction of all) {
      const chip = labelled(pickers[0]!, `${reaction.emoji} ${reaction.count}`)!;
      expect(chip.disabled).toBe(true);
      chip.click();
    }
    expect(summary.querySelector(".palette")).toBeNull();
    expect(onReact).not.toHaveBeenCalled();
    return;
  }
  const picker = await openTab(mounted);
  const chips = [...picker.querySelectorAll<HTMLButtonElement>(".chat-reaction-chip")];
  expect(chips.map((chip) => [chip.getAttribute("aria-label"), chip.ariaPressed])).toEqual([
    ["🎉 5", "false"],
    ["👍 2", "true"],
  ]);
  const didHide = hidden(picker);
  chips[1]!.click();
  expect(onReact).toHaveBeenLastCalledWith("message-1", "👍", true);
  await didHide;
  flush();
  expect(picker.querySelector(".palette")).toBeNull();
  (await openTab(mounted)).querySelector<HTMLButtonElement>(".chat-reaction-chip")!.click();
  expect(onReact).toHaveBeenLastCalledWith("message-1", "🎉", false);
  await waitFor(() => expect(picker.querySelector(".palette")).toBeNull());
  expect(labelled(await openTab(mounted), "👍")!.getAttribute("aria-pressed")).toBe("true");
  labelled(picker, "🚀")!.click();
  expect(onReact).toHaveBeenLastCalledWith("message-1", "🚀", false);
});

it("names everybody who reacted in the tooltip", async () => {
  const { mounted } = show();
  tabOf(mounted).dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  await waitFor(() =>
    expect(document.querySelector(".chat-reaction-who")?.textContent?.trim()).toBe(
      "🎉Ana, Ben, Cy and 2 others👍You, Riley",
    ),
  );
});

it.each([
  [2, "👀 peer and 1 other", [{ id: "peer" }]],
  [1, "👀 Riley", [{ id: "peer", label: "Riley" }]],
])("shows a lone reaction without a number (%i)", (count, label, identities) => {
  const { mounted } = show({}, new Map([["message-1", [{ emoji: "👀", count, identities }]]]));
  expect(tabOf(mounted).textContent?.trim()).toBe("👀");
  expect(tabOf(mounted).getAttribute("aria-label")).toBe(label);
  expect(mounted.one(".chat-message-reactions--own")).toBeNull();
});

it("keeps its button, and only shows reactions when the reader may no longer react", async () => {
  const access: Access = { role: "assistant", writable: true };
  const { mounted, render, onReact } = show(access, new Map());
  const places = (shown: Reactions) =>
    render(shown).map((picker) => (picker.closest(".chat-message-reactions") ? "tab" : "actions"));
  expect(places(new Map())).toEqual(["actions"]);
  const toolbar = mounted.one(".chat-reaction-action");
  expect(places(new Map([["message-1", reactions]]))).toEqual(["tab", "actions"]);
  expect(mounted.one(".chat-reaction-action")).toBe(toolbar);
  const picker = await openTab(mounted);
  const chip = picker.querySelector<HTMLButtonElement>(".chat-reaction-chip")!;
  access.writable = false;
  render(new Map([["message-1", reactions]]));
  expect(chip.disabled).toBe(true);
  expect(picker.querySelector(".palette")).toBeNull();
  chip.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  expect(onReact).not.toHaveBeenCalled();
  expect(places(new Map([["message-1", []]]))).toEqual([]);
});

it("keeps the reactions of an answer in its footer while the run goes on", async () => {
  const group = createMessageGroup(
    {
      role: "assistant",
      content: [{ type: "text", text: "A saved reply" }],
      timestamp: 1,
      __openclaw: { id: "message-1" },
    },
    "assistant",
  );
  const onReact = vi.fn();
  const mounted = mountMessages();
  for (const active of [false, true, false]) {
    mounted.show(
      groupRow(group, {
        showReasoning: false,
        userId: "self",
        messageReactions: new Map([["message-1", reactions]]),
        onReact,
        activeContinuation: active ? { parts: [], options: {} } : undefined,
      }),
    );
    const footer = mounted.one(".chat-group-footer")!;
    expect(footer.querySelector(".chat-message-reactions")).not.toBeNull();
    expect(mounted.all(".chat-message-reactions")).toHaveLength(1);
    expect(footer.querySelector(".chat-group-footer__meta") !== null).toBe(!active);
    const picker = await openTab(mounted);
    const didHide = hidden(picker);
    labelled(picker, "🚀")!.click();
    expect(onReact).toHaveBeenLastCalledWith("message-1", "🚀", false);
    await didHide;
    flush();
  }
});

it.each(["user", "assistant"])("keeps the reactions of each %s message with it", async (role) => {
  const message = (id: string): TestMessage => ({
    role,
    content: [{ type: "text", text: `Shared message ${id}` }],
    timestamp: 1,
    __openclaw: { id },
  });
  const group = createMessageGroup(message("first"), role, {
    messages: ["first", "last"].map((key) => ({ key, message: message(key) })),
  });
  const onReact = vi.fn();
  const mounted = mountMessages();
  const render = (messageReactions: Reactions) =>
    mounted.show(
      groupRow(group, { showReasoning: false, userId: "self", messageReactions, onReact }),
    );
  render(new Map());
  const copy = mounted.one(".chat-message-actions-row app-copy-button button")!;
  copy.focus();
  render(
    new Map([
      ["first", reactions],
      ["last", reactions],
    ]),
  );
  expect(document.activeElement).toBe(copy);
  for (const id of ["first", "last"]) {
    const tab = tabOf(mounted, id);
    if (role === "user") {
      expect(tab.closest(".chat-bubble")?.getAttribute("data-message-id")).toBe(id);
    } else if (id === "first") {
      expect(
        tab.closest(".chat-message-actions-row")?.getAttribute("data-message-actions-for"),
      ).toBe(id);
    } else {
      expect(tab.closest(".chat-group-footer")).not.toBeNull();
    }
    const picker = await openTab(mounted, id);
    const didHide = hidden(picker);
    picker.querySelector<HTMLButtonElement>(".chat-reaction-chip")!.click();
    await didHide;
    flush();
  }
  expect(onReact.mock.calls.map(([id]) => id)).toEqual(["first", "last"]);
});

describe("all emoji", () => {
  it("finds one by its name and takes the first with Enter", async () => {
    const { root, onReact, input } = await openSearch();
    enter(input, ":banana");
    expect(onReact).not.toHaveBeenCalled();
    expect(labelled(root, "banana")?.textContent?.trim()).toBe("🍌");
    press(input, "Enter");
    expect(onReact).toHaveBeenLastCalledWith("message-1", "🍌", false);
  });

  it("says when nothing was found, and takes a pasted emoji", async () => {
    const { root, onReact, input } = await openSearch();
    for (const value of ["zzqx", "👍👀"]) {
      enter(input, value);
      press(input, "Enter");
      expect(onReact).not.toHaveBeenCalled();
      expect(root.querySelector("app-emoji-search-panel .empty")?.textContent?.trim()).toBe(
        "No emoji match your search.",
      );
    }
    enter(input, " 🦞 ");
    expect(onReact).toHaveBeenLastCalledWith("message-1", "🦞", false);
  });

  it("waits until an input method is done", async () => {
    const { onReact, input } = await openSearch();
    enter(input, "👍", true);
    expect(onReact).not.toHaveBeenCalled();
    input.value = "👀";
    input.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "👀" }));
    expect(onReact).toHaveBeenLastCalledWith("message-1", "👀", false);
  });

  it("goes back to the quick ones with Backspace", async () => {
    const { root, input } = await openSearch();
    await waitFor(() => expect(document.activeElement).toBe(input));
    press(input, "Backspace");
    expect(root.querySelector("input")).toBeNull();
    expect(root.querySelector(".palette")).not.toBeNull();
    expect(document.activeElement).toBe(labelled(root, "👍"));
  });

  it("starts again at the quick ones after it closed, without taking the focus", async () => {
    const { mounted, root } = await openSearch();
    const next = mounted.view.appendChild(document.createElement("button"));
    const didHide = hidden(root);
    next.focus();
    await didHide;
    flush();
    expect(root.querySelector("input")).toBeNull();
    expect(document.activeElement).toBe(next);
  });
});

it("moves through the quick reactions with the arrow keys", async () => {
  const { mounted } = show();
  const picker = await openTab(mounted);
  const buttons = [...picker.querySelectorAll<HTMLButtonElement>(".palette button")];
  buttons[0]!.focus();
  press(buttons[0]!, "ArrowLeft");
  expect(document.activeElement).toBe(buttons.at(-1));
  press(buttons.at(-1)!, "Home");
  expect(document.activeElement).toBe(buttons[0]);
  press(buttons[0]!, "ArrowRight");
  expect(document.activeElement).toBe(buttons[1]);
});
