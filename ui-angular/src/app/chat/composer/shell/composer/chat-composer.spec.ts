import { TestBed } from "@angular/core/testing";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { QuestionPanelProps } from "@ui/pages/chat/components/chat-question-types.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queued, type ComposerFixtureOptions } from "../testing/composer-fixture";
import { prepareJsdomForComposer, renderComposer } from "../testing/composer-page";
import type { ComposerViewProps } from "./composer-view-props";

prepareJsdomForComposer();
registerEnglishCatalog(registerChatComposerEnglish);

type Props = Partial<ComposerViewProps>;
const activeRun = (props: Props = {}): Props => ({ canAbort: true, onAbort: vi.fn(), ...props });

const kindOf = (button: HTMLElement) =>
  [...button.classList].find((name) => name.startsWith("chat-send-btn--"));

describe("the send button of a composer", () => {
  it.each([
    { name: "without send permission", draft: "local draft", canCompose: true, canSend: false },
    { name: "offline text", draft: "queue this", connected: false, allowed: true },
    { name: "offline Stop", draft: "/stop", connected: false, allowed: true },
    { name: "normalized offline Stop", draft: " /STOP ", connected: false, allowed: true },
    { name: "offline status", draft: "/status", connected: false },
    { name: "offline approval", draft: "/approve", connected: false },
    { name: "offline Stop arguments", draft: "/stop later", connected: false },
    {
      name: "after history failed",
      draft: "/compact",
      submitDisabledReason: "History failed. Retry to load the conversation.",
      submitPending: false,
    },
  ])("gates submission $name", async ({ name: _name, allowed = false, draft, ...props }) => {
    const onSend = vi.fn();
    const page = await renderComposer({ draft, props: { ...props, onSend } });
    const send = page.primary();
    expect(send.disabled).toBe(!allowed);
    if (props.submitDisabledReason) {
      expect(send.getAttribute("aria-label")).toBe(props.submitDisabledReason);
      expect(send.getAttribute("aria-busy")).toBe("false");
      expect(send.querySelector("app-spinner")).toBeNull();
    } else {
      expect(page.textarea().disabled).toBe(false);
    }
    send.click();
    expect(page.press("Enter").defaultPrevented).toBe(allowed);
    expect(onSend).toHaveBeenCalledTimes(allowed ? 2 : 0);
    expect(page.textarea().value).toBe(draft);
  });

  it.each(["unchanged", "edited"])(
    "handles queued Enter when the draft is %s before readiness",
    async (state) => {
      const onSend = vi.fn();
      const page = await renderComposer({
        draft: "Ship it",
        props: {
          canCompose: true,
          canSend: false,
          submitPending: true,
          submitDisabledReason: "Loading conversation…",
          onSend,
        },
      });
      const waits = () => page.query(".agent-chat__input--submit-queued");
      expect(page.press("Enter").defaultPrevented).toBe(true);
      await page.settle();
      expect(waits()).not.toBeNull();
      expect(onSend).not.toHaveBeenCalled();
      expect(page.textarea().value).toBe("Ship it");
      if (state === "edited") {
        page.type("Second thought");
      }
      await page.patch({ canSend: true, submitPending: false, submitDisabledReason: null });
      expect(waits()).toBeNull();
      expect(onSend).toHaveBeenCalledTimes(state === "unchanged" ? 1 : 0);
    },
  );

  it("keeps Stop available with a pending attachment", async () => {
    const onAbort = vi.fn();
    const onTypingChange = vi.fn();
    const onSend = vi.fn();
    const page = await renderComposer({
      draft: "Keep this draft",
      pendingReads: 1,
      props: { canAbort: true, canCompose: true, onAbort, onTypingChange, onSend },
    });
    const stop = page.primary();
    expect(stop.disabled).toBe(false);
    expect(stop.getAttribute("aria-label")).toBe(t("chat.runControls.stop"));
    expect(page.all(".chat-desktop-primary-action")).toHaveLength(1);
    expect(page.all(".chat-send-btn--stop")).toHaveLength(1);
    stop.click();
    expect(onAbort).toHaveBeenCalledOnce();
    expect(onSend).not.toHaveBeenCalled();
    expect(onTypingChange).not.toHaveBeenCalled();
    expect(page.textarea().value).toBe("Keep this draft");
  });

  it("names the button after what it does during a run", async () => {
    const page = await renderComposer({
      draft: "Follow up",
      props: activeRun({ followUpMode: "steer", sendShortcut: "enter" }),
    });
    const { actions } = page.state.composer;
    expect(actions.send()).toMatchObject({
      label: t("chat.queue.steer"),
      tooltip: { alternate: { label: t("chat.runControls.queue") } },
    });
    expect(page.primary().getAttribute("aria-label")).toBe(t("chat.followUpModeSteer"));
    const unavailable: [Props, string][] = [
      [{ sendShortcut: "modifier-enter", followUpMode: "queue" }, "chat.runControls.queue"],
      [{ followUpMode: "interrupt" }, "chat.runControls.send"],
      [{ connected: false, followUpMode: "queue" }, "chat.runControls.queue"],
      [{ canSteerNow: false, followUpMode: "queue" }, "chat.runControls.queue"],
      [{ suggestionComposer: true }, "chat.sessionSuggestions.suggest"],
      [{ canAbort: false, onAbort: undefined }, "chat.runControls.send"],
    ];
    for (const [props, label] of unavailable) {
      const other = await renderComposer({
        draft: "Follow up",
        props: activeRun({ followUpMode: "steer", sendShortcut: "enter", ...props }),
      });
      const send = other.state.composer.actions.send();
      expect(send.label).toBe(t(label));
      expect("alternate" in send.tooltip ? send.tooltip.alternate : undefined).toBeUndefined();
    }
  });

  it("offers Send and dictation for a draft of attachments", async () => {
    const onSend = vi.fn();
    const onToggleRealtimeTalk = vi.fn();
    const page = await renderComposer({
      attachments: [{ id: "image-1", mimeType: "image/png", fileName: "proof.png" }],
      props: { onSend, onToggleRealtimeTalk },
    });
    page.primary().click();
    expect(onSend).toHaveBeenCalledOnce();
    expect(onToggleRealtimeTalk).not.toHaveBeenCalled();
    expect(page.query(".chat-send-btn--voice")).not.toBeNull();
  });
});

describe("voice in a composer", () => {
  it("toggles Talk separately from dictation without submitting a message", async () => {
    const onSend = vi.fn();
    const onToggleRealtimeTalk = vi.fn();
    const page = await renderComposer({ props: { onSend, onToggleRealtimeTalk } });
    page.button(t("chat.composer.realtimeTalkCapability")).click();
    expect(onToggleRealtimeTalk).toHaveBeenCalledTimes(1);
    expect(onSend).not.toHaveBeenCalled();
    await page.patch({ realtimeTalkActive: true });
    expect(page.button(t("chat.composer.dictationCapability")).disabled).toBe(true);
    page.button(t("chat.composer.stopVoiceInput")).click();
    expect(onToggleRealtimeTalk).toHaveBeenCalledTimes(2);
  });

  it("keeps Stop in the place of the idle Talk button during a run", async () => {
    const page = await renderComposer({ props: activeRun({ onToggleRealtimeTalk: vi.fn() }) });
    expect(kindOf(page.primary())).toBe("chat-send-btn--stop");
    expect(page.query(".chat-send-btn--talk-idle")).toBeNull();
  });

  it("holds Talk during the first history while preserving the draft and dictation", async () => {
    const page = await renderComposer({
      props: { onToggleRealtimeTalk: vi.fn(), submitDisabledReason: "Loading" },
    });
    expect(page.query(".chat-send-btn--talk-idle")).toBeNull();
    expect(page.primary().disabled).toBe(true);
    expect(page.button(t("chat.composer.dictationCapability")).disabled).toBe(false);
    expect(page.textarea().disabled).toBe(false);
  });

  it("disables live voice offline", async () => {
    const page = await renderComposer({
      props: { connected: false, onToggleRealtimeTalk: vi.fn() },
    });
    expect(page.button(t("chat.composer.dictationCapability")).disabled).toBe(true);
  });

  it("finishes locked dictation before submitting the complete draft with history held", async () => {
    const finished = Promise.withResolvers<boolean>();
    const page = await renderComposer({
      draft: "Typed beginning",
      dictation: { active: true, locksComposer: true, recordingAudio: true },
      finishDictation: () => finished.promise,
      props: { onToggleRealtimeTalk: vi.fn(), submitDisabledReason: "Loading conversation…" },
    });
    page.press("Enter");
    expect(page.state.sent()).toEqual([]);
    const send = page.primary();
    expect(send.disabled).toBe(false);
    send.click();
    expect(page.state.dictationCalls).toEqual(["finishForSend"]);
    expect(page.state.sent()).toEqual([]);

    page.state.dictation.update((state) => ({ ...state, active: false, locksComposer: false }));
    page.state.draft.set("Typed beginning dictated ending");
    TestBed.tick();
    finished.resolve(true);
    await page.settle();
    expect(page.state.sent()).toEqual(["Typed beginning dictated ending"]);
  });

  it("keeps Stop and Send mounted but aria-disabled while dictation finalizes", async () => {
    const page = await renderComposer({
      draft: "Typed",
      dictation: { active: true, locksComposer: true, finalizing: true },
      props: { onToggleRealtimeTalk: vi.fn() },
    });
    for (const kind of ["dictating", "dictation-commit"]) {
      const action = page.get<HTMLButtonElement>(`.chat-send-btn--${kind}`);
      expect(action.disabled).toBe(false);
      expect(action.getAttribute("aria-disabled")).toBe("true");
    }
  });

  it("says what a connecting Talk waits for, in a visible status", async () => {
    const page = await renderComposer({
      props: {
        realtimeTalkActive: true,
        realtimeTalkStatus: "connecting",
        realtimeTalkDetail: "Allow the microphone",
        onToggleRealtimeTalk: vi.fn(),
      },
    });
    const status = page.get(".agent-chat__talk-status");
    expect(status.textContent).toContain("Allow the microphone");
    expect(status.closest(".sr-only")).toBeNull();
    expect(page.button(t("chat.composer.stopVoiceInput")).disabled).toBe(false);
  });
});

describe("what a composer says above the text", () => {
  it.each([
    ["read-only", "This session is read-only.", false],
    ["placement", "Preparing workspace…", true],
  ] as const)("shows the %s reason beside a disabled draft", async (_name, reason, busy) => {
    const page = await renderComposer({
      draft: "Keep this draft",
      props: {
        canSend: false,
        disabledReason: reason,
        ...(busy ? { disabledReasonTone: "info", disabledReasonBusy: true } : { offline: true }),
      },
    });
    const field = page.textarea();
    expect(field.disabled).toBe(true);
    expect(page.query(`button[aria-label="${t("chat.composer.dismissVoiceInputError")}"]`)).toBe(
      null,
    );
    const band = page.get(".agent-chat__composer-status-band");
    expect(band.textContent).toContain(reason);
    expect(field.getAttribute("aria-describedby")?.split(" ")).toContain(band.id);
    expect(page.get(".agent-chat__input").getAttribute("aria-busy")).toBe(String(busy));
    expect(band.querySelector("app-spinner") !== null).toBe(busy);
    expect(page.query(".agent-chat__disabled-banner")).toBeNull();
  });

  it("goes to what the reason names", async () => {
    const onNavigate = vi.fn();
    const page = await renderComposer({
      props: {
        disabledReason: "No model is connected.",
        disabledReasonAction: { label: "Set up a model", href: "/settings", onNavigate },
      },
    });
    const link = page.get<HTMLAnchorElement>(".agent-chat__composer-status-band a");
    expect(link.getAttribute("href")).toBe("/settings");
    expect(page.pointer(link, "click").defaultPrevented).toBe(true);
    expect(onNavigate).toHaveBeenCalledOnce();
  });

  it("dismisses the failure of a dictation without changing the draft", async () => {
    const page = await renderComposer({
      draft: "Keep me",
      dictation: { error: "The microphone is busy." },
    });
    expect(page.get('[role="alert"]').textContent).toContain("The microphone is busy.");
    await page.click(page.button(t("chat.composer.dismissVoiceInputError")));
    expect(page.query(".agent-chat__composer-status")).toBeNull();
    expect(page.textarea().value).toBe("Keep me");
  });

  it("shows a more urgent reason in the same line until it is over", async () => {
    const page = await renderComposer({ dictation: { error: "The microphone is busy." } });
    const alert = () => page.get('.agent-chat__composer-status [role="alert"]');
    const line = alert();
    const pending = t("chat.queue.connectionPending");
    await page.patch({ disabledReason: pending, disabledReasonExpandable: true });
    expect(alert()).toBe(line);
    expect(page.text(line)).toBe(pending);
    expect(line.classList.contains("agent-chat__composer-status-band--wrap")).toBe(false);
    expect(line.querySelector("button")).toBeNull();
    await page.patch({ disabledReason: null });
    expect(alert()).toBe(line);
    expect(page.text(line)).toContain("The microphone is busy.");
    const dismiss = page.button(t("chat.composer.dismissVoiceInputError"));
    dismiss.focus();
    await page.patch({ sending: true });
    expect(document.activeElement).toBe(dismiss);
  });

  it("keeps the loss of the microphone visible while Talk listens", async () => {
    const onDismissRealtimeTalkInputNotice = vi.fn();
    const notice = "Microphone input recovered; repeat the last part";
    const page = await renderComposer({
      props: {
        onToggleRealtimeTalk: vi.fn(),
        realtimeTalkActive: true,
        realtimeTalkStatus: "listening",
        realtimeTalkInputNotice: notice,
        onDismissRealtimeTalkInputNotice,
      },
    });
    const line = page
      .all('.chat-footer__context [role="status"]')
      .find((node) => node.textContent?.includes(notice));
    expect(line).toBeDefined();
    expect(line!.closest(".sr-only")).toBeNull();
    await page.click(page.button(t("chat.composer.dismissVoiceInputError")));
    expect(onDismissRealtimeTalkInputNotice).toHaveBeenCalledOnce();
  });

  it("offers recovered dictation in place of the message that the connection was lost", async () => {
    const page = await renderComposer({
      draft: "A typed draft",
      dictation: {
        error: t("chat.composer.dictationDisconnected"),
        recoveredInsertOffered: true,
        canInsertRecovered: true,
      },
    });
    expect(page.root.textContent).toContain(t("chat.composer.dictationRecovered"));
    expect(page.root.textContent).not.toContain(t("chat.composer.dictationDisconnected"));
    page.textarea().focus();
    const insert = page.button(t("chat.composer.dictationInsertRecovered"));
    expect(page.pointer(insert, "mousedown").defaultPrevented).toBe(true);
    insert.click();
    page.button(t("common.dismiss")).click();
    expect(page.state.dictationCalls).toEqual(["insertRecovered", "dismissRecovered"]);
    expect(page.textarea().value).toBe("A typed draft");
    page.state.dictation.update((state) => ({ ...state, canInsertRecovered: false }));
    await page.settle();
    expect(page.button(t("chat.composer.dictationInsertRecovered")).disabled).toBe(true);
  });

  it("tells a screen reader how the run goes, and warns about a model that goes on", async () => {
    const page = await renderComposer({ props: { runActive: true } });
    const announced = () => page.text(page.query(".agent-chat__run-status-announcement"));
    expect(announced()).toBe(t("chat.composer.working", { name: "Molty" }));
    await page.patch({ stream: "Hello" });
    expect(announced()).toBe(t("chat.composer.responding", { name: "Molty" }));
    await page.patch({ waitingApproval: true });
    expect(announced()).toBe(t("chat.waitingForApproval"));
    const runStatus = { runId: "run", sessionKey: "agent:main:main", occurredAt: 1 };
    await page.patch({
      stream: null,
      runActive: false,
      waitingApproval: false,
      runStatus: { ...runStatus, phase: "done" },
    });
    expect(announced()).toBe(t("chat.composer.runDone"));
    await page.patch({
      runStatus: { ...runStatus, phase: "interrupted", localModelMayStillBeFinishing: true },
    });
    expect(announced()).toBe("");
    expect(page.text(page.query(".agent-chat__cancellation-notice"))).toBe(
      t("chat.composer.localCancellationCaveat"),
    );
  });
});

describe("a question above a composer", () => {
  const question = (sessionKey: string): QuestionPanelProps => ({
    model: {
      requestKey: "format",
      title: "Question",
      questions: [
        {
          questionId: "format",
          header: "",
          question: "Which format?",
          options: [{ label: "Short" }],
        },
      ],
      sessionKey,
      collapsed: false,
      autoFocus: false,
      disabled: false,
      drafts: new Map(),
    },
    onChange: vi.fn(),
    onCollapsedChange: vi.fn(),
    onSubmit: vi.fn(),
    onSkip: vi.fn(),
    onDismissError: vi.fn(),
  });

  it("leaves the draft and the focus alone, and hides the progress while it is open", async () => {
    const page = await renderComposer({ draft: "Half a sentence" });
    const field = page.textarea();
    field.focus();
    expect(page.state.composer.progressShown()).toBe(true);
    page.state.question.set(question(page.state.props().sessionKey));
    await page.settle();
    expect(page.text(page.get(".chat-footer__context"))).toContain("Which format?");
    expect(page.textarea()).toBe(field);
    expect(field.value).toBe("Half a sentence");
    expect(document.activeElement).toBe(field);
    expect(page.state.composer.progressShown()).toBe(false);
    page.primary().click();
    expect(page.state.sent()).toEqual(["Half a sentence"]);
    page.state.question.set(null);
    await page.settle();
    expect(page.state.composer.progressShown()).toBe(true);
    expect(page.textarea()).toBe(field);
  });
});

describe("what stands in the place of the text", () => {
  const banner = (options: Props): ComposerFixtureOptions => ({
    props: { canSend: false, ...options },
  });

  it("replaces the composer with the archived-session notice", async () => {
    const onAction = vi.fn();
    const onAbort = vi.fn();
    const page = await renderComposer(
      banner({
        canAbort: true,
        onAbort,
        disabledBanner: {
          kind: "composer-replacement",
          text: "This session is archived.",
          actionLabel: "Unarchive",
          onAction,
        },
      }),
    );
    expect(page.text(page.query(".agent-chat__disabled-banner"))).toContain(
      "This session is archived.",
    );
    expect(page.query(".agent-chat__input, textarea")).toBeNull();
    page.button("Unarchive").click();
    expect(onAction).toHaveBeenCalledOnce();
    page.button(t("chat.runControls.stop")).click();
    expect(onAbort).toHaveBeenCalledOnce();
  });

  it("shows a hidden replacement as nothing, and guidance beside the text", async () => {
    const hidden = await renderComposer(
      banner({
        disabledBanner: { kind: "composer-replacement", presentation: "hidden", text: "Gone" },
      }),
    );
    expect(hidden.query(".agent-chat__input, .agent-chat__disabled-banner")).toBeNull();
    const guided = await renderComposer({
      props: { disabledBanner: { kind: "above-composer", text: "Only you can see this." } },
    });
    expect(guided.text(guided.query(".agent-chat__disabled-banner"))).toBe(
      "Only you can see this.",
    );
    expect(guided.query("textarea")).not.toBeNull();
  });

  it("says that the workspace was removed, and lets a new member be welcomed first", async () => {
    const selectedSession = {
      key: "agent:main:main",
      kind: "direct",
      updatedAt: 1,
      worktreeState: "unavailable",
    } satisfies ComposerViewProps["selectedSession"];
    const removed = await renderComposer({ props: { selectedSession } });
    expect(removed.text(removed.query(".agent-chat__workspace-removed"))).toBe(
      t("chat.composer.workspaceUnavailableDetail"),
    );
    const welcome = await renderComposer({ memberWelcome: true, props: { selectedSession } });
    expect(welcome.query(".agent-chat__workspace-removed, textarea")).toBeNull();
  });

  it("gives the text back unchanged after a banner replaced it", async () => {
    const page = await renderComposer({ draft: "Kept" });
    const field = page.textarea();
    await page.patch({ disabledBanner: { kind: "composer-replacement", text: "Archived" } });
    expect(field.isConnected).toBe(false);
    await page.patch({ disabledBanner: undefined });
    expect(page.textarea()).not.toBe(field);
    expect(page.textarea().value).toBe("Kept");
  });
});

describe("the empty parts of a composer", () => {
  it("give the focus to the text, and the buttons keep it there", async () => {
    const page = await renderComposer({ draft: "Send this" });
    const box = page.get(".agent-chat__input");
    box.click();
    expect(document.activeElement).toBe(page.textarea());
    expect(page.pointer(page.primary(), "mousedown").defaultPrevented).toBe(true);
    page.primary().click();
    expect(page.state.sent()).toEqual(["Send this"]);
    expect(document.activeElement).toBe(page.textarea());
    await page.settle();
    expect(page.textarea().value).toBe("");
  });

  it("does not leave a composition stuck after a pointer sent it", async () => {
    const page = await renderComposer({ draft: "構成中" });
    const field = page.textarea();
    field.focus();
    field.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    page.pointer(page.primary(), "mousedown");
    page.primary().click();
    await page.settle();
    page.type("next");
    await page.settle();
    page.press("Enter");
    expect(page.state.sent()).toEqual(["構成中", "next"]);
  });
});

describe("messages that wait", () => {
  it("steers and removes only while the user may act", async () => {
    const onQueueSteer = vi.fn();
    const page = await renderComposer({
      props: activeRun({
        onQueueSteer,
        pausedQueueIds: new Set(["queued-1", "waiting-idle-1"]),
        queue: [
          queued("queued-1"),
          queued("pending-1", { createdAt: 2, pendingRunId: "run-1" }),
          queued("local-1", { text: "/status", createdAt: 3, localCommandName: "status" }),
          queued("waiting-idle-1", { createdAt: 4, sendState: "waiting-idle" }),
        ],
      }),
    });
    page.press("Enter");
    expect(onQueueSteer).not.toHaveBeenCalled();
    const steer = page
      .all(".chat-queue__item .chat-queue__action")
      .filter((button) => button.textContent?.includes(t("chat.queue.steer")));
    expect(steer).toHaveLength(2);
    steer.forEach((button) => button.click());
    expect(onQueueSteer.mock.calls).toEqual([["queued-1"], ["waiting-idle-1"]]);
    await page.patch({ submitDisabledReason: "Loading history" });
    expect(page.query(".chat-queue__item")).not.toBeNull();
    expect(page.query(".chat-queue__item .chat-queue__action")).toBeNull();
  });
});
