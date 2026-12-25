import { GatewayProtocolRequestError } from "@openclaw/gateway-client/browser";
import type { SystemAgentChatQuestion, SystemAgentChatResult } from "@openclaw/gateway-protocol";
import { createDeferredCore } from "@openclaw-src/shared/deferred.ts";
import type { CustodianAlert } from "@ui/components/custodian-alert-contract.ts";
import { custodianAlertStore } from "@ui/pages/custodian/custodian-alert-store.ts";
import { CustodianSessionStore } from "@ui/pages/custodian/custodian-session-store.ts";
import {
  createPluginHelpRequest,
  publishPluginHelpContext,
} from "@ui/pages/custodian/plugin-help.ts";
import { QUICK_ACTIONS_QUESTION } from "@ui/test-helpers/custodian-quick-actions.ts";
import { suspendingGatewayError as unavailable } from "@ui/test-helpers/gateway-errors.test-support.ts";
import { afterEach, describe, expect, it, vi, type Mock } from "vitest";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import {
  chatReply,
  composer,
  createCustodianContext,
  latestCard,
  latestWizard,
  mountSurface,
  visibleText,
} from "./testing/custodian-fixture";

const secret = "test-token-placeholder";

function mount(
  request: Mock,
  options: Parameters<typeof mountSurface>[1] & { methods?: string[] } = {},
) {
  const harness = createCustodianContext(request, options.methods);
  return { ...harness, ...mountSurface(harness.context, options) };
}

type Mounted = ReturnType<typeof mount>;
const messageOf = (request: Mock, call: number) => request.mock.calls[call]?.[1];
const ready = ({ store }: Mounted) => waitForSettled(() => expect(store().canSend).toBe(true));

const operationQuestion = (question: string): SystemAgentChatQuestion => ({
  id: "operation-approval",
  header: "Apply change",
  question,
  options: [
    { label: "Yes", reply: "yes" },
    { label: "No", reply: "no" },
  ],
  isOther: true,
});

afterEach(() => {
  custodianAlertStore.dismiss();
  vi.restoreAllMocks();
});

describe("Questions", () => {
  it("shows a complete operation question outside the message and sends consent once", async () => {
    const text = `Apply this operation: set config messages.responsePrefix to ${"A".repeat(17_000)}<details>TAIL?`;
    const explanation = "<details><summary>Model explanation</summary>Hidden model text";
    const request = vi.fn(async () =>
      chatReply(`${explanation}\n\n${text}`, { question: operationQuestion(text) }),
    );
    const mounted = mount(request);
    await ready(mounted);
    const card = latestCard(mounted.surface)!;
    expect(card.question).toBe(text);
    const [entry] = mounted.surface.entries();
    expect(entry?.group?.messages[0]?.message).toEqual({ role: "assistant", content: explanation });
    card.select("No");
    card.select("No");
    await waitForSettled(() => expect(request).toHaveBeenCalledTimes(2));
    expect(messageOf(request, 1)).toMatchObject({ message: "no" });
    await ready(mounted);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("declines a skipped operation and keeps its card without controls", async () => {
    const question = operationQuestion("Apply this operation: set the time zone to UTC?");
    const request = vi
      .fn()
      .mockResolvedValueOnce(chatReply(question.question, { question }))
      .mockResolvedValue(chatReply("Cancelled."));
    const mounted = mount(request);
    await ready(mounted);
    expect(mounted.surface.entries()[0]?.group).toBeNull();
    latestCard(mounted.surface)!.skip();
    expect(mounted.view.focusComposer).toHaveBeenCalledWith({ preventScroll: true });
    await waitForSettled(() => expect(visibleText(mounted.surface)).toContain("Cancelled."));
    expect(messageOf(request, 1)).toMatchObject({ message: "no" });
    expect(latestCard(mounted.surface)).toMatchObject({
      question: question.question,
      disabled: true,
    });
  });

  it("leaves onboarding when the question says so", async () => {
    const welcome = createDeferredCore<{ sessionKey: string; agentId: string }>();
    const request = vi
      .fn()
      .mockResolvedValueOnce(
        chatReply("What would you like to do first?", {
          question: {
            id: "onboarding-next-step",
            header: "Next step",
            question: "What would you like to do first?",
            options: [{ label: "Talk to my agent" }, { label: "Connect a channel" }],
            isOther: true,
            skipAction: "exit",
          },
        }),
      )
      .mockReturnValueOnce(welcome.promise);
    const mounted = mount(request, { onboarding: true });
    await waitForSettled(() => expect(latestCard(mounted.surface)).not.toBeNull());
    const { skip } = latestCard(mounted.surface)!;
    skip();
    skip();
    welcome.resolve({ sessionKey: "agent:main:dashboard:welcome", agentId: "main" });
    await waitForSettled(() => expect(mounted.context.navigate).toHaveBeenCalledOnce());
    expect(mounted.context.navigate).toHaveBeenCalledWith("chat", {
      pathname: "/chat/main/dashboard/welcome",
      search: "?__openclawComposerFocus=1",
    });
    expect(mounted.view.focusComposer).not.toHaveBeenCalled();
    expect(request.mock.calls.map(([method]) => method)).toEqual([
      "openclaw.chat",
      "openclaw.setup.welcome",
    ]);
  });

  it("keeps a literal marker of the model beside a question", async () => {
    const request = vi.fn().mockResolvedValue(
      chatReply("NO_REPLY", {
        question: {
          id: "channel",
          header: "Channel",
          question: "Which channel?",
          options: [{ label: "WhatsApp" }, { label: "Telegram" }],
        },
      }),
    );
    const mounted = mount(request);
    await ready(mounted);
    expect(visibleText(mounted.surface)).toBe("NO_REPLY\nWhich channel?");
  });

  it("keeps an unanswered question across a reconnect of the same client", async () => {
    const request = vi.fn(async (method: string) =>
      method === "openclaw.chat.history"
        ? { turns: [{ role: "assistant", text: "Earlier row", at: 1 }] }
        : chatReply("Choose the next step.", {
            question: {
              id: "reconnect-choice",
              header: "Next step",
              question: "What should happen next?",
              options: [{ label: "Continue" }, { label: "Pause" }],
              isOther: false,
            },
          }),
    );
    const mounted = mount(request, { methods: ["openclaw.chat", "openclaw.chat.history"] });
    await ready(mounted);
    expect(latestCard(mounted.surface)?.disabled).toBe(false);
    expect(mounted.surface.entries()[0]?.earlierDivider).toMatchObject({ label: "Earlier" });
    mounted.setGatewaySnapshot({ phase: "reconnecting" });
    expect(latestCard(mounted.surface)?.disabled).toBe(true);
    expect(composer(mounted.surface)?.disabled).toBe(true);
    mounted.setGatewaySnapshot({ phase: "connected" });
    expect(latestCard(mounted.surface)?.disabled).toBe(false);
    expect(request).toHaveBeenCalledTimes(2);
  });
});

describe("Wizard steps and secrets", () => {
  it("answers rich steps and never shows a sent secret", async () => {
    const step = (reply: string, value: SystemAgentChatResult["step"], sensitive = false) =>
      chatReply(reply, { wizardInputPending: true, sensitive, step: value });
    const request = vi
      .fn()
      .mockResolvedValueOnce(
        step("Choose a channel.", {
          id: "channel",
          type: "select",
          message: "Which channel?",
          options: ["Discord", "Twitch"].map((label) => ({ label, value: label.toLowerCase() })),
        }),
      )
      .mockResolvedValueOnce(
        step("Choose features.", {
          id: "features",
          type: "multiselect",
          title: "Features",
          message: "Which features?",
          options: ["Chat", "Moderation"].map((label) => ({ label, value: label.toLowerCase() })),
        }),
      )
      .mockResolvedValueOnce(
        step(
          "Enter the secret.",
          { id: "secret", type: "text", message: "Twitch client secret", sensitive: true },
          true,
        ),
      )
      .mockResolvedValueOnce(chatReply("Setup complete."));
    const mounted = mount(request);
    const { surface } = mounted;
    await ready(mounted);
    expect(composer(surface)).toBeNull();
    expect(latestWizard(surface)).toMatchObject({ label: "Which channel?", title: null });
    latestWizard(surface)!.answer("twitch");
    expect(latestWizard(surface)?.busy ?? true).toBe(true);
    await waitForSettled(() => expect(latestWizard(surface)?.step.id).toBe("features"));
    expect(messageOf(request, 1)).toMatchObject({
      wizardAnswer: { stepId: "channel", value: "twitch" },
    });
    expect(latestWizard(surface)).toMatchObject({ label: "Features", title: "Features" });
    latestWizard(surface)!.answer(["chat"]);
    await waitForSettled(() => expect(latestWizard(surface)?.step.id).toBe("secret"));
    expect(latestWizard(surface)).toMatchObject({
      inputId: "custodian-wizard-input-5",
      sensitiveRevealed: false,
      busy: false,
    });
    latestWizard(surface)!.toggleSensitiveVisibility();
    latestWizard(surface)!.change(secret);
    expect(latestWizard(surface)).toMatchObject({ sensitiveRevealed: true, value: secret });
    latestWizard(surface)!.answer(secret);
    await waitForSettled(() => expect(visibleText(surface)).toContain("Setup complete."));
    expect(messageOf(request, 3)).toMatchObject({
      wizardAnswer: { stepId: "secret", value: secret },
    });
    expect(messageOf(request, 3)).not.toHaveProperty("message");
    expect(visibleText(surface)).toMatch(/Twitch[^]*Chat[^]*Sensitive reply sent/u);
    expect(JSON.stringify(surface.entries())).not.toContain(secret);
    expect(composer(surface)).toMatchObject({ sensitive: false, value: "" });
  });

  it("masks a secret in the composer and keeps it out of the transcript after a failure", async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce(chatReply("Enter the token.", { sensitive: true }))
      .mockImplementationOnce((_method, _params, options?: { onSent?: () => void }) => {
        options?.onSent?.();
        return Promise.reject(new Error("Request failed"));
      });
    const mounted = mount(request);
    const { surface, store } = mounted;
    await ready(mounted);
    expect(composer(surface)).toMatchObject({
      sensitive: true,
      placeholder: expect.stringMatching(/\S/u),
      disabled: false,
      sendDisabled: true,
    });
    surface.setInput(` ${secret} `);
    expect(composer(surface)?.sendDisabled).toBe(false);
    surface.send();
    await waitForSettled(() => expect(surface.error()?.message).toContain("Request failed"));
    expect(messageOf(request, 1)?.message).toBe(` ${secret} `);
    expect(composer(surface)?.value).toBe("");
    expect(visibleText(surface)).toContain("Sensitive reply sent");
    expect(JSON.stringify([surface.entries(), store().messages])).not.toContain(secret);
    expect(window.location.href).not.toContain(secret);
    expect(JSON.stringify({ ...localStorage })).not.toContain(secret);
  });

  it("restores the ordinary draft after a cancelled secret", async () => {
    const question = {
      id: "credential",
      header: "Credential",
      question: "Choose authentication.",
      options: [{ label: "Enter credential", reply: "enter" }, { label: "Use environment" }],
    };
    const request = vi
      .fn()
      .mockResolvedValueOnce(chatReply("Ready.", { question }))
      .mockResolvedValueOnce(
        chatReply("Enter credential.", {
          sensitive: true,
          wizardInputPending: true,
          step: { id: "credential", type: "text", message: "Credential", sensitive: true },
        }),
      )
      .mockResolvedValue(chatReply("Ready again."));
    const mounted = mount(request);
    const { surface } = mounted;
    await ready(mounted);
    surface.setInput("Keep my ordinary question");
    latestCard(surface)!.select("Enter credential");
    await waitForSettled(() => expect(latestWizard(surface)?.value).toBeUndefined());
    await waitForSettled(() => expect(latestWizard(surface)?.cancel).toBeTypeOf("function"));
    latestWizard(surface)!.change(secret);
    latestWizard(surface)!.cancel!();
    await waitForSettled(() => expect(visibleText(surface)).toContain("Ready again."));
    expect(messageOf(request, 2)).toMatchObject({ wizardCancel: { stepId: "credential" } });
    expect(JSON.stringify(request.mock.calls)).not.toContain(secret);
    expect(composer(surface)).toMatchObject({
      sensitive: false,
      value: "Keep my ordinary question",
    });
  });

  it("offers no cancel that the gateway does not advertise", async () => {
    const request = vi.fn().mockResolvedValue(
      chatReply("Enter the token.", {
        sensitive: true,
        wizardInputPending: true,
        step: { id: "token", type: "text", message: "Token", sensitive: true },
      }),
    );
    const { context } = createCustodianContext(request, undefined, { capabilities: [] });
    const { surface } = mountSurface(context);
    await waitForSettled(() => expect(latestWizard(surface)).toMatchObject({ cancel: null }));
  });
});

describe("Composer", () => {
  it.each([false, true])(
    "sends with Enter but not during a composition (secret: %s)",
    async (sensitive) => {
      const request = vi.fn().mockResolvedValue(chatReply("Ready.", { sensitive }));
      const mounted = mount(request);
      const { surface } = mounted;
      await ready(mounted);
      surface.setInput("检查配置");
      const press = (init: KeyboardEventInit & { keyCode?: number }) => {
        const event = new KeyboardEvent("keydown", { cancelable: true, ...init });
        surface.keydown(event);
        return event;
      };
      press({ key: "Enter", keyCode: 229 });
      press({ key: "Enter", isComposing: true });
      press({ key: "a" });
      expect(press({ key: "Enter", shiftKey: true }).defaultPrevented).toBe(false);
      expect(request).toHaveBeenCalledOnce();
      expect(composer(surface)?.value).toBe("检查配置");
      expect(press({ key: "Enter" }).defaultPrevented).toBe(true);
      await waitForSettled(() => expect(request).toHaveBeenCalledTimes(2));
      expect(messageOf(request, 1)?.message).toBe("检查配置");
      expect(composer(surface)?.value).toBe("");
      await ready(mounted);
      press({ key: "Enter" });
      expect(request).toHaveBeenCalledTimes(2);
    },
  );

  it("keeps a message that was not sent and repeats only a failed welcome", async () => {
    const request = vi
      .fn()
      .mockRejectedValueOnce(new Error("temporary welcome failure"))
      .mockResolvedValueOnce(chatReply("Recovered welcome."))
      .mockRejectedValueOnce(
        new GatewayProtocolRequestError({ code: "UNAVAILABLE", message: "Temporary failure." }),
      )
      .mockResolvedValueOnce(chatReply("Still together."));
    const mounted = mount(request);
    const { surface, store } = mounted;
    await waitForSettled(() =>
      expect(surface.error()).toMatchObject({
        message: expect.stringContaining("temporary welcome failure"),
        startup: true,
        retry: expect.any(Function),
      }),
    );
    expect(composer(surface)?.sendDisabled).toBe(true);
    surface.error()!.retry!();
    await waitForSettled(() => expect(visibleText(surface)).toBe("Recovered welcome."));
    surface.setInput("first try");
    surface.send();
    await waitForSettled(() =>
      expect(surface.error()).toMatchObject({ startup: false, retry: null }),
    );
    expect(composer(surface)).toMatchObject({ value: "first try", sendDisabled: false });
    expect(store().messages.filter((message) => message.role === "user")).toHaveLength(0);
    surface.send();
    await waitForSettled(() => expect(visibleText(surface)).toContain("Still together."));
    expect(surface.error()).toBeNull();
  });
});

describe("Session", () => {
  it("connects once for its inputs and follows a changed intent and store", async () => {
    const request = vi.fn(async (_method: string, _params: { welcomeVariant?: string }) =>
      chatReply("Session ready."),
    );
    const mounted = mount(request, { onboarding: true });
    const { inputs, surface } = mounted;
    const first = mounted.store();
    const welcomes = () => request.mock.calls.map(([, params]) => params.welcomeVariant);
    await ready(mounted);
    expect(welcomes()).toEqual(["onboarding"]);

    const variants = new Set<string>();
    const stop = first.subscribe(() => variants.add(first.activeVariant));
    inputs.onboarding.set(false);
    inputs.newAgentIntent.set(true);
    await waitForSettled(() => expect(welcomes()).toHaveLength(2));
    await ready(mounted);
    stop();
    expect(variants).toEqual(new Set(["new-agent"]));

    const replacement = new CustodianSessionStore();
    inputs.store.set(replacement);
    flush();
    await ready(mounted);
    first.setInput("Old draft");
    replacement.setInput("New draft");
    expect(composer(surface)?.value).toBe("New draft");
    expect(welcomes()).toEqual(["onboarding", "new-agent", "new-agent"]);
  });

  it("does not connect after it was removed", async () => {
    const request = vi.fn(async () => chatReply());
    const mounted = mount(request);
    await ready(mounted);
    mounted.unmount();
    const detached = new CustodianSessionStore();
    mounted.inputs.store.set(detached);
    flush();
    expect(detached.activeClient).toBeNull();
    expect(request).toHaveBeenCalledOnce();
  });

  it("replaces the conversation with the model setup while no model is configured", async () => {
    const { context } = createCustodianContext(vi.fn(), undefined, {
      agentsList: {
        defaultId: "main",
        mainKey: "main",
        scope: "global",
        agents: [{ id: "main" }],
      },
    });
    const { surface } = mountSurface(context);
    await waitForSettled(() => expect(surface.mode()).toBe("setup"));
    expect(surface.modelRequired()).toBe(true);
    surface.openModelSetup();
    await waitForSettled(() =>
      expect(context.navigate).toHaveBeenCalledExactlyOnceWith("model-setup"),
    );
  });

  it("asks to reveal the newest row, and only when it changes", async () => {
    const nextFrame = () => {
      flush();
      return new Promise((resolve) => requestAnimationFrame(resolve));
    };
    const welcome = createDeferredCore<SystemAgentChatResult>();
    const request = vi.fn().mockReturnValueOnce(welcome.promise).mockResolvedValue(chatReply());
    const mounted = mount(request);
    const { surface, view } = mounted;
    await nextFrame();
    expect(view.revealLatest).not.toHaveBeenCalled();
    welcome.resolve(chatReply());
    await ready(mounted);
    await nextFrame();
    expect(view.revealLatest).toHaveBeenCalledOnce();
    surface.setInput("Hello");
    await nextFrame();
    expect(view.revealLatest).toHaveBeenCalledOnce();
    surface.send();
    await waitForSettled(() => expect(surface.entries()).toHaveLength(3));
    await nextFrame();
    expect(view.revealLatest.mock.calls.length).toBeGreaterThan(1);
  });
});

describe("Transcript recovery", () => {
  const methods = ["openclaw.chat", "openclaw.chat.history"];
  const history = (text: string) => ({ turns: [{ role: "assistant", text, at: 1 }] });
  function reopen({ setGatewaySnapshot }: Mounted) {
    setGatewaySnapshot({ suspensionPhase: "draining" });
    setGatewaySnapshot({ suspensionPhase: "accepting" });
  }

  it.each([false, true])(
    "recovers after the welcome (gateway was closing: %s)",
    async (closing) => {
      let reads = 0;
      const request = vi.fn(async (method: string) => {
        if (method !== "openclaw.chat.history") {
          return chatReply("Welcome without history.", { question: QUICK_ACTIONS_QUESTION });
        }
        reads += 1;
        if (reads === 1) {
          throw closing ? unavailable() : new Error("history request timed out");
        }
        return history("Recovered history.");
      });
      const mounted = mount(request, { methods });
      const { surface } = mounted;
      await waitForSettled(() =>
        expect(visibleText(surface)).toContain("Welcome without history."),
      );
      if (closing) {
        expect(surface.transcriptStatus().awaitingGateway).toBe(true);
      } else {
        expect(surface.transcriptStatus().error).toContain("history request timed out");
      }
      reopen(mounted);
      mounted.setGatewaySnapshot({ suspensionPhase: "accepting" });
      await waitForSettled(() => expect(visibleText(surface)).toContain("Recovered history."));
      expect(surface.transcriptStatus()).toMatchObject({ awaitingGateway: false, error: null });
      expect(reads).toBe(2);
    },
  );

  it("drops a retired read when a new turn starts", async () => {
    const pending = createDeferredCore<ReturnType<typeof history>>();
    let reads = 0;
    const request = vi.fn(async (method: string, params?: { message?: string }) =>
      method === "openclaw.chat.history"
        ? ++reads === 1
          ? history("Earlier history")
          : pending.promise
        : chatReply(params?.message ? "New turn completed" : "Ready"),
    );
    const mounted = mount(request, { methods });
    const { surface, store } = mounted;
    await ready(mounted);
    const refresh = store().refreshTranscriptIfIdle();
    await waitForSettled(() => expect(store().transcript.refreshing).toBe(true));
    surface.setInput("Continue while history is pending");
    surface.send();
    await waitForSettled(() => expect(visibleText(surface)).toContain("New turn completed"));
    expect(store().transcript.refreshing).toBe(false);
    pending.resolve(history("Retired history"));
    await refresh;
    expect(visibleText(surface)).not.toContain("Retired history");
  });

  it("says only that it reconnects while the socket is down", async () => {
    const request = vi.fn(async (_method: string, params?: { message?: string }) =>
      params?.message ? new Promise(() => {}) : chatReply(),
    );
    const mounted = mount(request);
    const { surface } = mounted;
    await ready(mounted);
    surface.setInput("Install it");
    surface.send();
    flush();
    expect(surface.thinking()).toBe(true);
    mounted.setGatewaySnapshot({ phase: "reconnecting" });
    await waitForSettled(() => expect(surface.reconnecting()).toBe(true));
    expect(surface.thinking()).toBe(false);
    await waitForSettled(() => expect(surface.actions().session.sending()).toBe(false));
    expect(surface.error()).toBeNull();
    mounted.setGatewaySnapshot({ phase: "connected" });
    await ready(mounted);
    expect(surface.reconnecting()).toBe(false);
  });
});

describe("Notices", () => {
  const authFailure = {
    channels: { discord: { configured: true, tokenStatus: "configured_unavailable" } },
  };

  it("sends an event nudge once and hides it while it is pending", async () => {
    const pending = createDeferredCore<SystemAgentChatResult>();
    const request = vi
      .fn()
      .mockResolvedValueOnce(chatReply("Everything is healthy."))
      .mockReturnValueOnce(pending.promise);
    const mounted = mount(request);
    const { surface } = mounted;
    await ready(mounted);
    expect(surface.eventNudge()).toBeNull();
    mounted.emitHealth(authFailure);
    const nudge = surface.eventNudge()!;
    expect(nudge).toMatchObject({ disabled: false, nudge: { kind: "channel-auth" } });
    nudge.send();
    flush();
    expect(surface.eventNudge()).toBeNull();
    nudge.send();
    pending.resolve(chatReply("Discord needs a token."));
    await waitForSettled(() => expect(visibleText(surface)).toContain("Discord needs a token."));
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("blocks a nudge during a secret and dismisses nudges for the visit", async () => {
    const request = vi.fn().mockResolvedValue(chatReply("Enter it.", { sensitive: true }));
    const mounted = mount(request);
    const { surface } = mounted;
    await ready(mounted);
    mounted.emitHealth(authFailure);
    expect(surface.eventNudge()?.disabled).toBe(true);
    surface.eventNudge()!.dismiss();
    mounted.emitHealth(authFailure);
    flush();
    expect(surface.eventNudge()).toBeNull();
    expect(request).toHaveBeenCalledOnce();
  });

  it("shows no nudge during onboarding", async () => {
    const mounted = mount(vi.fn(async () => chatReply()));
    await ready(mounted);
    mounted.emitHealth(authFailure);
    expect(mounted.surface.eventNudge()).not.toBeNull();
    mounted.inputs.onboarding.set(true);
    expect(mounted.surface.eventNudge()).toBeNull();
  });

  const incident: CustodianAlert = {
    id: "recurring-incident",
    title: "1 automation failed",
    facts: ["Nightly backup: disk full"],
    question: "Why did Nightly backup fail?",
  };

  it("asks about a presented alert once, when the conversation is ready", async () => {
    const request = vi.fn(async (_method: string, _params?: { message?: string }) => chatReply());
    const mounted = mount(request);
    const { surface } = mounted;
    custodianAlertStore.present(incident);
    flush();
    expect(surface.alert()).toBe(incident);
    expect(request.mock.calls.some(([, params]) => params?.message)).toBe(false);
    await waitForSettled(() => expect(request).toHaveBeenCalledTimes(2));
    expect(messageOf(request, 1)).toMatchObject({ message: incident.question });
    await ready(mounted);
    flush();
    expect(request).toHaveBeenCalledTimes(2);
    custodianAlertStore.present(incident);
    flush();
    await waitForSettled(() => expect(request).toHaveBeenCalledTimes(3));
    surface.dismissAlert();
    expect(surface.alert()).toBeNull();
  });

  it("shows an alert without chat access and drops it with its authority", async () => {
    const mounted = mount(vi.fn(), { methods: [] });
    let current = true;
    const admit = vi.fn(() => true);
    const send = vi.spyOn(mounted.store(), "send");
    mounted.setGatewaySnapshot({ phase: "reconnecting" });
    custodianAlertStore.present(incident, { isCurrent: () => current, admit });
    flush();
    expect(mounted.surface.alert()).toBe(incident);
    current = false;
    mounted.setGatewaySnapshot({ phase: "reconnecting" });
    expect(mounted.surface.alert()).toBeNull();
    expect(send).not.toHaveBeenCalled();
    expect(admit).not.toHaveBeenCalled();
  });
});

describe("Plugin help", () => {
  const plugin = {
    id: "example",
    name: "Example Plugin",
    declared: { tools: ["example_search"], providers: ["example-provider"] },
  };
  const greeting = chatReply("Gateway, configuration, and channels are healthy.", {
    optionalWelcome: true,
    question: QUICK_ACTIONS_QUESTION,
  });
  const selection = { installed: true };
  const prompt = "What does Example Plugin do?";

  function mountPluginHelp(request: Mock, selected = true) {
    const harness = createCustodianContext(request);
    harness.setPathname("/settings/plugins/example");
    if (selected) {
      publishPluginHelpContext(harness.context, {}, plugin, selection);
    }
    return { ...harness, ...mountSurface(harness.context) };
  }

  it("replaces the optional welcome with starters that only prepare a message", async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce(greeting)
      .mockResolvedValueOnce(chatReply("This plugin adds useful capabilities."));
    const mounted = mountPluginHelp(request);
    const { surface, view } = mounted;
    await ready(mounted);
    expect(surface.entries()).toEqual([]);
    const intro = surface.pluginIntro()!;
    expect(intro.title).toContain(plugin.name);
    expect(intro.starters.map((starter) => starter.label)).toEqual([
      "What does it do?",
      "What tools does it have?",
      "How do I set it up?",
    ]);
    expect(composer(surface)?.placeholder).toContain(plugin.name);
    surface.setInput("Keep my existing draft.");
    intro.starters[0]!.ask();
    expect(composer(surface)?.value).toBe(`Keep my existing draft.\n\n${prompt}`);
    expect(view.focusComposer).toHaveBeenCalledOnce();
    surface.setInput(composer(surface)!.value);
    flush();
    expect(view.focusComposer).toHaveBeenCalledOnce();
    expect(request).toHaveBeenCalledOnce();
    expect(messageOf(request, 0)).not.toHaveProperty("message");

    surface.send();
    await waitForSettled(() => expect(visibleText(surface)).toContain("useful capabilities"));
    expect(messageOf(request, 1)).toMatchObject({
      message: `Keep my existing draft.\n\n${prompt}`,
      context: { plugin: { ...plugin, installed: true } },
    });
    expect(surface.pluginIntro()).toBeNull();
    expect(visibleText(surface)).not.toContain(greeting.reply);
  });

  it("keeps an existing conversation and draft when a plugin becomes selected", async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce(greeting)
      .mockResolvedValueOnce(chatReply("Your existing conversation answer."));
    const mounted = mountPluginHelp(request, false);
    const { surface, store } = mounted;
    await ready(mounted);
    expect(latestCard(surface)).toMatchObject({ header: "Quick actions" });
    await store().send("An earlier question.");
    store().setInput("An unsent follow-up.");
    publishPluginHelpContext(mounted.context, {}, plugin, selection);
    expect(visibleText(surface)).toContain("Your existing conversation answer.");
    expect(surface.pluginIntro()).toBeNull();
    expect(composer(surface)?.value).toBe("An unsent follow-up.");
  });

  it("retires a prepared question when the operator changes", async () => {
    const request = vi.fn().mockResolvedValue(greeting);
    const mounted = mountPluginHelp(request);
    await ready(mounted);
    const ask = createPluginHelpRequest(mounted.context, plugin);
    mounted.setGatewayToken("replacement-fixture-operator");
    publishPluginHelpContext(mounted.context, {}, plugin, selection);
    await ready(mounted);
    await ask({ question: prompt });
    expect(composer(mounted.surface)?.value).toBe("");
    expect(mounted.view.focusComposer).not.toHaveBeenCalled();
  });

  it("keeps required content visible and waits with the focus", async () => {
    const request = vi.fn().mockResolvedValue(
      chatReply("Connect the provider.", {
        wizardInputPending: true,
        sensitive: true,
        step: { id: "key", type: "text", message: "Provider API key", sensitive: true },
      }),
    );
    const mounted = mountPluginHelp(request);
    await ready(mounted);
    expect(mounted.surface.pluginIntro()).toBeNull();
    expect(visibleText(mounted.surface)).toMatch(/Connect the provider\.[^]*Provider API key/u);
    await createPluginHelpRequest(mounted.context, plugin)({ question: prompt });
    flush();
    expect(mounted.view.focusComposer).not.toHaveBeenCalled();
    request.mockResolvedValue(chatReply("Connected."));
    latestWizard(mounted.surface)!.answer("value");
    await waitForSettled(() => expect(mounted.view.focusComposer).toHaveBeenCalledOnce());
    expect(composer(mounted.surface)?.value).toBe(prompt);
  });

  it("keeps a starter editable but unsent while the model fails", async () => {
    const request = vi.fn().mockRejectedValue(new Error("Inference is unavailable."));
    const { surface } = mountPluginHelp(request);
    await waitForSettled(() => expect(surface.error()?.message).toContain("unavailable"));
    surface.pluginIntro()!.starters[0]!.ask();
    expect(composer(surface)).toMatchObject({ value: prompt, sendDisabled: true });
    expect(request).toHaveBeenCalledOnce();
  });
});
