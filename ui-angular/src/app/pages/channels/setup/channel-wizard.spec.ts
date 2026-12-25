import { signal } from "@angular/core";
import type {
  ChannelAccountSnapshot,
  ChannelsPairingListResult,
  WizardStep,
} from "@ui/api/types.ts";
import { pairingRequest, pairingSnapshot } from "@ui/pages/channels/pairing.test-support.ts";
import type { ChannelWizardState } from "@ui/pages/channels/wizard-runner.ts";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { button, nativeDialog, openModals } from "../../../shared/dialogs/testing/dialog-dom";
import { delegateCarbonFocus, typeInto } from "../../../shared/model/testing/carbon-fields";
import type { ChannelsProps } from "../state/channel-props";
import {
  createChannelsViewProps,
  renderChannels,
  required,
  setupChannelsDom,
  text,
} from "../testing/channels-view-fixture";

setupChannelsDom();
beforeAll(delegateCarbonFocus);

type StepState = Extract<ChannelWizardState, { phase: "step" }>;

const wizardStep = (step: WizardStep, overrides: Partial<StepState> = {}): StepState => ({
  phase: "step",
  channel: null,
  step,
  busy: false,
  validationError: null,
  ...overrides,
});

const savedConfig = (config: Record<string, unknown>) => ({
  config,
  sourceConfig: config,
  raw: JSON.stringify(config),
  hash: "hash-1",
  valid: true,
  issues: [],
});

async function renderWizard(
  wizard: ChannelWizardState,
  options: {
    label?: string;
    channels?: Partial<ChannelsProps["channels"]>;
    whatsapp?: Record<string, unknown>;
    accounts?: Array<ChannelAccountSnapshot & { lastDirectDispatchAt?: number }>;
    accountId?: string;
    config?: Record<string, unknown>;
    pairing?: ChannelsPairingListResult;
    allowWhatsApp?: ChannelsProps["wizardHost"]["allowWhatsApp"];
  } = {},
) {
  const state = signal(wizard);
  const draft = signal({
    multiselect: [] as unknown[],
    textValue: "",
    secretVisible: false,
  });
  const actions = {
    answer: vi.fn(),
    close: vi.fn(),
    setTextValue: vi.fn((textValue: string) =>
      draft.update((current) => ({ ...current, textValue })),
    ),
    toggleMultiselect: vi.fn(),
    allowWhatsApp: vi.fn(options.allowWhatsApp ?? (async () => true)),
    openWhatsAppChat: vi.fn(),
  };
  const onWhatsAppStart = vi.fn();
  const channel = wizard.phase === "idle" ? null : wizard.channel;
  const snapshot = (
    whatsapp: Record<string, unknown> | undefined,
    accounts: ChannelAccountSnapshot[] = [],
  ) => ({
    ts: 1,
    channelOrder: [],
    channelLabels: channel ? { [channel]: options.label ?? channel } : {},
    channels: whatsapp ? { whatsapp } : {},
    channelAccounts: { whatsapp: accounts },
    channelDefaultAccountId: { whatsapp: "default" },
  });
  const page = await renderChannels(
    createChannelsViewProps(snapshot(options.whatsapp, options.accounts), options.pairing ?? null, {
      channels: options.channels ?? {},
      config: options.config ? { configSnapshot: savedConfig(options.config) } : {},
      wizardHost: { state, draft, whatsappAccountId: () => options.accountId, ...actions },
      onWhatsAppStart,
    }),
  );
  return {
    ...page,
    ...actions,
    onWhatsAppStart,
    wizard: () => required(page.root, ".channels-wizard"),
    async go(next: ChannelWizardState) {
      state.set(next);
      await page.settle();
    },
    updateChannels: (patch: Partial<ChannelsProps["channels"]>) =>
      page.update({ channels: { ...page.props().channels, ...patch } }),
    updateWhatsApp: (whatsapp: Record<string, unknown> | undefined, accounts = options.accounts) =>
      page.update({
        channels: { ...page.props().channels, channelsSnapshot: snapshot(whatsapp, accounts) },
      }),
  };
}

const names = (root: HTMLElement) =>
  [...root.querySelectorAll("button, cds-button")].map(
    (node) => node.getAttribute("aria-label") ?? node.textContent?.trim(),
  );

describe("the steps of a setup", () => {
  it("shows an answer that was refused with its field until the next one", async () => {
    const step: WizardStep = {
      id: "account-id",
      type: "text",
      message: "New Matrix account id",
    };
    const page = await renderWizard(wizardStep(step, { channel: "matrix" }));
    const input = () =>
      required<HTMLElementTagNameMap["cds-text-input"]>(
        page.wizard(),
        "#channel-wizard-text-input",
      );
    expect(input().label).toBe("New Matrix account id");
    typeInto(input(), "my id");
    expect(page.setTextValue).toHaveBeenLastCalledWith("my id");
    await page.go(
      wizardStep(step, { channel: "matrix", validationError: "That account id is not valid." }),
    );
    expect(input().invalid).toBe(true);
    expect(text(input(), "#channel-wizard-validation-error")).toBe("That account id is not valid.");
    await page.go(wizardStep(step, { channel: "matrix" }));
    expect(input().invalid).toBe(false);
    expect(document.getElementById("channel-wizard-validation-error")).toBeNull();
  });

  it("passes a choice on with Continue", async () => {
    const page = await renderWizard(
      wizardStep(
        {
          id: "phone",
          type: "select",
          message: "Which phone will you link?",
          options: [
            { value: "personal", label: "My own WhatsApp", hint: "Only you can reach it." },
            { value: "separate", label: "A separate number", hint: "You approve people." },
          ],
          initialValue: "personal",
        },
        { channel: "whatsapp" },
      ),
    );
    const group = required(page.wizard(), '[role="radiogroup"]');
    expect(group.getAttribute("aria-label")).toBe("Which phone will you link?");
    group.querySelectorAll<HTMLElement>('[role="radio"]')[1]!.click();
    await page.settle();
    expect(page.answer).not.toHaveBeenCalled();
    button("Continue", page.wizard()).click();
    expect(page.answer).toHaveBeenCalledExactlyOnceWith("separate");
  });

  it("passes every switched option on by itself", async () => {
    const page = await renderWizard(
      wizardStep({
        id: "features",
        type: "multiselect",
        message: "Pick several",
        options: [
          { label: "Alpha", value: "alpha" },
          { label: "Beta", value: "beta" },
        ],
      }),
    );
    const options = page.wizard().querySelectorAll<HTMLElement>("app-multiple-choice-step button");
    [...options].find((option) => option.textContent?.includes("Beta"))!.click();
    expect(page.toggleMultiselect).toHaveBeenCalledExactlyOnceWith("beta");
    expect(page.setTextValue).not.toHaveBeenCalled();
  });

  it("answers a message with nothing", async () => {
    const message = "iMessage — Local iMessage/SMS through the imsg bridge.";
    const page = await renderWizard(
      wizardStep(
        { id: "selected-channels", type: "note", title: "Selected channels", message },
        { channel: "imessage" },
      ),
      { label: "iMessage" },
    );
    const output = required(page.wizard(), ".channels-wizard__output");
    expect(output.textContent).toBe(message);
    expect(output.classList).not.toContain("channels-wizard__output--code");
    expect(text(page.wizard(), ".channels-wizard__message")).toBe("Selected channels");
    expect(document.activeElement).toBe(button("Continue", page.wizard()));
    button("Continue", page.wizard()).click();
    expect(page.answer).toHaveBeenCalledExactlyOnceWith(null);
  });

  it("shows aligned output in a fixed-width font", async () => {
    const { wizard } = await renderWizard(
      wizardStep({ id: "json", type: "note", message: '{ "token": "..." }' }),
    );
    const output = required(wizard(), ".channels-wizard__output");
    expect(output.classList).toContain("channels-wizard__output--code");
    // Its spaces are shown: none may come from the template.
    expect(output.textContent).toBe('{ "token": "..." }');
  });

  it("waits while an answer is under way", async () => {
    const page = await renderWizard(
      wizardStep({ id: "note", type: "note", message: "Do this" }, { busy: true }),
    );
    const next = button("Continue", page.wizard());
    expect(next.getAttribute("aria-busy")).toBe("true");
    expect(text(page.wizard(), '[role="status"]')).toBe("Working…");
    next.click();
    expect(page.answer).not.toHaveBeenCalled();
  });

  it("leaves a step of the gateway to it, but can be cancelled", async () => {
    const page = await renderWizard(
      wizardStep({ id: "install", type: "progress", executor: "gateway" }, { busy: true }),
    );
    expect(text(page.wizard(), '[role="status"]')).toBe("Working…");
    expect(names(page.wizard())).toEqual(["Close", "Cancel"]);
    button("Cancel", page.wizard()).click();
    expect(page.close).toHaveBeenCalledOnce();
    expect(page.answer).not.toHaveBeenCalled();
  });

  it("names the channel on its link", async () => {
    const externalUrl = "https://t.me/my_bot?start=code";
    const { wizard } = await renderWizard(
      wizardStep(
        { id: "link", type: "note", message: "Open the bot", externalUrl },
        { channel: "telegram" },
      ),
      { label: "Telegram" },
    );
    const link = required<HTMLAnchorElement>(wizard(), ".channels-wizard__links a");
    expect(link.textContent?.trim()).toBe("Open Telegram");
    expect(link.href).toBe(externalUrl);
  });

  it("moves the focus to what the next step asks for", async () => {
    const page = await renderWizard({ phase: "starting", channel: "matrix" });
    expect(text(page.wizard(), '[role="status"]')).toBe("Starting setup…");
    await page.go(wizardStep({ id: "first", type: "note", message: "Read this" }));
    expect(document.activeElement).toBe(button("Continue", page.wizard()));
    await page.go(wizardStep({ id: "second", type: "text", message: "Name" }));
    expect(document.activeElement?.id).toBe("channel-wizard-text-input");
    await page.go({ phase: "done", channel: "matrix", channels: ["matrix"], accounts: [] });
    expect(document.activeElement).toBe(button("Finish", page.wizard()));
  });
});

describe("the end of a setup", () => {
  it("links the documentation of the channel beside an error", async () => {
    const { wizard } = await renderWizard(
      { phase: "error", channel: "slack", message: "Setup failed" },
      { label: "Slack" },
    );
    const subtitle = required(wizard(), ".channels-wizard__subtitle");
    expect(subtitle.textContent?.replace(/\s+/gu, " ").trim()).toBe(
      "Guided channel setup View docs",
    );
    expect(required<HTMLAnchorElement>(subtitle, "a").href).toBe(
      "https://docs.openclaw.ai/channels/slack",
    );
    expect(wizard().querySelector(".channels-wizard__links")).toBeNull();
    expect(text(wizard(), '[role="alert"]')).toBe("Setup failed");
  });

  it.each([
    [["slack"], "Channel configured", "Finish"],
    [[], "No changes made", "Close"],
  ])("tells whether anything changed (%o)", async (channels, title, label) => {
    const page = await renderWizard({ phase: "done", channel: "slack", channels, accounts: [] });
    expect(text(page.wizard(), '.channels-wizard__message[role="status"]')).toBe(title);
    button(label, required(page.wizard(), ".channels-wizard__footer")).click();
    expect(page.close).toHaveBeenCalledOnce();
  });

  it("closes with Escape and when admin rights are taken away", async () => {
    const page = await renderWizard({ phase: "starting", channel: null });
    expect(text(page.wizard(), "h2")).toBe("Set up a channel");
    nativeDialog(openModals()[0]!).dispatchEvent(new Event("cancel", { cancelable: true }));
    expect(page.close).toHaveBeenCalledOnce();
    await page.update({ canAdmin: false });
    expect(page.root.querySelector(".channels-wizard")).toBeNull();
  });
});

const done = {
  phase: "done",
  channel: "whatsapp",
  channels: ["whatsapp"],
  accounts: [],
} as const;

describe("WhatsApp after its setup", () => {
  it("links the phone with the code and offers a new one when it ended", async () => {
    const page = await renderWizard(done, { channels: { whatsappBusy: true } });
    expect(text(page.wizard(), '[role="status"]')).toBe("Getting a QR code");
    expect(button("Cancel", page.wizard()).hasAttribute("disabled")).toBe(false);

    await page.updateChannels({ whatsappLoginQrDataUrl: "data:image/png,qr" });
    expect(required<HTMLImageElement>(page.wizard(), ".whatsapp-link img").alt).toBe("WhatsApp QR");
    expect(text(page.wizard(), '[role="status"]')).toBe(
      "Waiting for a scanThe code refreshes on its own.",
    );
    expect(names(page.wizard())).toEqual(["Close", "Cancel"]);

    await page.updateChannels({
      whatsappLoginQrDataUrl: null,
      whatsappBusy: false,
      whatsappLoginExpired: true,
      whatsappLoginMessage: "This QR code expired. Show a new one to keep linking.",
    });
    expect(text(page.wizard(), '[role="status"]')).toBe("This QR code expired");
    expect(page.wizard().querySelector('[role="alert"]')).toBeNull();
    await page.updateChannels({
      whatsappLoginExpired: false,
      whatsappLoginMessage: "Connection lost.",
    });
    expect(text(page.wizard(), '[role="alert"]')).toBe("Couldn’t link WhatsAppConnection lost.");
    const again = button("Get a new QR code", page.wizard());
    expect(document.activeElement).toBe(again);
    again.click();
    expect(page.onWhatsAppStart).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("waits on a personal phone for the first message, then opens its chat", async () => {
    const self = { e164: "+15555550123" };
    const page = await renderWizard(done, {
      channels: { whatsappLoginConnected: true },
      whatsapp: { linked: true, self, lastMessageAt: null },
      config: { channels: { whatsapp: { selfChatMode: true } } },
    });
    expect(page.wizard().textContent).toContain("WhatsApp is connected");
    expect(page.wizard().textContent).toContain("Message yourself");
    expect(text(page.wizard(), '[role="status"]')).toBe("Waiting for your first message");
    expect(names(page.wizard())).toEqual(["Close", "Done"]);

    await page.updateWhatsApp({ linked: true, self, lastDirectDispatchAt: 2_000 });
    expect(page.wizard().textContent).toContain("Your agent got your message");
    expect(page.wizard().textContent).toContain("Replies show up in WhatsApp and in Chat.");
    button("Open chat", page.wizard()).click();
    expect(page.openWhatsAppChat).toHaveBeenCalledOnce();
  });

  it("does not ask for a message that the account refuses", async () => {
    const { wizard } = await renderWizard(done, {
      accountId: "work",
      channels: { whatsappLoginConnected: true },
      config: {
        channels: {
          whatsapp: {
            dmPolicy: "pairing",
            accounts: { work: { selfChatMode: false, dmPolicy: "disabled" } },
          },
        },
      },
    });
    expect(wizard().textContent).toContain("WhatsApp is connected");
    expect(wizard().textContent).not.toContain("Waiting for your first message");
    expect(wizard().textContent).not.toContain("send a WhatsApp message");
    expect(names(wizard())).toEqual(["Close", "Done"]);
  });

  it("waits until the agent handled a message on the selected account", async () => {
    const self = { e164: "+15555550123" };
    const whatsapp = { self, lastDirectDispatchAt: 4000 };
    const account = (lastDirectDispatchAt: number, lastInboundAt?: number) => [
      {
        accountId: "work",
        lastConnectedAt: 3000,
        lastDirectDispatchAt,
        ...(lastInboundAt === undefined ? {} : { lastInboundAt }),
      },
    ];
    const page = await renderWizard(
      { ...done, accounts: [{ channel: "whatsapp", accountId: "work" }] },
      {
        accountId: "work",
        channels: { whatsappLoginConnected: true },
        config: {
          channels: {
            whatsapp: { selfChatMode: true, accounts: { work: { selfChatMode: false } } },
          },
        },
        whatsapp,
        accounts: account(2000),
      },
    );
    expect(page.wizard().textContent).toContain("send a WhatsApp message to");
    expect(names(page.wizard())).not.toContain("Open chat");
    await page.updateWhatsApp(whatsapp, account(2000, 5000));
    expect(page.wizard().textContent).not.toContain("Your agent got your message");
    await page.updateWhatsApp(whatsapp, account(5000));
    expect(page.wizard().textContent).toContain("Your agent got your message");
  });

  it("keeps the conversation in WhatsApp when routing can change the agent", async () => {
    const { wizard } = await renderWizard(done, {
      channels: { whatsappLoginConnected: true },
      whatsapp: { lastConnectedAt: 100, lastDirectDispatchAt: 200 },
      config: {
        bindings: [
          {
            agentId: "helper",
            match: { channel: "whatsapp", peer: { kind: "direct", id: "+15555550123" } },
          },
        ],
      },
    });
    expect(wizard().textContent).toContain("Your agent got your message");
    expect(names(wizard())).not.toContain("Open chat");
  });

  const sender = { ...pairingRequest, accountId: "default", senderId: "+15555550199" };
  const waiting = {
    channels: { whatsappLoginConnected: true },
    whatsapp: { linked: true, self: { e164: "+15555550123" }, lastMessageAt: null },
    config: { channels: { whatsapp: { selfChatMode: false } } },
    pairing: pairingSnapshot({ accounts: [], requests: [sender], commandOwnerConfigured: true }),
  };

  it("lets the owner allow the first person who writes to a separate number", async () => {
    const page = await renderWizard(done, waiting);
    expect(text(page.wizard(), ".whatsapp-setup__request")).toContain(
      "wants to talk to your agent.",
    );
    button("Allow", page.wizard()).click();
    expect(page.allowWhatsApp).toHaveBeenCalledExactlyOnceWith(sender);
    await page.settle();
    expect(page.wizard().textContent).toContain("can talk to your agent now.");
  });

  it("keeps the reason of a failed approval after the next read clears it", async () => {
    const reason = "pending DM access request no longer exists";
    const page = await renderWizard(done, {
      ...waiting,
      allowWhatsApp: async () => {
        await page.updateChannels({ pairingError: reason });
        return false;
      },
    });
    button("Allow", page.wizard()).click();
    await vi.waitFor(async () => {
      await page.settle();
      expect(text(page.wizard(), '[role="alert"]')).toBe(reason);
    });
    expect(page.wizard().textContent).not.toContain("can talk to your agent now.");
    await page.updateChannels({
      pairingError: null,
      pairingSnapshot: pairingSnapshot({ requests: [] }),
    });
    expect(text(page.wizard(), '[role="alert"]')).toBe(reason);
  });
});
