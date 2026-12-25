import type { SystemAgentChatResult } from "@openclaw/gateway-protocol";
import { i18n } from "@ui/i18n/index.ts";
import { publishPluginHelpContext } from "@ui/pages/custodian/plugin-help.ts";
import { QUICK_ACTIONS_QUESTION } from "@ui/test-helpers/custodian-quick-actions.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prepareJsdomForComposer } from "../../../chat/composer/shell/testing/composer-page";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { waitForSettled } from "../../agents/state/testing/page-root";
import {
  createPageContext,
  type CustodianTestPage,
  mountPage,
} from "../page/testing/custodian-page";
import { chatReply } from "../surface/testing/custodian-fixture";
import { CustodianSurface } from "./custodian-surface";

prepareJsdomForCarbon();
prepareJsdomForComposer();

/** The parts on screen. What they do is covered by the specs in ../surface. */

const SEND = ".chat-send-btn";
const NUDGE = ".custodian__nudge";
const PASSWORD = 'input[type="password"]';

async function mountSurface(
  request: Parameters<typeof createPageContext>[0],
  methods?: string[],
  options: Parameters<typeof createPageContext>[2] = {},
) {
  const harness = createPageContext(request, methods, options);
  const page = await mountPage(harness.context, { onboarding: false }, CustodianSurface);
  return { ...harness, page };
}

function step(message: string, patch: Partial<SystemAgentChatResult>): SystemAgentChatResult {
  return chatReply(message, { sessionId: "wizard-session", wizardInputPending: true, ...patch });
}

beforeEach(() => i18n.setLocale("en"));

/** Port of the tests of what an operator writes in custodian-page.test.ts. */
describe("writing to the custodian", () => {
  it("answers choices, several choices and a secret with their own controls", async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce(
        step("Choose a channel.", {
          step: {
            id: "channel",
            type: "select",
            message: "Which channel?",
            options: [
              { label: "Slack", value: "slack" },
              { label: "Twitch", value: "twitch" },
            ],
          },
        }),
      )
      .mockResolvedValueOnce(
        step("Choose features.", {
          step: {
            id: "features",
            type: "multiselect",
            message: "Which features?",
            options: [
              { label: "Chat", value: "chat" },
              { label: "Moderation", value: "moderation" },
            ],
          },
        }),
      )
      .mockResolvedValueOnce(
        step("Enter the secret.", {
          sensitive: true,
          step: { id: "secret", type: "text", message: "Client secret", sensitive: true },
        }),
      )
      .mockResolvedValueOnce(chatReply("Setup complete.", { sessionId: "wizard-session" }));
    const { page } = await mountSurface(request);
    const controls = () => page.get(".custodian__wizard-step");
    expect(controls().getAttribute("aria-label")).toBeTruthy();
    expect(page.find(SEND)).toBeNull();
    expect(page.find(".chat-read-aloud-btn")).toBeNull();
    await page.click(page.button("Twitch"));
    expect(request.mock.calls[1]?.[1]).toMatchObject({
      wizardAnswer: { stepId: "channel", value: "twitch" },
    });

    const checkbox = controls().querySelector<HTMLElement>("cds-checkbox, input[type=checkbox]");
    expect(checkbox).not.toBeNull();
    checkbox?.click();
    await page.settle();
    await page.click(page.button("Continue"));
    expect(request.mock.calls[2]?.[1]).toMatchObject({
      wizardAnswer: { stepId: "features" },
    });

    expect(page.text(controls())).toContain("Client secret");
    await page.store.answerWizardStep(page.store.messages.at(-1)!, "test-secret-placeholder");
    await page.settle();
    expect(page.text()).toContain("Setup complete.");
    expect(page.text()).toContain("Sensitive reply sent");
    expect(page.root.innerHTML).not.toContain("test-secret-placeholder");
    expect(page.find(SEND)).not.toBeNull();
  });

  it.each([false, true])(
    "keeps a draft while an input method composes it (secret: %s)",
    async (sensitive) => {
      const request = vi.fn().mockResolvedValue(chatReply("Ready.", { sensitive }));
      const { page } = await mountSurface(request);
      const field = await page.fill(sensitive ? PASSWORD : "textarea", "检查配置");
      const key = (type: string, init: KeyboardEventInit = {}) =>
        field.dispatchEvent(new KeyboardEvent(type, { key: "Enter", bubbles: true, ...init }));
      key("keydown", { keyCode: 229 });
      field.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
      key("keydown");
      await page.settle();
      expect(request).toHaveBeenCalledOnce();
      expect(field.value).toBe("检查配置");
      key("keyup");
      key("keydown");
      await page.settle();
      expect(request).toHaveBeenCalledTimes(2);
      expect(request.mock.calls[1]?.[1]?.message).toBe("检查配置");
      expect(field.value).toBe("");
    },
  );

  it("masks a secret and keeps it out of the page when its reply fails", async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce(chatReply("Enter the token.", { sensitive: true }))
      .mockImplementationOnce((_method, _params, options?: { onSent?: () => void }) => {
        options?.onSent?.();
        return Promise.reject(new Error("Request failed"));
      });
    const { page } = await mountSurface(request);
    expect(page.find("textarea")).toBeNull();
    expect(page.get(PASSWORD).getAttribute("autocomplete")).toBe("off");
    const field = await page.fill(PASSWORD, " test-token-placeholder ");
    await page.click(SEND);
    await waitForSettled(() => expect(page.find('[role="alert"]')).not.toBeNull());
    expect(request.mock.calls[1]?.[1]?.message).toBe(" test-token-placeholder ");
    expect(field.isConnected).toBe(true);
    expect(field.value).toBe("");
    expect(page.text()).toContain("Sensitive reply sent");
    expect(page.root.innerHTML).not.toContain("test-token-placeholder");
  });

  it("retries a failed welcome below the messages that are there", async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce({ turns: [{ role: "assistant", text: "Loaded row", at: 1 }] })
      .mockRejectedValueOnce(new Error("temporary welcome failure"))
      .mockResolvedValueOnce(chatReply("Recovered welcome."));
    const { page } = await mountSurface(request, ["openclaw.chat", "openclaw.chat.history"]);
    const alert = page.get('[role="alert"]');
    expect(page.text(alert)).toContain("temporary welcome failure");
    expect(alert.closest(".custodian__messages")).not.toBeNull();
    await page.click(page.button("Retry"));
    expect(page.text()).toContain("Recovered welcome.");
    expect(page.text()).toContain("Loaded row");
    expect(page.find('[role="alert"]')).toBeNull();
  });

  it("shows a thinking row, and only a named spinner while the connection is down", async () => {
    const request = vi.fn((_method: string, params?: { message?: string }) =>
      params?.message ? new Promise<never>(() => {}) : Promise.resolve(chatReply()),
    );
    const { page, setGatewaySnapshot } = await mountSurface(request);
    void page.store.send("Install it");
    await page.settle();
    expect(page.text(page.get(".custodian__thinking-row"))).toBeTruthy();
    expect(page.button("Send").disabled).toBe(true);

    setGatewaySnapshot({ phase: "reconnecting" });
    await page.settle();
    const status = page.get(".custodian__catch-up");
    expect(status.getAttribute("role")).toBe("status");
    expect(page.text(status)).toBe("Reconnecting");
    expect(status.querySelector('[aria-hidden="true"]')).not.toBeNull();
    expect(page.find('[role="alert"]')).toBeNull();
    setGatewaySnapshot({ phase: "connected" });
    await waitForSettled(() => expect(page.store.canSend).toBe(true));
    expect(page.find(".custodian__catch-up")).toBeNull();
  });
});

/** Port of custodian-surface.receipts.test.tsx and the question of custodian-page.nudges.test.ts. */
describe("questions of the custodian", () => {
  it("shows a complete operation outside of the message and sends the consent", async () => {
    const text = `Apply this operation: set config messages.responsePrefix to ${"A".repeat(17_000)}<details>TAIL?`;
    const request = vi.fn(async (_method: string, _params?: unknown) =>
      chatReply(`<details><summary>Model explanation</summary>Hidden model text\n\n${text}`, {
        question: {
          id: "operation-approval",
          header: "Apply change",
          question: text,
          options: [
            { label: "Yes", reply: "yes" },
            { label: "No", reply: "no" },
          ],
          isOther: true,
        },
      }),
    );
    const { page } = await mountSurface(request);
    const card = page.get(".custodian__option-card");
    expect(card.querySelector(".question")?.textContent).toBe(text);
    expect(card.closest("details")).toBeNull();
    expect(card.querySelector("details")).toBeNull();
    expect(page.text(page.find("details summary"))).toContain("Model explanation");
    expect(page.get("details").textContent).not.toContain(text);
    expect(page.root.textContent).not.toContain("messages\\.responsePrefix");
    await page.click('[data-option-value="No"]');
    expect(request).toHaveBeenLastCalledWith(
      "openclaw.chat",
      expect.objectContaining({ message: "no" }),
      expect.any(Object),
    );
  });

  it("keeps the focus on an answer through events of the gateway", async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce(
        chatReply("Choose the next step.", {
          question: {
            id: "focused-choice",
            header: "Next step",
            question: "What should happen next?",
            options: [
              { label: "Continue", reply: "continue", recommended: true },
              { label: "Pause", reply: "pause" },
            ],
          },
        }),
      )
      .mockResolvedValue(chatReply("Continuing."));
    const { page, emitHealth } = await mountSurface(request);
    const answer = page.get('[data-option-value="Pause"]');
    answer.focus();
    emitHealth({ channels: {} });
    await page.settle();
    expect(document.activeElement).toBe(answer);
    await page.click(answer);
    expect(request.mock.calls.at(-1)?.[1]).toMatchObject({ message: "pause" });
  });
});

/** Port of custodian-page.nudges.test.ts. */
describe("events of the gateway", () => {
  it("offers to ask about a messaging app that disconnected", async () => {
    const request = vi.fn().mockResolvedValue(chatReply("Everything is healthy."));
    const { page, emitHealth } = await mountSurface(request);
    expect(page.find(NUDGE)).toBeNull();
    emitHealth({
      channelLabels: { telegram: "Telegram" },
      channels: {
        telegram: {
          accounts: { work: { configured: true, enabled: true, running: true, connected: false } },
        },
      },
    });
    await page.settle();
    expect(page.get(NUDGE).getAttribute("role")).toBe("status");
    expect(page.text(page.get(NUDGE))).toContain("Telegram disconnected. Ask what happened.");
    await page.click(`${NUDGE}-action`);
    expect(request).toHaveBeenCalledTimes(2);
    expect(page.find(NUDGE)).toBeNull();
  });

  it("stays away once it was dismissed", async () => {
    const request = vi.fn().mockResolvedValue(chatReply("Everything is healthy."));
    const { page, emitHealth } = await mountSurface(request);
    const health = { configReload: { hotReloadStatus: "disabled" }, channels: {} };
    emitHealth(health);
    await page.settle();
    expect(page.text(page.get(NUDGE))).toContain("Automatic configuration reload is off.");
    await page.click(`${NUDGE}-dismiss`);
    emitHealth(health);
    await page.settle();
    expect(page.find(NUDGE)).toBeNull();
    expect(request).toHaveBeenCalledOnce();
  });

  it("does not let an event interrupt a secret", async () => {
    const request = vi.fn().mockResolvedValue(chatReply("Enter it.", { sensitive: true }));
    const { page, emitHealth } = await mountSurface(request);
    emitHealth({
      channels: { discord: { configured: true, tokenStatus: "configured_unavailable" } },
    });
    await page.settle();
    expect(page.get<HTMLButtonElement>(`${NUDGE}-action`).disabled).toBe(true);
    await page.click(`${NUDGE}-action`);
    expect(request).toHaveBeenCalledOnce();
  });
});

/** Port of custodian-plugin-help.test.ts. */
describe("help with a plugin", () => {
  const plugin = { id: "example", name: "Example Plugin", declared: { tools: ["search"] } };
  const greeting = chatReply("All is healthy.", {
    optionalWelcome: true,
    question: QUICK_ACTIONS_QUESTION,
  });

  async function mountHelp(request: Parameters<typeof createPageContext>[0]) {
    const harness = createPageContext(request);
    harness.setPathname("/settings/plugins/example");
    publishPluginHelpContext(harness.context, {}, plugin, { installed: true });
    const page: CustodianTestPage = await mountPage(
      harness.context,
      { onboarding: false },
      CustodianSurface,
    );
    return { ...harness, page };
  }

  it("prepares a question in the field, focuses it and sends nothing", async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce(greeting)
      .mockResolvedValueOnce(chatReply("This plugin adds useful capabilities."));
    const { page } = await mountHelp(request);
    expect(page.find("app-option-card")).toBeNull();
    expect(page.text(page.get(".custodian__plugin-intro h2"))).toContain(plugin.name);
    const starters = page.all(".custodian__plugin-starters cds-button");
    expect(starters.map(page.text)).toEqual([
      "What does it do?",
      "What tools does it have?",
      "How do I set it up?",
    ]);
    page.store.setInput("Keep my draft.");
    await page.settle();
    starters[0]?.click();
    await page.settle();
    const field = page.get<HTMLTextAreaElement>("textarea");
    expect(field.value).toBe("Keep my draft.\n\nWhat does Example Plugin do?");
    expect(document.activeElement).toBe(field);
    expect(request).toHaveBeenCalledOnce();

    const reveal = vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {});
    await page.click(SEND);
    expect(request.mock.calls[1]?.[1]).toMatchObject({
      message: "Keep my draft.\n\nWhat does Example Plugin do?",
      context: { plugin: { ...plugin, installed: true } },
    });
    expect(page.find(".custodian__plugin-intro")).toBeNull();
    expect(page.text()).toContain("This plugin adds useful capabilities.");
    expect(reveal).toHaveBeenLastCalledWith({ block: "nearest" });
    reveal.mockRestore();
  });

  it("keeps a prepared question editable but unsent while the model fails", async () => {
    const request = vi.fn().mockRejectedValue(new Error("Inference is unavailable."));
    const { page } = await mountHelp(request);
    expect(page.text(page.get('[role="alert"]'))).toContain("Inference is unavailable.");
    page.all(".custodian__plugin-starters cds-button")[0]?.click();
    await page.settle();
    expect(page.get<HTMLTextAreaElement>("textarea").value).toBe("What does Example Plugin do?");
    expect(page.get<HTMLButtonElement>(SEND).disabled).toBe(true);
    expect(request).toHaveBeenCalledOnce();
  });
});

it("shows how to connect a model while none is configured", async () => {
  const request = vi.fn();
  const { page, context } = await mountSurface(request, ["openclaw.chat"], {
    agentsList: { defaultId: "main", mainKey: "main", scope: "global", agents: [{ id: "main" }] },
  });
  expect(page.find("textarea")).toBeNull();
  expect(page.text(page.get(".custodian__setup-state h2"))).toBeTruthy();
  await page.click(".custodian__setup-actions cds-button");
  expect(context.navigate).toHaveBeenCalled();
  expect(request).not.toHaveBeenCalled();
});
