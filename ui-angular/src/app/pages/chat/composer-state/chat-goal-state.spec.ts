import { runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { SessionGoal } from "@ui/api/types.ts";
import type { SlashCommandDef } from "@ui/lib/chat/commands.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmDialogRef } from "../../../core/dialogs/dialog-ref";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { provideUiDialogs } from "../../../core/dialogs/ui-dialogs";
import { sessionRows } from "../send-engine/testing/chat-send-host";
import { createChatGoalState } from "./chat-goal-state";
import { createComposerPage, stubStorage } from "./testing/composer-page";

const goal: SessionGoal = {
  schemaVersion: 1,
  id: "goal-a",
  objective: "Verify the deployment",
  status: "active",
  createdAt: 1,
  updatedAt: 2,
  tokenStart: 100,
  tokensUsed: 100,
  continuationTurns: 0,
};
const sessionKey = "agent:main:main";
const rows = (current: SessionGoal | null) =>
  sessionRows({
    key: sessionKey,
    agentId: "main",
    sessionId: "session-a",
    kind: "direct",
    updatedAt: 2,
    hasActiveRun: false,
    activeRunIds: [],
    ...(current ? { goal: current } : {}),
  });

beforeEach(() => {
  stubStorage();
  return () => vi.restoreAllMocks();
});

function setup(
  respond: (method: string, params: Record<string, unknown>) => unknown = () => ({}),
  current: SessionGoal | null = goal,
) {
  const page = createComposerPage({
    respond,
    providers: [provideUiDialogs()],
    fields: {
      sessionKey,
      currentSessionId: "session-a",
      sessionsResult: rows(current),
      agentsList: { defaultId: "main", mainKey: "main", scope: "per-sender", agents: [] },
    },
  });
  const native = signal(true);
  const canSend = signal(true);
  const goals = runInInjectionContext(page.injector, () =>
    createChatGoalState({
      state: page.state,
      composer: page.composer,
      nativeConversation: native,
      canSend,
    }),
  );
  const requests = (method: string) =>
    page.request.mock.calls.filter(([name]) => name === method).map(([, params]) => params);
  return { ...page, goals, native, canSend, requests };
}

describe("goal actions", () => {
  it("shows the request until the Gateway answers", async () => {
    const answer = Promise.withResolvers<unknown>();
    const { goals, requests } = setup((method) =>
      method === "sessions.goal.update" ? answer.promise : {},
    );
    expect(goals.goal()).toEqual(goal);
    expect(goals.pending()).toBeUndefined();
    goals.run()("goal-a", "pause");
    expect(goals.pending()).toEqual({ goalId: "goal-a", action: "pause" });
    await vi.waitFor(() => expect(requests("sessions.goal.update")).toHaveLength(1));
    expect(requests("sessions.goal.update")[0]).toMatchObject({
      action: "pause",
      goalId: "goal-a",
    });
    answer.resolve({ status: "updated", goalId: "goal-a", goal: { ...goal, status: "paused" } });
    await vi.waitFor(() => expect(goals.pending()).toBeUndefined());
  });

  it.each(["goal", "session"])("ignores a button of a replaced %s", async (replaced) => {
    const { goals, state, requests } = setup();
    const run = goals.run();
    if (replaced === "session") {
      state.currentSessionId = "session-b";
      run("goal-a", "clear");
    } else {
      run("goal-b", "clear");
    }
    await Promise.resolve();
    expect(goals.pending()).toBeUndefined();
    expect(requests("sessions.goal.update")).toEqual([]);
  });

  it("holds Resume while a run is active", () => {
    const { goals, state } = setup();
    expect(goals.resumeBusy()).toBe(false);
    state.chatRunId = "run-1";
    expect(goals.resumeBusy()).toBe(true);
    state.chatRunId = null;
    expect(goals.resumeBusy()).toBe(false);
  });
});

describe("goal text", () => {
  it("edits a goal and brings the draft back on cancel", () => {
    const { composer, goals, textarea, type } = setup();
    type("Unsent draft");
    expect(goals.begin(goal)).toBe(true);
    TestBed.tick();
    expect(goals.mode()).toMatchObject({
      action: "edit",
      goalId: "goal-a",
      sessionId: "session-a",
    });
    expect([composer.draft(), textarea.value]).toEqual([goal.objective, goal.objective]);
    expect(goals.begin()).toBe(false);
    goals.cancel();
    TestBed.tick();
    expect(goals.mode()).toBeNull();
    expect([composer.draft(), textarea.value]).toEqual(["Unsent draft", "Unsent draft"]);
  });

  it("turns a typed command into goal text, with the caret at the same letter", () => {
    const { composer, goals, textarea } = setup();
    textarea.value = "/goal start Write notes";
    textarea.setSelectionRange(17, 17);
    composer.setDraft(textarea.value);
    // The objective remains to be sent.
    expect(goals.activateDraft(textarea.value)).toBe(false);
    expect(goals.mode()).toMatchObject({ action: "start", fromCommand: true });
    expect(textarea.value).toBe("Write notes");
    expect(textarea.selectionStart).toBe(5);
  });

  it("restores the command when its text is deleted", () => {
    const { composer, goals, textarea, type } = setup();
    type("/goal");
    expect(goals.activateDraft("/goal")).toBe(false);
    expect(goals.activateDraft("/goal", true)).toBe(true);
    expect([goals.mode()?.action, textarea.value]).toEqual(["start", ""]);
    goals.activateDraft("");
    expect(goals.mode()).toBeNull();
    expect([composer.draft(), textarea.value]).toEqual(["/goal ", "/goal "]);
    expect(textarea.selectionStart).toBe(6);
  });

  it("keeps the command as text when nothing can be sent", () => {
    const { goals, canSend, native, state } = setup();
    canSend.set(false);
    expect(goals.activateDraft("/goal Write notes")).toBe(false);
    canSend.set(true);
    native.set(false);
    expect(goals.activateDraft("/goal Write notes")).toBe(false);
    native.set(true);
    state.connected = false;
    expect(goals.activateDraft("/goal Write notes")).toBe(false);
    expect(goals.mode()).toBeNull();
  });

  it("starts from the menu only for the built-in command on its own line", () => {
    const { goals } = setup();
    const command: SlashCommandDef = {
      key: "goal",
      name: "goal",
      description: "",
      source: "native",
    };
    expect(goals.activateCommand(command, true)).toBe(false);
    expect(goals.activateCommand({ ...command, source: "skill" }, false)).toBe(false);
    expect(goals.activateCommand(command, false, "Ship it")).toBe(true);
    expect(goals.mode()?.action).toBe("start");
  });
});

describe("submitting", () => {
  it("saves an edit, blocks other goal text meanwhile and restores the draft", async () => {
    const answer = Promise.withResolvers<unknown>();
    const { composer, goals, requests, type } = setup((method) =>
      method === "sessions.goal.update" ? answer.promise : {},
    );
    type("Unsent draft");
    goals.begin(goal);
    type("Verify it twice");
    const submitted = goals.submit();
    expect(goals.submitting()).toBe(true);
    goals.cancel();
    expect(goals.mode()?.action).toBe("edit");
    await goals.submit();
    answer.resolve({
      status: "updated",
      goalId: "goal-a",
      goal: { ...goal, objective: "Verify it twice", updatedAt: 3 },
    });
    await submitted;
    expect(requests("sessions.goal.update")).toMatchObject([
      { action: "edit", goalId: "goal-a", objective: "Verify it twice" },
    ]);
    expect([goals.submitting(), goals.mode()]).toEqual([false, null]);
    expect(composer.draft()).toBe("Unsent draft");
  });

  it("keeps the text when the Gateway rejects it", async () => {
    const { composer, goals, state, type } = setup((method) => {
      if (method === "sessions.goal.update") {
        throw new Error("Goal is invalid");
      }
      return {};
    });
    goals.begin(goal);
    type("Invalid text");
    vi.useFakeTimers();
    const submitted = goals.submit();
    await vi.runAllTimersAsync();
    vi.useRealTimers();
    await submitted;
    expect(state.chatError).toContain("Goal is invalid");
    expect([goals.submitting(), goals.mode()?.action]).toEqual([false, "edit"]);
    expect(composer.draft()).toBe("Invalid text");
  });

  const accept = (method: string, params: Record<string, unknown>) =>
    method === "chat.send"
      ? { status: "started", runId: params["idempotencyKey"], messageSeq: 1 }
      : {};

  it("sends a new goal as a message and clears the draft", async () => {
    const { composer, goals, sent, type } = setup(accept, null);
    composer.start();
    await vi.waitFor(() => expect(composer.restored()).toBe(true));
    goals.begin();
    await goals.submit();
    expect(sent()).toEqual([]);
    type("Write rollout notes");
    await goals.submit();
    expect(sent().map(([, params]) => params)).toMatchObject([
      { message: "Write rollout notes", intent: { kind: "session-goal-start" } },
    ]);
    expect([composer.draft(), goals.mode()]).toEqual(["", null]);
  });

  it("asks before it replaces a goal and keeps the text on cancel", async () => {
    const { composer, goals, sent, requests, type } = setup(accept);
    const dialogs = TestBed.inject(DialogService);
    goals.begin();
    type("Write rollout notes");
    const submitted = goals.submit();
    await vi.waitFor(() => expect(dialogs.active()).toBeInstanceOf(ConfirmDialogRef));
    dialogs.active()?.cancel();
    await submitted;
    expect(sent()).toEqual([]);
    expect(requests("sessions.goal.update")).toEqual([]);
    expect(goals.mode()?.action).toBe("start");
    expect(composer.draft()).toBe("Write rollout notes");
  });
});
