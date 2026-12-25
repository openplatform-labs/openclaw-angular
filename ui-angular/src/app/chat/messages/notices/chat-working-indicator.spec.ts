import { signal } from "@angular/core";
import { selectWorkingClawSurprise } from "@ui/pages/chat/components/chat-working-indicator-surprise.ts";
import { afterEach, expect, it, vi } from "vitest";
import { mountIn, query } from "../../tools/cards/testing/mount-card";
import { flush } from "../../tools/cards/testing/settle";
import { ChatWorkingIndicator } from "./chat-working-indicator";
import type { ChatWorkingIndicatorOptions } from "./working-status";

/** Port of ui/src/pages/chat/components/chat-working-indicator.test.ts. */
const bubbleSelector = ".chat-bubble.chat-reading-indicator";

function indicator(key: string, initial: ChatWorkingIndicatorOptions = {}) {
  const options = signal(initial);
  const { container, fixture } = mountIn(ChatWorkingIndicator, {
    part: () => ({ kind: "reading-indicator", key, startedAt: 1 }),
    options,
  });
  flush();
  return {
    container,
    unmount: () => fixture.destroy(),
    find: (selector: string) => query(container, selector),
    draw: (next: ChatWorkingIndicatorOptions) => {
      options.set(next);
      flush();
    },
  };
}

function surpriseKey(): string {
  for (let index = 0; index < 10_000; index += 1) {
    const key = `probe:${index}`;
    if (selectWorkingClawSurprise(key)) {
      return key;
    }
  }
  throw new Error("no surprising render key");
}

afterEach(() => vi.restoreAllMocks());

it("pops in for new work but continues a claw that another one just handed off", () => {
  const now = vi.spyOn(performance, "now").mockReturnValue(10_000);
  const isContinued = (view: ReturnType<typeof indicator>) =>
    view.find(".chat-working-indicator")?.classList.contains("chat-working-indicator--continued");
  const preview = indicator("handoff", { workingIndicator: "claw" });
  expect(preview.find(".chat-reading-indicator svg .claw-icon__jaw")).not.toBeNull();
  expect(isContinued(preview)).toBe(false);
  preview.unmount();
  now.mockReturnValue(10_200);
  expect(isContinued(indicator("handoff"))).toBe(true);
});

it("keeps status text visible when the working glyph is hidden", () => {
  const { container, find } = indicator("brand-test", {
    workingIndicator: "none",
    workingPhrases: [],
  });
  expect(find(bubbleSelector)).toBeNull();
  const status = find(".chat-working-indicator__status > span");
  expect(status?.classList.contains("sr-only")).toBe(false);
  expect(status?.textContent.trim()).toBe("Working");
  expect(query(container, '[role="status"]')?.getAttribute("aria-live")).toBe("off");
});

it.each<ChatWorkingIndicatorOptions>([
  { mascot: "claw", workingIndicator: "dots", workingPhrases: ["Building"] },
  { mascot: "none", workingPhrases: ["Building"] },
  { waitingApproval: true },
])("suppresses surprising claws for %j", (options) => {
  const { container, find } = indicator(surpriseKey(), options);
  const bubble = find(bubbleSelector);
  expect(
    [...bubble!.classList].filter((name) => name.startsWith("chat-reading-indicator--")),
  ).toEqual(options.waitingApproval ? [] : ["chat-reading-indicator--neutral"]);
  if (options.workingPhrases) {
    expect(bubble?.querySelectorAll("span")).toHaveLength(3);
    expect(bubble?.querySelector("svg")).toBeNull();
    expect(container.querySelector("openclaw-working-phrase")).not.toBeNull();
  }
});

it("retains an open activity disclosure and its animation when usage updates", () => {
  const totals = { bubbleMode: true, outputTokens: 12 };
  const { container, draw, find } = indicator("run", totals);
  const details = Object.assign(container.querySelector("details")!, { open: true });
  const glyph = find("summary .chat-bubble-dots")!;
  draw({ ...totals, outputTokens: 27 });
  expect(find("details")).toBe(details);
  expect(details.open).toBe(true);
  expect(find("summary .chat-bubble-dots")).toBe(glyph);
  expect(container.textContent).toContain("27 output tokens");
  draw({ ...totals, bubbleActivityActive: true });
  expect(find("details")).toBeNull();
});

it("leads to the running subagents only where they can be opened", () => {
  const onOpenSubagents = vi.fn();
  const { draw, find } = indicator("agents", { runningSubagents: 2, onOpenSubagents });
  const link = find("button.chat-working-indicator__subagents");
  expect(link?.textContent).toContain("2");
  link?.click();
  expect(onOpenSubagents).toHaveBeenCalledOnce();
  draw({ runningSubagents: 1 });
  expect(find("button")).toBeNull();
  expect(find(".chat-working-indicator__subagents")?.textContent).toContain("1");
});
