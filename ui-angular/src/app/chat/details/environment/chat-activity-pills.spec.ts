import type { SessionGoal } from "@ui/api/types.ts";
import type { ChatActivityPillsProps } from "@ui/pages/chat/components/chat-activity-pills-types.ts";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { publication } from "../../questions-approvals/delivery/testing/pull-requests";
import { mountView } from "../../tools/rich-cards/testing/mount-view";
import { provideDetailsContext } from "../shell/testing/details-fixture";
import { screen } from "../shell/testing/screen";
import { ChatActivityPills } from "./chat-activity-pills";

/** Port of ui/src/pages/chat/components/chat-activity-pills.test.tsx. */
const goal: SessionGoal = {
  schemaVersion: 1,
  id: "release-goal",
  objective: "Verify the release",
  status: "active",
  createdAt: 1,
  updatedAt: 1,
  tokenStart: 0,
  tokensUsed: 0,
  continuationTurns: 0,
};

beforeEach(() => {
  provideDetailsContext();
  const fonts = Object.getOwnPropertyDescriptor(document, "fonts");
  Object.defineProperty(document, "fonts", {
    configurable: true,
    value: Object.assign(new EventTarget(), { ready: Promise.resolve() }),
  });
  onTestFinished(() => {
    if (fonts) {
      Object.defineProperty(document, "fonts", fonts);
    } else {
      Reflect.deleteProperty(document, "fonts");
    }
  });
});

function mountPills(initial: Partial<ChatActivityPillsProps>) {
  let pills: ChatActivityPillsProps = { presented: true, approvalPending: false, ...initial };
  const view = mountView(ChatActivityPills, { pills });
  return {
    ...screen(view.host),
    update(next: Partial<ChatActivityPillsProps>) {
      pills = { ...pills, ...next };
      view.set({ pills });
    },
  };
}

it("follows live goal state across a yield and opens the same goal", () => {
  const onOpen = vi.fn();
  const initial = { value: goal, onOpen };
  const view = mountPills({ goal: { ...initial, goalRunState: "continuing" } });
  const button = view.button("Continuing: Verify the release");
  expect(button.querySelector(".text-shimmer")).not.toBeNull();
  button.click();
  expect(onOpen).toHaveBeenCalledExactlyOnceWith(button);
  view.update({ goal: { ...initial, goalRunState: "waiting" } });
  expect(view.button("Waiting: Verify the release").querySelector(".text-shimmer")).toBeNull();
  view.update({ goal: { ...initial, goalRunState: "idle" } });
  expect(view.button("Paused until next reply: Verify the release")).toBeTruthy();
});

it("keeps a pending goal resume openable", () => {
  const onOpen = vi.fn();
  const view = mountPills({
    goal: {
      value: goal,
      pending: { goalId: goal.id, action: "resume" },
      onOpen,
    },
  });
  const button = view.button("Resuming goal…: Verify the release");
  button.click();
  expect(onOpen).toHaveBeenCalledExactlyOnceWith(button);
});

it("opens a retained pull request when the update fails", () => {
  const pr = {
    number: 42,
    owner: "example",
    repo: "test",
    branch: "release",
    title: "Verify the release",
    url: "https://github.com/example/test/pull/42",
    state: "open" as const,
  };
  const onOpen = vi.fn();
  const view = mountPills({ pullRequests: { items: [pr], status: "unavailable", onOpen } });
  const button = view.button(
    /example\/test #42, Verify the release, .*showing the last known details because the update failed/u,
  );
  button.click();
  expect(onOpen).toHaveBeenCalledExactlyOnceWith(pr, button);
});

it("preserves Markdown-only progress refresh outcomes and clears them after recovery", () => {
  const onOpen = vi.fn();
  const progress: NonNullable<ChatActivityPillsProps["progress"]> = {
    card: {
      sessionKey: "agent:main:test",
      revision: 1,
      updatedAt: 1,
      markdown: "Release notes preserved",
    },
    pane: { selectedSession: { key: "agent:main:test", kind: "direct" } },
    hasActiveRun: false,
    onOpen,
  };
  const view = mountPills({ progress });
  expect(view.button("Task progress")).toBeTruthy();
  for (const refresh of ["pending", "failed", "timeout"] as const) {
    view.update({ progress: { ...progress, refresh } });
    const status =
      refresh === "pending"
        ? "Updating saved progress"
        : "Couldn’t update progress. Your last plan is saved. Try again.";
    expect(view.button(`Task progress, ${status}`)).toBeTruthy();
  }
  view.update({ progress });
  const button = view.button("Task progress");
  expect(view.query("button", /Couldn’t update progress/u)).toBeNull();
  button.click();
  expect(onOpen).toHaveBeenCalledExactlyOnceWith(button);
});

it("retains the goal action while approval hides subagent activity, then restores it", () => {
  const onGoal = vi.fn();
  const onSubagents = vi.fn();
  const view = mountPills({
    goal: { value: goal, onOpen: onGoal },
    subagents: {
      activities: [
        {
          session: { key: "agent:main:subagent:review", kind: "direct" },
          key: "agent:main:subagent:review",
          label: "Review the release",
          status: "running",
          listed: true,
        },
      ],
      onOpen: onSubagents,
    },
  });
  expect(view.button("1 working")).toBeTruthy();
  view.update({ approvalPending: true });
  expect(view.query("button", "1 working")).toBeNull();
  const goalButton = view.button("Goal active: Verify the release");
  goalButton.click();
  expect(onGoal).toHaveBeenCalledExactlyOnceWith(goalButton);
  expect(onSubagents).not.toHaveBeenCalled();

  view.update({ approvalPending: false });
  const subagentButton = view.button("1 working");
  subagentButton.click();
  expect(onSubagents).toHaveBeenCalledExactlyOnceWith(subagentButton);
});

it("names a failed publication options read in the pill’s accessible badge", () => {
  const view = mountPills({
    publication: {
      view: publication({
        error: "Options response unavailable",
        optionsUnavailable: true,
        selection: null,
        onPublish: undefined,
      }),
      onOpen: vi.fn(),
    },
  });
  const button = view.button("Publication unavailable, Couldn’t load publishing options");
  expect(button.textContent?.trim()).toBe("Publication unavailable");
});

it("names the last known PR details when an update fails", () => {
  const view = mountPills({
    pullRequests: {
      items: [
        {
          owner: "example",
          repo: "project",
          number: 42,
          branch: "change-42",
          title: "Review change",
          url: "https://github.com/example/project/pull/42",
          state: "open",
        },
      ],
      status: "unavailable",
      onOpen: vi.fn(),
    },
  });
  const name =
    "example/project #42, Review change, open, showing the last known details because the update failed";
  const button = view.button(name);
  expect(button.title).toBe(name);
  expect(button.textContent?.trim()).toBe("#42");
});

it("follows the current pill order after pull requests move or leave the strip", () => {
  const pullRequest = (
    number: number,
  ): NonNullable<ChatActivityPillsProps["pullRequests"]>["items"][number] => ({
    number,
    owner: "example",
    repo: "project",
    branch: `change-${number}`,
    title: `Review change ${number}`,
    url: `https://github.com/example/project/pull/${number}`,
    state: "open",
  });
  const first = pullRequest(1);
  const second = pullRequest(2);
  const third = pullRequest(3);
  const fourth = pullRequest(4);
  const onOpen = vi.fn();
  const pullRequests = (items: NonNullable<ChatActivityPillsProps["pullRequests"]>["items"]) => ({
    pullRequests: { items, status: "ready" as const, onOpen },
  });
  const view = mountPills(pullRequests([first, second, third]));
  const button = (number: number) => view.button(new RegExp(`Review change ${number}`, "u"));
  const press = (key: string, shiftKey = false) => {
    const event = new KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true });
    document.activeElement!.dispatchEvent(event);
    return event;
  };
  const firstButton = button(1);
  const thirdButton = button(3);
  button(2).focus();
  press("ArrowRight");
  expect(document.activeElement).toBe(thirdButton);

  view.update(pullRequests([third, first, second]));
  expect(button(1)).toBe(firstButton);
  expect(button(3)).toBe(thirdButton);
  thirdButton.focus();
  press("ArrowRight");
  expect(document.activeElement).toBe(firstButton);

  view.update(pullRequests([third, second, fourth]));
  button(2).focus();
  press("Home");
  expect(document.activeElement).toBe(thirdButton);
  press("End");
  expect(document.activeElement).toBe(button(4));
  press("ArrowLeft");
  expect(document.activeElement).toBe(button(2));
  expect(press("ArrowLeft", true).defaultPrevented).toBe(false);
  expect(document.activeElement).toBe(button(2));
  button(4).click();
  expect(onOpen).toHaveBeenCalledExactlyOnceWith(fourth, button(4));
});

it("finds the moving picture of many agents from the script, not from the page", () => {
  const view = mountPills({
    subagents: {
      activities: Array.from({ length: 10 }, (_, index) => ({
        session: { key: `agent:main:subagent:${index}`, kind: "direct" as const },
        key: `agent:main:subagent:${index}`,
        label: `Part ${index}`,
        status: "running" as const,
        listed: true,
      })),
      onOpen: vi.fn(),
    },
  });
  const flow = view.button("10 working").querySelector<HTMLElement>(".activity-pill__atlas");
  const picture = flow?.style.getPropertyValue("--activity-pill-atlas") ?? "";
  expect(picture).toMatch(/^url\("[a-z]+:\/\/.*chat-activity-pills-atlas[^/]*\.png"\)$/u);
});
