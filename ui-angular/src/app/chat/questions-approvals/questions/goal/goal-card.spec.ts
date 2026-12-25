import { runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { SessionGoal } from "@ui/api/types.ts";
import type { ChatGoalDraftMode, ChatGoalPending } from "@ui/lib/chat/chat-types.ts";
import { captureChatInputDraft } from "@ui/pages/chat/input-history.ts";
import { onTestFinished } from "vitest";
import { createPageInjector } from "../../../../core/adapters/testing/gateway-fixture";
import {
  createComposerGoalCard,
  createGoalCard,
  type ComposerGoalProps,
  type GoalCardProps,
} from "./goal-card";
import { createGoalMode } from "./goal-mode";

const goal: SessionGoal = {
  schemaVersion: 1,
  id: "goal-timing",
  objective: "Verify the deployment",
  status: "active",
  createdAt: 1_000,
  updatedAt: 61_000,
  tokenStart: 0,
  tokensUsed: 100,
  continuationTurns: 0,
};

function mount(overrides: Partial<GoalCardProps> = {}) {
  vi.useFakeTimers();
  vi.setSystemTime(121_000);
  onTestFinished(() => void vi.useRealTimers());
  const props = signal<GoalCardProps | null>({ goal, canAct: false, ...overrides });
  const page = createPageInjector();
  const card = runInInjectionContext(page, () => createGoalCard(props));
  TestBed.tick();
  return {
    page,
    card,
    draw(next: SessionGoal | undefined) {
      props.update((current) => (next ? { canAct: false, ...current, goal: next } : null));
      TestBed.tick();
    },
    update(patch: Partial<GoalCardProps>) {
      props.update((current) => current && { ...current, ...patch });
      TestBed.tick();
    },
    kinds: () => card.actions.rows().map((row) => row.kind),
    action: (kind: string) => card.actions.rows().find((row) => row.kind === kind),
  };
}

/** Port of ui/src/pages/chat/chat-composer-goal.test.tsx. */
describe("goal card", () => {
  it("shows why an active goal waits, without pausing the saved goal", () => {
    const view = mount({ canAct: true, resumeBusy: false, onGoalAction: vi.fn() });
    for (const [goalRunState, label] of [
      ["waiting", "Waiting"],
      ["continuing", "Continuing"],
      ["idle", "Paused until next reply"],
    ] as const) {
      view.update({ goalRunState });
      expect(view.card.view()).toMatchObject({
        status: label,
        label: `${label} (100 used): Verify the deployment`,
      });
    }
    expect(view.kinds()).toEqual(["pause", "resume", "clear"]);
    view.draw({ ...goal, status: "paused" });
    expect(view.card.view()?.status).toBe("Goal paused");
  });

  it("shows that a goal is being resumed, in place of its actions and old note", () => {
    const view = mount({
      goal: { ...goal, status: "paused", lastStatusNote: "Previous pause" },
      canAct: true,
      onGoalAction: vi.fn(),
      resuming: true,
    });
    expect(view.card.view()).toMatchObject({
      status: "Resuming goal…",
      tone: "resuming",
      busy: true,
      icon: undefined,
      note: undefined,
    });
    expect(view.kinds()).toEqual([]);
    view.update({ resuming: false });
    expect(view.card.view()).toMatchObject({ busy: false, pauseReason: "Previous pause" });
    expect(view.action("resume")).toBeDefined();
    view.card.toggle();
    expect(view.card.view()).toMatchObject({
      expanded: true,
      note: "Previous pause",
      pauseReason: undefined,
      toggleLabel: "Hide goal details",
    });
  });

  it("starts another goal closed", () => {
    const view = mount();
    view.card.toggle();
    expect(view.card.view()?.expanded).toBe(true);
    view.draw({ ...goal, id: "goal-next" });
    expect(view.card.view()?.expanded).toBe(false);
    view.draw(goal);
    view.card.toggle();
    expect(view.card.view()?.expanded).toBe(false);
  });

  it("replaces a live tick with the time of the stop, and ticks again", () => {
    const view = mount();
    const advance = (milliseconds: number) => {
      vi.advanceTimersByTime(milliseconds);
      TestBed.tick();
    };
    advance(1_000);
    expect(view.card.elapsed()).toBe("2m");
    for (const [next, immediate, afterMinute] of [
      [{ ...goal, status: "paused", pausedAt: 46_000 }, "45s", "45s"],
      [goal, "3m", "4m"],
      [{ ...goal, status: "complete", completedAt: 151_000 }, "2m", "2m"],
    ] satisfies [SessionGoal, string, string][]) {
      view.draw(next);
      expect(view.card.elapsed()).toBe(immediate);
      advance(60_000);
      expect(view.card.elapsed()).toBe(afterMinute);
    }
  });

  it.each(["remove", "unmount"])("stops the clock on %s", (action) => {
    const view = mount();
    expect(vi.getTimerCount()).toBe(1);
    if (action === "remove") {
      view.draw(undefined);
      expect(view.card.view()).toBeNull();
    } else {
      view.page.destroy();
    }
    expect(vi.getTimerCount()).toBe(0);
  });

  it("resumes an idle active goal, and hides Resume while the session is busy", () => {
    const onGoalAction = vi.fn();
    const view = mount({ canAct: true, onGoalAction });
    expect(view.kinds()).toEqual(["pause", "clear"]);
    view.update({ resumeBusy: false });
    view.card.actions.run("resume");
    expect(onGoalAction).toHaveBeenCalledExactlyOnceWith(goal.id, "resume");
    view.update({ resumeBusy: true });
    expect(view.action("resume")).toBeUndefined();
  });

  it("asks before a blocked goal starts another turn, and sends the note", () => {
    const onGoalAction = vi.fn();
    const view = mount({
      goal: { ...goal, status: "blocked", blockedAt: 5, lastStatusNote: "  Needs a key " },
      sessionId: "session-1",
      canAct: true,
      resumeBusy: true,
      onGoalAction,
      onGoalEdit: vi.fn(),
    });
    const { actions } = view.card;
    expect(view.action("resume")).toMatchObject({
      disabled: true,
      label: "Resume goal",
      tooltip: "Wait for this reply to finish. Your draft is unchanged.",
    });
    expect([view.action("edit")?.disabled, view.action("clear")?.disabled]).toEqual([false, false]);
    actions.run("resume");
    expect(actions.resumeDialog()).toBeNull();
    view.update({ resumeBusy: false });
    actions.run("resume");
    expect(onGoalAction).not.toHaveBeenCalled();
    expect(actions.resumeDialog()).toMatchObject({
      title: "Retry blocked goal?",
      lastNote: { text: "Needs a key" },
      noteLimit: 2_000,
    });
    actions.keepBlocked();
    expect(actions.resumeDialog()).toBeNull();
    actions.retry("Too late");
    expect(onGoalAction).not.toHaveBeenCalled();

    actions.run("resume");
    view.draw({ ...goal, status: "blocked", blockedAt: 6 });
    // Another blockade is another question.
    expect(actions.resumeDialog()).toBeNull();
    actions.run("resume");
    actions.retry("  The key is there  ");
    expect(onGoalAction).toHaveBeenCalledExactlyOnceWith(goal.id, "resume", "The key is there");
    expect(actions.resumeDialog()).toBeNull();
  });
});

describe("goal of the composer", () => {
  function mountComposer(overrides: Partial<ComposerGoalProps> = {}) {
    const state = {
      goal: signal<SessionGoal | null>(goal),
      pending: signal<ChatGoalPending | undefined>(undefined),
      resumeBusy: signal(false),
      run: signal(vi.fn()),
      begin: vi.fn(() => true),
    };
    const props = signal<ComposerGoalProps>({
      connected: true,
      canSend: true,
      currentSessionId: "session-1",
      onGoalSubmit: async () => true,
      ...overrides,
    });
    const card = runInInjectionContext(createPageInjector(), () =>
      createComposerGoalCard({ props, goal: state }),
    );
    return { state, props, card, kinds: () => card.actions.rows().map((row) => row.kind) };
  }

  it("offers its actions only where the goal may be changed", () => {
    const { props, state, card, kinds } = mountComposer();
    expect(kinds()).toEqual(["edit", "pause", "resume", "clear"]);
    card.actions.run("edit");
    expect(state.begin).toHaveBeenCalledExactlyOnceWith(goal);
    for (const patch of [
      { connected: false },
      { canSend: false },
      { submitDisabledReason: "Read-only" },
      { currentSessionId: null },
    ] satisfies Partial<ComposerGoalProps>[]) {
      const before = props();
      props.set({ ...before, ...patch });
      expect(kinds(), JSON.stringify(patch)).toEqual([]);
      props.set(before);
    }
    state.pending.set({ goalId: goal.id, action: "clear" });
    expect(kinds()).toEqual([]);
    expect(card.view()?.tone).toBe("active");
    state.pending.set({ goalId: goal.id, action: "resume" });
    expect(card.view()?.tone).toBe("resuming");
    state.goal.set(null);
    expect(card.view()).toBeNull();
  });

  it("tells that the composer writes a goal", () => {
    const mode = signal<ChatGoalDraftMode | null>(null);
    const submitting = signal(false);
    const view = createGoalMode({ mode, submitting });
    expect(view()).toBeNull();
    mode.set({ action: "start" });
    const start = view();
    expect(start).toMatchObject({ pending: false, cancelLabel: "Cancel goal entry" });
    submitting.set(true);
    mode.set({
      action: "edit",
      goalId: goal.id,
      previousDraft: captureChatInputDraft("Kept", []),
    });
    expect(view()).toMatchObject({ text: "Edit goal", pending: true });
    expect(view()?.submitLabel).not.toBe(start?.submitLabel);
  });
});
