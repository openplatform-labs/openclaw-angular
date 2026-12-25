import { expect, it } from "vitest";
import { eventNotice, readUndeliveredNotice, restartNotice } from "./notice-content";
import { loadNoticeContent, readNoticeContent } from "./system-notice-kinds";

it("is ready for synchronous readers", () => {
  expect(loadNoticeContent.peek()).toBe(readNoticeContent());
});

it("registers its English copy", () => {
  const notice = restartNotice("Update failed. See the log.");
  expect(notice?.failure).toBe(true);
  expect(notice?.text).not.toContain("chat.systemNotice");
});

it("hides routine restarts and finished tasks but keeps what needs attention", () => {
  expect(restartNotice("Gateway restart ok")).toBeUndefined();
  expect(restartNotice("Gateway restart ok\nPlugins were updated.")).toEqual({
    text: "Plugins were updated.",
  });
  const task = (status: string, summary: string) =>
    eventNotice(
      "claude_cli_task_notification",
      `<status>${status}</status><summary>${summary}</summary>`,
      "item",
    );
  expect(task("done", "Build completed")).toBeUndefined();
  expect(task("waiting", "Which branch?")).toEqual({ text: "Which branch?" });
  expect(task("failed", "Build")).toMatchObject({ failure: true });
});

it("splits an undelivered message around its target session", () => {
  const text = (target: string) =>
    `OpenClaw did not deliver a message this chat sent to ${target} (runId run-1), because it restarted.`;
  expect(readUndeliveredNotice(text("agent:main:other"))).toEqual({
    before: "OpenClaw did not deliver a message this chat sent to ",
    sessionKey: "agent:main:other",
    isSession: true,
    after: ", because it restarted.",
  });
  expect(readUndeliveredNotice(text("someone"))?.isSession).toBe(false);
  expect(readUndeliveredNotice("Other text")).toBeUndefined();
});
