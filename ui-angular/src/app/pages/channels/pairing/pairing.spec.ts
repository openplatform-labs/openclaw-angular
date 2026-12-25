import type { ChannelsPairingListResult } from "@ui/api/types.ts";
import {
  pairingAccount as personal,
  pairingRequest as request,
  pairingSnapshot,
} from "@ui/pages/channels/pairing.test-support.ts";
import { describe, expect, it, vi } from "vitest";
import { button } from "../../../shared/dialogs/testing/dialog-dom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import type { ChannelsProps } from "../state/channel-props";
import {
  type ChannelsViewOverrides,
  createChannelsViewProps,
  renderChannels,
  required,
  setupChannelsDom,
  text,
  texts,
} from "../testing/channels-view-fixture";

setupChannelsDom();

async function renderPairing(
  overrides: ChannelsViewOverrides = {},
  snapshot: ChannelsPairingListResult | null = pairingSnapshot(),
) {
  const page = await renderChannels(createChannelsViewProps(null, snapshot, overrides));
  return {
    ...page,
    queue: () => required(page.root, "#channels-pairing-requests"),
    updateChannels: (patch: Partial<ChannelsProps["channels"]>) =>
      page.update({ channels: { ...page.props().channels, ...patch } }),
  };
}

const prompt = (kind: "approve" | "dismiss") => ({
  kind,
  request,
  notify: false,
  bootstrapCommandOwner: false,
  linkProfileId: null,
});

async function options(page: { settle: () => Promise<void> }, picker: HTMLElement) {
  prepareJsdomForPopovers();
  required(picker, ".picker-select__trigger").click();
  await page.settle();
  await vi.waitFor(() => expect(document.querySelector('[role="option"]')).not.toBeNull());
  return [...document.querySelectorAll<HTMLElement>('[role="option"]')];
}

describe("the people who wait", () => {
  it("shows them with both answers, which stay current across a refresh", async () => {
    const onPairingApprove = vi.fn();
    const onPairingDismiss = vi.fn();
    const page = await renderPairing({ onPairingApprove, onPairingDismiss });
    expect(page.queue().textContent).toContain("+15551234567");
    expect(page.queue().textContent).toContain("Alice");
    expect(
      page.root.querySelector(`[id="channelsPage.pairingRequests.${request.requestId}"]`),
    ).not.toBeNull();
    const approve = button("Approve", page.queue());
    const dismiss = button("Dismiss", page.queue());
    expect(approve.getAttribute("aria-label")).toBe(
      "Approve +15551234567 for WhatsApp, account Personal",
    );
    approve.click();
    dismiss.click();
    expect(onPairingApprove).toHaveBeenCalledExactlyOnceWith(request);
    expect(onPairingDismiss).toHaveBeenCalledExactlyOnceWith(request);

    const details = required<HTMLDetailsElement>(page.queue(), "details");
    details.open = true;
    const refreshed = { ...request, metadata: { name: "Alice Updated" } };
    await page.updateChannels({ pairingSnapshot: pairingSnapshot({ requests: [refreshed] }) });
    expect(required(page.queue(), "details")).toBe(details);
    expect(details.open).toBe(true);
    expect(details.textContent).toContain("Alice Updated");
    approve.click();
    expect(onPairingApprove).toHaveBeenLastCalledWith(refreshed);
  });

  it("hides what was loaded from somebody without access", async () => {
    const { queue } = await renderPairing({ canManagePairing: false });
    expect(text(queue(), '.settings-status[data-kind="warn"]')).toBe(
      "You don’t have permission to review DM access requests.",
    );
    expect(queue().textContent).not.toContain("+15551234567");
    expect(queue().textContent).not.toContain("Alice");
    expect(required(queue(), 'button[aria-label="Refresh"]').hasAttribute("disabled")).toBe(true);
  });

  it("confirms a change in a row that stays the same", async () => {
    const page = await renderPairing({ pairingNotice: "Request approved" });
    const selector = '.channels-pairing-feedback[role="status"]';
    const notice = required(page.queue(), selector);
    expect(notice.textContent).toContain("Request approved");
    await page.update({ pairingNotice: "Request dismissed" });
    expect(required(page.queue(), selector)).toBe(notice);
    expect(notice.textContent).toContain("Request dismissed");
    await page.update({ pairingNotice: null });
    expect(page.queue().querySelector(selector)).toBeNull();
  });

  it("keeps the list and its focus while it loads again", async () => {
    const page = await renderPairing({ channels: { pairingLoading: true } }, null);
    expect(page.queue().querySelector("app-settings-skeleton")).not.toBeNull();
    await page.updateChannels({ pairingLoading: false, pairingSnapshot: pairingSnapshot() });
    const approve = button("Approve", page.queue());
    approve.focus();
    await page.updateChannels({ pairingLoading: true });
    expect(page.queue().querySelector("app-settings-skeleton")).toBeNull();
    expect(button("Approve", page.queue())).toBe(approve);
    expect(document.activeElement).toBe(approve);
  });

  it("says why the list is empty", async () => {
    const page = await renderPairing(
      {},
      pairingSnapshot({ accounts: [], requests: [], commandOwnerConfigured: true }),
    );
    const empty = () => text(page.queue(), "app-settings-empty");
    expect(empty()).toBe("No channel accounts use DM access requests yet.");
    await page.updateChannels({ pairingSnapshot: pairingSnapshot({ requests: [] }) });
    expect(empty()).toBe("No DM access requests yet.");
    await page.updateChannels({ pairingSnapshot: pairingSnapshot() });
    await page.update({ pairingChannelFilter: "telegram" });
    expect(empty()).toBe("No requests match these filters.");
    expect(page.queue().textContent).not.toContain("Requests expire after");
  });

  it("filters by channel, and by account only within a channel", async () => {
    const onPairingFilterChange = vi.fn();
    const work = {
      ...personal,
      channel: "telegram",
      channelLabel: "Telegram",
      accountId: "work",
      accountLabel: "Work",
    };
    const page = await renderPairing(
      { onPairingFilterChange },
      pairingSnapshot({ accounts: [personal, work] }),
    );
    const account = () =>
      [...page.queue().querySelectorAll<HTMLElement>(".picker-select__trigger")].at(-1)!;
    expect(account().hasAttribute("disabled")).toBe(true);
    await page.update({ pairingChannelFilter: "whatsapp", pairingAccountFilter: "personal" });
    expect(account().hasAttribute("disabled")).toBe(false);
    expect(account().textContent).toContain("Personal");
    const channels = await options(page, required(page.queue(), "openclaw-channel-picker"));
    expect(channels.map((option) => option.dataset["value"])).toEqual(["", "telegram", "whatsapp"]);
    channels[1]!.click();
    await page.settle();
    expect(onPairingFilterChange).toHaveBeenCalledExactlyOnceWith("telegram", null);
  });

  it.each(["approve", "dismiss"] as const)(
    "shows the %s that is under way and refuses the others",
    async (action) => {
      const answered = vi.fn();
      const page = await renderPairing(
        {
          onPairingApprove: answered,
          onPairingDismiss: answered,
          channels: { pairingBusy: { requestId: request.requestId, action } },
        },
        pairingSnapshot({
          requests: [request, { ...request, requestId: "other-request", senderId: "987654321" }],
        }),
      );
      const buttons = [
        ...page
          .queue()
          .querySelectorAll<HTMLButtonElement>(".channels-pairing-request__actions button"),
      ];
      expect(buttons).toHaveLength(4);
      buttons.forEach((answer) => answer.click());
      expect(answered).not.toHaveBeenCalled();
      const busy = buttons.filter((answer) => answer.getAttribute("aria-busy") === "true");
      expect(busy.map((answer) => answer.textContent?.trim())).toEqual([
        action === "approve" ? "Approve" : "Dismiss",
      ]);
      expect(buttons.filter((answer) => answer.disabled)).toHaveLength(3);
      await page.updateChannels({ pairingBusy: null });
      expect(buttons.every((answer) => !answer.disabled && !answer.ariaBusy)).toBe(true);
    },
  );

  it("gives the page its place to scroll to", async () => {
    const onPairingRoot = vi.fn();
    const { queue } = await renderPairing({ onPairingRoot });
    expect(onPairingRoot).toHaveBeenCalledExactlyOnceWith(queue());
  });
});

describe("the question before an answer", () => {
  const dialog = (root: HTMLElement) => required(root, ".channels-pairing-dialog");

  it("offers an admin to notify the sender and to make them the first owner", async () => {
    const onPairingPromptChange = vi.fn();
    const { root } = await renderPairing({
      pairingPrompt: prompt("approve"),
      onPairingPromptChange,
    });
    expect(text(dialog(root), "h2")).toBe("Approve DM access?");
    expect(text(dialog(root), ".oc-dialog__description")).toBe(
      "+15551234567 · WhatsApp · Personal (personal)",
    );
    expect(dialog(root).textContent).toContain("This lets the sender talk to the agent");
    const boxes = dialog(root).querySelectorAll("cds-checkbox");
    expect(Array.from(boxes, (box) => box.labelText)).toEqual([
      "Notify the requester after approval",
      "Also make this sender the first command owner",
    ]);
    boxes[1]!.shadowRoot!.querySelector("input")!.click();
    expect(onPairingPromptChange).toHaveBeenCalledExactlyOnceWith({ bootstrapCommandOwner: true });
  });

  it("tells somebody without admin rights whom to ask for the first owner", async () => {
    const { root } = await renderPairing({ pairingPrompt: prompt("approve"), canAdmin: false });
    expect(dialog(root).textContent).toContain("No command owner is set. Ask an admin to set one.");
    expect(dialog(root).querySelectorAll("cds-checkbox")).toHaveLength(1);
  });

  it.each(["approve", "dismiss"] as const)("shows progress and restores %s", async (kind) => {
    const onPairingPromptConfirm = vi.fn();
    const onPairingPromptCancel = vi.fn();
    const page = await renderPairing({
      pairingPrompt: prompt(kind),
      onPairingPromptConfirm,
      onPairingPromptCancel,
    });
    const confirm = button(kind === "approve" ? "Approve" : "Dismiss", dialog(page.root));
    const cancel = button("Cancel", dialog(page.root));
    confirm.click();
    expect(onPairingPromptConfirm).toHaveBeenCalledOnce();
    await page.updateChannels({ pairingBusy: { requestId: request.requestId, action: kind } });
    expect(confirm.getAttribute("aria-busy")).toBe("true");
    expect(cancel.hasAttribute("disabled")).toBe(true);
    confirm.click();
    expect(onPairingPromptConfirm).toHaveBeenCalledOnce();
    await page.updateChannels({ pairingBusy: null });
    expect(confirm.hasAttribute("aria-busy")).toBe(false);
    cancel.click();
    expect(onPairingPromptCancel).toHaveBeenCalledOnce();
  });

  it("closes when access is taken away", async () => {
    const page = await renderPairing({ pairingPrompt: prompt("approve") });
    await page.update({ canManagePairing: false });
    expect(page.root.querySelector(".channels-pairing-dialog")).toBeNull();
  });

  it("links the sender to oneself or to another person", async () => {
    const onPairingPromptChange = vi.fn();
    const page = await renderPairing({
      pairingPrompt: prompt("approve"),
      pairingLinkTargets: {
        selfProfileId: "ada",
        people: [
          { id: "grace", label: "Grace" },
          { id: "ada", label: "Ada" },
        ],
      },
      onPairingPromptChange,
    });
    const people = await options(page, required(dialog(page.root), "openclaw-select-picker"));
    expect(people.map((option) => option.textContent?.trim())).toEqual([
      "Don’t link",
      "This is me (Ada)",
      "Grace",
    ]);
    people[2]!.click();
    await page.settle();
    expect(onPairingPromptChange).toHaveBeenCalledExactlyOnceWith({ linkProfileId: "grace" });
  });
});

describe("the accounts in the details of a channel", () => {
  it("count who waits and lead to the list", async () => {
    const onPairingReviewAccount = vi.fn();
    const page = await renderPairing({ selectedChannel: "whatsapp", onPairingReviewAccount });
    const accounts = () => required(page.root, ".channels-detail app-pairing-accounts");
    expect(texts(accounts(), ".settings-status")).toEqual(["1 pending"]);
    const review = button("Review requests", accounts());
    review.click();
    expect(onPairingReviewAccount).toHaveBeenCalledExactlyOnceWith("whatsapp", "personal");
    expect(required<HTMLDetailsElement>(accounts(), "details").open).toBe(true);
    await page.updateChannels({
      pairingSnapshot: pairingSnapshot({ accounts: [{ ...personal }], requests: [] }),
    });
    expect(button("Review requests", accounts())).toBe(review);
    expect(texts(accounts(), ".settings-status")).toEqual(["No pending requests"]);
  });

  it("are counted without going through all requests for each of them", async () => {
    let visits = 0;
    const counted = {
      ...request,
      requestId: "unlisted",
      accountId: "unlisted",
      get channel() {
        visits += 1;
        return personal.channel;
      },
    };
    const page = await renderPairing(
      { selectedChannel: "whatsapp", pairingChannelFilter: null },
      pairingSnapshot({
        accounts: [personal, { ...personal, accountId: "work", accountLabel: "Work" }],
        requests: [],
      }),
    );
    visits = 0;
    await page.updateChannels({
      pairingSnapshot: pairingSnapshot({
        accounts: [personal, { ...personal, accountId: "work", accountLabel: "Work" }],
        requests: [counted],
      }),
    });
    expect(visits).toBeLessThanOrEqual(2);
    expect(texts(page.root, ".channels-detail app-pairing-accounts .settings-status")).toEqual([
      "No pending requests",
      "No pending requests",
    ]);
  });
});
