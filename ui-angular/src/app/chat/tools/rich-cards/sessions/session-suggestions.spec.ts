import type { SessionSuggestion } from "@openclaw/gateway-protocol";
import { describe, expect, it, vi } from "vitest";
import { flush } from "../../cards/testing/settle";
import { mountView } from "../testing/mount-view";
import { byRole } from "../testing/roles";
import { ChatSessionSuggestions } from "./session-suggestions";

const suggestion: SessionSuggestion = {
  id: "suggestion-1",
  sessionKey: "agent:main:main",
  agentId: "main",
  author: { type: "human", id: "alice", label: "Alice" },
  text: "Try the focused change",
  createdAt: 1,
  state: "pending",
};

function mount(overrides: Record<string, unknown>, close = vi.fn()) {
  const onResolve = vi.fn();
  const view = mountView(
    ChatSessionSuggestions,
    {
      suggestions: [suggestion],
      role: "owner",
      busyIds: new Set(),
      archived: false,
      canResolve: true,
      onResolve,
      ...overrides,
    },
    { outputs: { close } },
  );
  return { ...view, onResolve };
}
const rows = (host: HTMLElement) => [...host.querySelectorAll<HTMLElement>(".session-suggestion")];

describe("chat session suggestions", () => {
  it("does not expose resolution actions to members", () => {
    const { host } = mount({ role: "member" });
    expect(host.querySelector("button")).toBeNull();
    expect(host.textContent).toContain("Awaiting approval");
    expect(host.querySelector(".session-suggestion__author")?.textContent).toBe("Alice");
  });

  it("hides owner actions when the resolve method is unavailable", () => {
    const { host } = mount({ canResolve: false });
    expect(host.querySelector("button")).toBeNull();
    expect(host.textContent).toContain("Pending");
  });

  it("keeps only dismiss available for an archived session", () => {
    const { host, onResolve } = mount({ archived: true });
    const buttons = [...host.querySelectorAll("button")];
    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
      "Dismiss Alice's suggestion",
    ]);
    buttons[0]?.click();
    expect(onResolve).toHaveBeenCalledWith(suggestion, "dismiss");
  });

  it("sends, queues and edits a suggestion", () => {
    const { host, onResolve } = mount({});
    const buttons = [...host.querySelectorAll("button")];
    expect(buttons).toHaveLength(4);
    buttons.slice(0, 3).forEach((button) => button.click());
    expect(onResolve.mock.calls.map(([, resolution]) => resolution)).toEqual([
      "send",
      "queue",
      "edit",
    ]);
  });

  it("draws nothing without a suggestion that this person may see", () => {
    const { host, set } = mount({
      role: "viewer",
      suggestions: [{ ...suggestion, state: "accepted" }],
    });
    expect(host.querySelector(".session-suggestions")).toBeNull();
    set({ suggestions: [] });
    expect(host.querySelector(".session-suggestions")).toBeNull();
  });
});

it("lets the author close a dismissed outcome without a resolution request", () => {
  const closed = vi.fn();
  const { host, onResolve } = mount(
    {
      suggestions: [{ ...suggestion, state: "dismissed" }],
      role: "viewer",
      canResolve: false,
      liveResolutions: new Map([[suggestion.id, true]]),
    },
    closed,
  );
  byRole(host, "button", "Close").click();
  expect(closed).toHaveBeenCalledWith(suggestion.id);
  expect(onResolve).not.toHaveBeenCalled();
});

it("moves the focus to a neighbour, or to the message field, when a focused row is dismissed", () => {
  const second = { ...suggestion, id: "suggestion-2", text: "Another idea" };
  const { host, onResolve, set } = mount({ suggestions: [suggestion, second] });
  const dismiss = (row: HTMLElement) => {
    const button = byRole(row, "button", /^Dismiss/);
    button.focus();
    button.click();
    return onResolve.mock.lastCall![2] as (composer: HTMLTextAreaElement | null) => void;
  };
  const composer = document.createElement("textarea");
  host.append(composer);

  dismiss(rows(host)[0]!)(composer);
  expect(document.activeElement).toBe(rows(host)[1]!.querySelector("summary"));

  set({ suggestions: [second] });
  dismiss(rows(host)[0]!)(composer);
  expect(document.activeElement).toBe(composer);
});

it("bounds the tray, retains keyed disclosures on refresh, and keeps busy resolutions disabled", () => {
  const suggestions = Array.from({ length: 5 }, (_, index) => ({
    ...suggestion,
    id: `suggestion-${index}`,
  }));
  const { host, set } = mount({ suggestions, busyIds: new Set(["suggestion-0"]) });
  expect(rows(host)).toHaveLength(3);
  const first = rows(host)[0]!;
  const disclosure = first.querySelector("details")!;
  disclosure.open = true;
  expect([...first.querySelectorAll("button")].every((button) => button.disabled)).toBe(true);
  expect([...rows(host)[1]!.querySelectorAll("button")].some((button) => button.disabled)).toBe(
    false,
  );
  byRole(host, "button", "+2 more").click();
  flush();
  expect(rows(host)).toHaveLength(5);
  set({ suggestions: suggestions.map((item) => ({ ...item, text: "Updated proposal" })) });
  expect(first.textContent).toContain("Updated proposal");
  expect(rows(host)[0]).toBe(first);
  expect(disclosure.open).toBe(true);
  byRole(host, "button", "Show less").click();
  flush();
  expect(rows(host)).toHaveLength(3);
  expect(disclosure.open).toBe(true);
});
