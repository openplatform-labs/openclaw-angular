import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import { createChatErrorState } from "@ui/pages/chat/chat-error-state.ts";
import {
  workspaceConflictPathForDisplay,
  workspaceResultConflictFromTranscript,
} from "@ui/pages/chat/workspace-conflict.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { bannerNotice, createChatNotices, type ChatNoticeProps } from "./chat-notices";
import { errorNotice } from "./notice-content";
import { noticeProps } from "./testing/chat-view-fixture";

type Startup = NonNullable<ChatNoticeProps["placementStartup"]>;
type Policy = NonNullable<ChatNoticeProps["providerPolicyNotice"]>;

function showNotices(overrides: Partial<ChatNoticeProps> = {}, pendingInputError?: string) {
  const props = signal(noticeProps(overrides));
  const pending = signal(pendingInputError);
  const notices = TestBed.runInInjectionContext(() =>
    createChatNotices({ props, pendingInputError: pending }),
  );
  TestBed.tick();
  return {
    notices,
    pending,
    show: (next: Partial<ChatNoticeProps>) => {
      props.set(noticeProps(next));
      TestBed.tick();
    },
  };
}

const failedStartup = (more: Partial<Startup> = {}): Startup => ({
  sessionKey: "agent:main:failed-start",
  phase: "failed",
  startedAt: 1,
  retryable: false,
  ...more,
});

afterEach(() => void vi.useRealTimers());

describe("the error of a request", () => {
  it("shows recovery instructions without redundant details", () => {
    const error = "Session is busy; wait for the current run to finish.";
    const { notices, show } = showNotices({ error });
    expect(notices.topbar().error).toMatchObject({ title: error, detail: undefined });
    for (const errorDetail of [`${error}\n${error}`, error.replace("; ", ";\n  ")]) {
      show({ error, errorDetail });
      expect(notices.topbar().error?.detail).toBeUndefined();
    }
    show({});
    expect(notices.topbar().error).toBeUndefined();
  });

  it("keeps multiline request diagnostics behind a first-line summary", () => {
    const message = "Worker enrollment failed\n  at enroll (worker.ts:42:1)";
    const state = createChatErrorState();
    state.setRecoverableChatError(
      message,
      new GatewayRequestError({ code: "UNAVAILABLE", message }),
    );
    const { notices } = showNotices({ error: state.lastError, errorDetail: state.lastErrorDetail });
    const notice = notices.topbar().error;
    expect(notice?.title).toBe("Worker enrollment failed");
    expect(notice?.copyText).toBe(message);
    expect(notice?.detail).toBeDefined();
  });

  it("keeps the whole diagnostic to read and to copy", () => {
    const diagnostic =
      "⚠️ 🛠️ Error:  gateway disconnected near 🧭\n  indented\tdetail\n<img src=x onerror=alert(1)>\nFinal diagnostic line  ";
    const onDismissError = vi.fn();
    const { notices } = showNotices({ error: diagnostic, onDismissError });
    const notice = notices.topbar().error;
    expect(notice?.detail).toBe(
      "  Error:  gateway disconnected near 🧭\n  indented\tdetail\n<img src=x onerror=alert(1)>\nFinal diagnostic line  ",
    );
    expect(notice?.title).not.toMatch(/[⚠🛠]/u);
    expect(notice).toMatchObject({
      copyText: diagnostic,
      copyLabel: "Copy error",
      detailLabel: "Error details",
      dismissLabel: "Dismiss error",
      actions: [],
    });
    expect(onDismissError).not.toHaveBeenCalled();
    notice?.onDismiss?.();
    expect(onDismissError).toHaveBeenCalledOnce();
  });

  it("keeps diagnostics available beside the message", () => {
    expect(
      errorNotice({
        error: "Could not restore the conversation.",
        detail: "The session directory is missing.",
      }),
    ).toMatchObject({
      title: "Could not restore the conversation.",
      detail: "The session directory is missing.",
      copyText: "The session directory is missing.",
    });
  });
});

describe("the machine of a session", () => {
  it.each(["transferring", "installing"] as const)("shows %s worker progress", (phase) => {
    const installing = phase === "installing";
    const body = installing
      ? "Installing the update on this device."
      : "Transferring the update to this device: 25 MB of 100 MB (25%). The next reply starts when it finishes.";
    const { notices, show } = showNotices({
      workerRuntimeInstall: {
        phase,
        transferredBytes: (installing ? 100 : 25) * 1_024 * 1_024,
        totalBytes: 100 * 1_024 * 1_024,
        startedAtMs: 1,
        updatedAtMs: 2,
      },
    });
    expect(notices.topbar().workerRuntimeInstall).toEqual({
      tone: "info",
      role: "status",
      title: installing
        ? "Preparing this device…"
        : "Preparing this device · 25 MB of 100 MB (25%)",
      body,
      tooltip: body,
    });
    show({});
    expect(notices.topbar().workerRuntimeInstall).toBeUndefined();
  });

  it("updates persistent disk guidance and clears it after recovery", () => {
    const { notices, show } = showNotices({
      diskSpace: { status: "warning", availableBytes: 400, totalBytes: 1_000, observedAtMs: 1 },
    });
    expect(notices.topbar().diskSpace).toMatchObject({ tone: "warn", role: "status" });
    expect(notices.topbar().diskSpace?.body).toContain("60%");
    show({
      diskSpace: {
        status: "critical",
        availableBytes: 50 * 1_024 * 1_024,
        totalBytes: 10 * 1_024 * 1_024 * 1_024,
        observedAtMs: 1_000,
      },
    });
    expect(notices.topbar().diskSpace).toMatchObject({
      tone: "danger",
      role: "alert",
      title: "Cloud session disk space is critically low",
      body: expect.stringContaining("The agent may stop if it can’t write files."),
    });
    show({
      diskSpace: { status: "ok", availableBytes: 800, totalBytes: 1_000, observedAtMs: 2 },
    });
    expect(notices.topbar().diskSpace).toBeUndefined();
  });

  it("does not divide by an unknown disk size", () => {
    const { notices } = showNotices({
      diskSpace: { status: "warning", availableBytes: 0, totalBytes: 0, observedAtMs: 1 },
    });
    expect(notices.topbar().diskSpace?.body).toContain("0%");
  });
});

describe("the policy of a provider", () => {
  const model = "<img src=x onerror=alert(1)>";

  it.each([
    ["buffering", "status", "OpenAI is reviewing this response for cyber safety."],
    ["blocked", "alert", "OpenAI blocked this response under its cyber policy."],
    ["fallback", "status", `OpenAI routed this response to ${model}.`],
    ["escalated", "status", `OpenAI declined this request; retried on ${model}.`],
    [
      "unavailable",
      "alert",
      `OpenAI declined this request, and Daybreak wasn’t available with ${model}.`,
    ],
  ] as const)("shows %s where it belongs", (state, role, copy) => {
    const providerPolicyNotice: Policy = {
      runId: "r",
      seq: 1,
      state,
      model: "m",
      fallbackModel: model,
    };
    const { notices, show } = showNotices({ providerPolicyNotice });
    const shown = { role, body: expect.stringContaining(copy) };
    if (role === "alert") {
      expect(notices.conversation()?.providerPolicy).toMatchObject(shown);
      expect(notices.composer().providerPolicy).toBeUndefined();
    } else {
      expect(notices.composer().providerPolicy).toMatchObject(shown);
      expect(notices.conversation()).toBeUndefined();
    }
    show({});
    expect(notices.conversation()).toBeUndefined();
    expect(notices.composer().providerPolicy).toBeUndefined();
  });

  it("does not claim an unavailable request was routed when the model is unknown", () => {
    const { notices } = showNotices({
      providerPolicyNotice: { runId: "r", seq: 1, state: "unavailable" },
    });
    expect(notices.conversation()?.providerPolicy?.body).toBe(
      "OpenAI declined this request, and Daybreak wasn’t available.",
    );
  });

  it("leaves an error to the failed run that explains it", () => {
    const providerPolicyNotice: Policy = { runId: "r", seq: 1, state: "blocked" };
    const { notices, show } = showNotices({
      providerPolicyNotice,
      runError: { runId: "r", summary: "Blocked" },
    });
    expect(notices.conversation()).toBeUndefined();
    show({
      providerPolicyNotice,
      messages: [
        {
          role: "custom",
          customType: "run-failed-before-reply",
          display: true,
          timestamp: 1,
          content: "Blocked",
          openclawRunError: { runId: "r", summary: "Blocked", summaryAsTitle: true },
        },
      ],
    });
    expect(notices.conversation()).toBeUndefined();
    show({ providerPolicyNotice, runError: { runId: "other", summary: "Other" } });
    expect(notices.conversation()?.providerPolicy?.title).toBe("Response blocked");
  });
});

describe("a session that could not start", () => {
  it("offers only the discard, with the full warning, when unsaved starts block recovery", () => {
    const discardAndReload = vi.fn();
    const retry = vi.fn();
    const { notices } = showNotices({
      placementStartup: failedStartup({
        error: "Page not reloaded. Reloading would discard an unsaved session start.",
        discardAndReload,
        retryable: true,
      }),
      onRetrySessionPlacementStartup: retry,
      onDiscardSessionPlacementStartup: vi.fn(),
    });
    const notice = notices.conversation()?.placementFailure;
    expect(notice).toMatchObject({
      title: "Page not reloaded.",
      description: "Reloading would discard an unsaved session start.",
      detail: undefined,
    });
    expect(notice?.actions.map(({ label }) => label)).toEqual([
      "Discard unsaved starts and reload",
    ]);
    expect(notice?.actions[0]?.primary).toBe(true);
    expect(discardAndReload).not.toHaveBeenCalled();
    notice?.actions[0]?.run();
    expect(discardAndReload).toHaveBeenCalledOnce();
    expect(retry).not.toHaveBeenCalled();
  });

  it.each([
    "Device setup was still in progress at the last check. Your message hasn’t been sent. Retry checks setup first.",
    "OpenClaw couldn’t confirm whether device setup finished. Your message hasn’t been sent. Retry checks setup first.",
  ])("does not present an unresolved startup as a confirmed failure: %s", (error) => {
    const { notices } = showNotices({ placementStartup: failedStartup({ error }) });
    const notice = notices.conversation()?.placementFailure;
    expect(notice?.title).toContain("Session setup needs attention.");
    expect(notice?.detail).toBe(error);
  });

  it.each([true, false])("keeps startup Retry owned by retryable=%s", (retryable) => {
    const retry = vi.fn();
    const { notices } = showNotices({
      placementStartup: failedStartup({
        error: "⚠️ Provisioning failed\n  Final diagnostic line  ",
        retryable,
      }),
      onRetrySessionPlacementStartup: retry,
    });
    const notice = notices.conversation()?.placementFailure;
    expect(notice?.detail).toBe(" Provisioning failed\n  Final diagnostic line  ");
    expect(notice?.copyText).toBe("⚠️ Provisioning failed\n  Final diagnostic line  ");
    expect(retry).not.toHaveBeenCalled();
    expect(notice?.actions.map(({ label }) => label)).toEqual(retryable ? ["Retry"] : []);
    notice?.actions[0]?.run();
    expect(retry).toHaveBeenCalledTimes(retryable ? 1 : 0);
  });

  const initialTurn = {
    id: "initial",
    sendRunId: "initial",
    text: "original prompt",
    createdAt: 1,
    sendAttempts: 1,
    sendState: "failed" as const,
  };
  const recorded = {
    role: "user",
    content: "original prompt",
    __openclaw: { idempotencyKey: "initial:user" },
  };

  it("keeps Retry and Discard reachable when history has the rejected first message", () => {
    const retry = vi.fn();
    const discard = vi.fn();
    const startup = {
      placementStartup: failedStartup({ retryable: true, initialTurn }),
      onRetrySessionPlacementStartup: retry,
      onDiscardSessionPlacementStartup: discard,
    };
    const { notices, show } = showNotices({ ...startup, messages: [recorded] });
    const actions = () => notices.conversation()?.placementFailure?.actions ?? [];
    expect(actions().map(({ label }) => label)).toEqual(["Retry", "Discard"]);
    actions()[0]?.run();
    expect(retry).toHaveBeenCalledOnce();
    expect(discard).not.toHaveBeenCalled();
    actions()[1]?.run();
    expect(discard).toHaveBeenCalledOnce();
    // The queued message in the transcript has them otherwise.
    show(startup);
    expect(actions()).toEqual([]);
  });

  it.each([
    { connected: false, inHistory: false, shown: false },
    { connected: false, inHistory: true, shown: true },
    { connected: true, inHistory: true, shown: false },
  ])("says that a recorded first message waits for the connection (%o)", (sample) => {
    const discard = vi.fn();
    const { notices } = showNotices({
      connected: sample.connected,
      messages: sample.inHistory ? [recorded] : [],
      placementStartup: {
        sessionKey: "main",
        phase: sample.connected ? "sending" : "reconnecting",
        startedAt: 1,
        initialTurn: {
          ...initialTurn,
          sendState: sample.connected ? "sending" : "waiting-reconnect",
        },
      },
      onDiscardSessionPlacementStartup: discard,
    });
    const { reconnecting } = notices.composer();
    expect(Boolean(reconnecting)).toBe(sample.shown);
    if (sample.shown) {
      expect(reconnecting?.status).toEqual({
        id: "initial",
        state: "waiting-reconnect",
        error: undefined,
      });
      expect(reconnecting?.actions.queuedMessageAction).toMatchObject({ id: "initial" });
      expect(reconnecting?.actions.queuedMessageAction?.onAction).toBeUndefined();
      reconnecting?.actions.queuedMessageAction?.onDiscard?.();
      expect(discard).toHaveBeenCalledOnce();
    }
  });
});

describe("files that the cloud and this computer both changed", () => {
  const conflict = {
    paths: [1, 2, 3, 4, 5, 6].map((n) => (n === 1 ? "src/[path]-1.ts" : `src/path-${n}.ts`)),
    stagedResultRef: "refs/openclaw/worker-results/claim-123",
    totalCount: 9,
  };

  it("bounds the paths and gives quoted commands", () => {
    const onDismissWorkspaceConflict = vi.fn();
    const { notices } = showNotices({ workspaceConflict: conflict, onDismissWorkspaceConflict });
    const notice = notices.conversation()?.workspaceConflict;
    expect(notice?.title).toContain("9 cloud workspace conflicts");
    expect(notice?.paths).toHaveLength(5);
    expect(notice?.more).toBe("+4 more paths");
    expect(notice?.stagedResultRef).toBe(conflict.stagedResultRef);
    expect(notice?.commands).toEqual({
      inspect: "git show 'refs/openclaw/worker-results/claim-123:src/[path]-1.ts'",
      takeCloud:
        "git checkout 'refs/openclaw/worker-results/claim-123' -- ':(top,literal)src/[path]-1.ts'",
    });
    expect(notice?.paths[1]?.commands?.takeCloud).toBe(
      "git checkout 'refs/openclaw/worker-results/claim-123' -- ':(top,literal)src/path-2.ts'",
    );
    notice?.onDismiss?.();
    expect(onDismissWorkspaceConflict).toHaveBeenCalledOnce();
  });

  it("quotes names that a shell would read as commands", () => {
    const { notices } = showNotices({
      workspaceConflict: { ...conflict, paths: ["it's $(rm -rf ~).ts"], totalCount: 1 },
    });
    expect(notices.conversation()?.workspaceConflict?.commands?.inspect).toBe(
      "git show 'refs/openclaw/worker-results/claim-123:it'\\''s $(rm -rf ~).ts'",
    );
  });

  it("shows paths with terminal controls, without commands for them", () => {
    const path = "src/\u0085unsafe.ts";
    const unsafe = workspaceResultConflictFromTranscript({
      role: "custom",
      customType: "cloud-workspace-conflict",
      details: { paths: [path], stagedResultRef: "refs/openclaw/worker-results/claim-unsafe" },
    });
    expect(unsafe).toBeDefined();
    const { notices } = showNotices({ workspaceConflict: unsafe });
    expect(notices.conversation()?.workspaceConflict).toMatchObject({
      paths: [{ path: workspaceConflictPathForDisplay(path), commands: undefined }],
      commands: undefined,
    });
  });
});

describe("the reason why the user cannot write", () => {
  const banner = {
    kind: "conversation" as const,
    text: "This session is archived.",
    actionLabel: "Unarchive",
    busyLabel: "Unarchiving…",
    onAction: vi.fn(),
  };

  it("shows it in the conversation unless it is hidden or belongs elsewhere", () => {
    const { notices, show } = showNotices({ disabledBanner: banner });
    expect(notices.conversation()?.banner).toMatchObject({
      text: banner.text,
      action: { label: "Unarchive", disabled: false },
    });
    show({ disabledBanner: { ...banner, presentation: "hidden" } });
    expect(notices.conversation()).toBeUndefined();
    show({ disabledBanner: { ...banner, kind: "above-composer" } });
    expect(notices.conversation()).toBeUndefined();
  });

  it.each([
    [{}, { label: "Unarchive", disabled: false, pending: false }, 1],
    [{ busy: true }, { label: "Unarchiving…", disabled: true, pending: false }, 0],
    [{ disabledReason: "Read only" }, { disabled: true, title: "Read only" }, 0],
    [{ actionPending: true, busy: true }, { disabled: false, pending: true }, 0],
  ])("runs its action only when that is possible (%o)", (state, shown, runs) => {
    const onAction = vi.fn();
    const { action } = bannerNotice({ ...banner, ...state, onAction });
    expect(action).toMatchObject(shown);
    action?.run();
    expect(onAction).toHaveBeenCalledTimes(runs);
  });
});

describe("other notices of a conversation", () => {
  it("shows why saved messages could not be read", () => {
    const { notices, pending } = showNotices({}, "Couldn’t load saved messages.");
    expect(notices.conversation()?.pendingInputError).toBe("Couldn’t load saved messages.");
    pending.set(undefined);
    expect(notices.conversation()).toBeUndefined();
  });

  it("shows the review of a provider only while the session has one", () => {
    type Review = NonNullable<ChatNoticeProps["readProviderReview"]>;
    const view = signal<ReturnType<Review["view"]>>({
      review: { id: "review-1", runId: "run-1", canContinue: true },
      title: "Paused",
      body: "The provider paused this session.",
      hasFindings: false,
      canContinue: true,
      available: true,
      canWrite: true,
      open: false,
      pending: false,
      refreshing: false,
      submitted: false,
      error: null,
    });
    const nothing = async () => {};
    const readProviderReview: Review = {
      view,
      open: () => {},
      close: () => {},
      acknowledge: nothing,
      refresh: nothing,
      reset: nothing,
    };
    const { notices } = showNotices({ readProviderReview });
    expect(notices.conversation()?.providerReview).toBe(readProviderReview);
    view.update((current) => ({ ...current, review: undefined }));
    expect(notices.conversation()).toBeUndefined();
  });

  it("shows an approval that another participant must give until it expires", () => {
    vi.useFakeTimers();
    const { notices } = showNotices({
      participantApproval: {
        approvalId: "approval-1",
        runId: "run-1",
        participantId: "ada",
        expiresAtMs: Date.now() + 1_000,
      },
    });
    expect(notices.composer().participantApproval).toBeTruthy();
    vi.advanceTimersByTime(1_001);
    expect(notices.composer().participantApproval).toBeUndefined();
  });

  it("follows the welcome of a guest and tries it again", () => {
    const listeners = new Set<() => void>();
    const retry = vi.fn();
    type Welcome = NonNullable<ChatNoticeProps["guestWelcome"]>;
    let presentation: Welcome["presentation"] = { kind: "pending" };
    const guestWelcome: Welcome = {
      get presentation() {
        return presentation;
      },
      retry,
      start: () => () => {},
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => void listeners.delete(listener);
      },
    };
    const { notices, show } = showNotices({ guestWelcome });
    expect(notices.composer().guestWelcome).toMatchObject({ role: "status", busy: true });
    presentation = { kind: "failed", message: "Offline" };
    listeners.forEach((notify) => notify());
    const failed = notices.composer().guestWelcome;
    expect(failed).toMatchObject({ role: "alert", tooltip: "Offline" });
    expect(failed?.text).toContain("Offline");
    failed?.action?.run();
    expect(retry).toHaveBeenCalledOnce();
    show({});
    expect(notices.composer().guestWelcome).toBeUndefined();
    expect(listeners.size).toBe(0);
  });
});
