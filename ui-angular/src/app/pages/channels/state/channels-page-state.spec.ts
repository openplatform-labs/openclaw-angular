import { afterEach, describe, expect, it, vi } from "vitest";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import type { ChannelsPairingListResult, ChannelsStatusSnapshot } from "@ui/api/types.ts";
import type { JsonSchema } from "@ui/components/config-form.shared.ts";
import { createChannelCapability } from "@ui/lib/channels/index.ts";
import {
  createPageFixture,
  eventually,
  settle,
  type Handlers,
  type PageFixture,
} from "../../agents/state/testing/page-fixture";
import { installDialogs, installToasts } from "../../agents/state/testing/page-root";
import { createChannelsPageState } from "./channels-page-state";

const METHODS = [
  "channels.status",
  "channels.pairing.list",
  "channels.pairing.approve",
  "channels.pairing.dismiss",
  "channels.start",
  "config.schema",
  "wizard.start",
  "wizard.next",
  "wizard.cancel",
];
const objectSchema = (properties: Record<string, JsonSchema>): JsonSchema => ({
  type: "object",
  properties,
});
const schema = objectSchema({
  channels: objectSchema({
    telegram: objectSchema({
      dmPolicy: { type: "string", enum: ["pairing", "allowlist", "open", "disabled"] },
      allowFrom: { type: "array", items: { type: "string" } },
      textChunkLimit: { type: "number" },
    }),
  }),
});
const telegram = (values: Record<string, unknown>) => ({ channels: { telegram: values } });
const before = { allowFrom: ["111", "222"], dmPolicy: "allowlist" };
const status = (): ChannelsStatusSnapshot => ({
  ts: 1,
  channelOrder: ["telegram", "discord"],
  channelLabels: { telegram: "Telegram", discord: "Discord" },
  channels: { telegram: { configured: true, running: true, connected: true } },
  channelAccounts: {},
  channelDefaultAccountId: {},
});

const pairingAccount = {
  channel: "whatsapp",
  channelLabel: "WhatsApp",
  accountId: "personal",
  accountLabel: "Personal",
  notifySupported: true,
};
const pairingRequest = {
  ...pairingAccount,
  requestId: "opaque-request-id",
  senderId: "+15551234567",
  senderLabel: "Phone number",
  metadata: { name: "Alice" },
  createdAt: "2026-07-20T10:00:00.000Z",
  lastSeenAt: "2026-07-20T10:05:00.000Z",
  expiresAt: "2026-07-20T11:00:00.000Z",
};
const pairingSnapshot = (
  overrides: Partial<ChannelsPairingListResult> = {},
): ChannelsPairingListResult => ({
  accounts: [pairingAccount],
  requests: [pairingRequest],
  commandOwnerConfigured: true,
  limits: { pendingPerAccount: 3, ttlMs: 3_600_000 },
  ...overrides,
});

let fixture: PageFixture;

async function openChannels(
  options: { handlers?: Handlers; scopes?: string[]; path?: string } = {},
) {
  fixture = await createPageFixture({
    path: options.path ?? "/channels",
    methods: METHODS,
    scopes: options.scopes ?? ["operator.admin", "operator.read"],
    config: telegram(before),
    handlers: {
      "channels.status": status,
      "channels.pairing.list": () => pairingSnapshot(),
      "config.schema": () => ({ schema, uiHints: {}, version: "1" }),
      "config.patch": () => ({ ok: true, config: telegram(before), hash: "patched" }),
      ...options.handlers,
    },
  });
  const page = fixture.open(() => createChannelsPageState(fixture.context));
  const { props } = page.value;
  await eventually(() => {
    expect(props().channels.channelsSnapshot).not.toBeNull();
    expect(props().config.configSnapshot).toBeTruthy();
    expect(props().config.configSchema).toBeTruthy();
  });
  return { ...page, props };
}

async function changeElsewhere(values: Record<string, unknown>) {
  fixture.setConfig(telegram(values));
  await fixture.runtimeConfig.refresh();
  await settle();
}
const patches = () =>
  fixture.calls("config.patch") as { raw: string; baseHash: string; replacePaths?: string[] }[];

afterEach(() => {
  fixture.dispose();
  vi.restoreAllMocks();
});

describe("saving channel settings", () => {
  it("keeps edits next to the saved values and clears them once they are saved", async () => {
    const { props } = await openChannels();
    props().onShowDetail("telegram");
    props().onConfigPatch("telegram", ["channels", "telegram", "dmPolicy"], "pairing");
    expect(props().configEdits["telegram"]).toHaveLength(1);
    props().onConfigSave("telegram");
    expect(props().savingChannel).toBe("telegram");
    await eventually(() => expect(props().savedChannel).toBe("telegram"));
    expect(JSON.parse(patches()[0]!.raw)).toEqual(telegram({ dmPolicy: "pairing" }));
    expect(props().configEdits["telegram"]).toBeUndefined();
    expect(props().savingChannel).toBeNull();
    expect(props().mutationBusy?.config).toBe(false);
  });

  it("writes nothing over fields changed elsewhere, then lets the newer values win", async () => {
    const { props } = await openChannels();
    props().onShowDetail("telegram");
    props().onConfigPatch("telegram", ["channels", "telegram", "allowFrom"], ["111"]);
    await changeElsewhere({ ...before, allowFrom: ["111", "222", "333"] });
    props().onConfigSave("telegram");
    await eventually(() =>
      expect(props().saveFeedback).toEqual({
        channelId: "telegram",
        kind: "conflict",
        paths: [["channels", "telegram", "allowFrom"]],
      }),
    );
    expect(patches()).toHaveLength(0);
    expect(props().configEdits["telegram"]).toHaveLength(1);

    props().onConfigConflict("telegram", "latest");
    await settle();
    expect(props().configEdits["telegram"]).toBeUndefined();
    expect(props().saveFeedback).toBeNull();
    expect(patches()).toHaveLength(0);
  });

  it("writes the edits over the newer values only on request", async () => {
    const { props } = await openChannels();
    props().onConfigPatch("telegram", ["channels", "telegram", "dmPolicy"], "pairing");
    props().onConfigPatch("telegram", ["channels", "telegram", "allowFrom"], ["111"]);
    await changeElsewhere({ ...before, allowFrom: ["111", "222", "333"] });
    props().onConfigSave("telegram");
    await eventually(() => expect(props().saveFeedback?.kind).toBe("conflict"));
    props().onConfigConflict("telegram", "keep");
    await eventually(() => expect(props().savedChannel).toBe("telegram"));
    expect(patches()).toHaveLength(1);
    expect(patches()[0]).toMatchObject({
      baseHash: "hash-2",
      replacePaths: ["channels.telegram.allowFrom"],
    });
    expect(JSON.parse(patches()[0]!.raw)).toEqual(
      telegram({ dmPolicy: "pairing", allowFrom: ["111"] }),
    );
  });

  it("saves next to a change elsewhere that the edits do not touch", async () => {
    const { props } = await openChannels();
    props().onConfigPatch("telegram", ["channels", "telegram", "dmPolicy"], "pairing");
    await changeElsewhere({ ...before, textChunkLimit: 2000 });
    props().onConfigSave("telegram");
    await eventually(() => expect(props().savedChannel).toBe("telegram"));
    expect(JSON.parse(patches()[0]!.raw)).toEqual(telegram({ dmPolicy: "pairing" }));
  });

  it.each(["landed", "not landed"])(
    "reports a save cut short by a dropped connection once a new read shows it %s",
    async (outcome) => {
      const held = createDeferred<never>();
      const { props } = await openChannels({ handlers: { "config.patch": () => held.promise } });
      props().onConfigPatch("telegram", ["channels", "telegram", "dmPolicy"], "pairing");
      props().onConfigSave("telegram");
      await eventually(() => expect(patches()).toHaveLength(1));
      fixture.publish({ phase: "reconnecting" });
      held.reject(new Error("gateway closed"));
      await eventually(() => expect(props().saveFeedback?.kind).toBe("interrupted"));
      if (outcome === "landed") {
        fixture.setConfig(telegram({ ...before, dmPolicy: "pairing" }));
      }
      fixture.publish({ phase: "connected" });
      await eventually(() => {
        expect(props().saveFeedback?.kind).toBe(outcome === "landed" ? undefined : "notSaved");
        expect(props().savedChannel).toBe(outcome === "landed" ? "telegram" : null);
      });
      expect(patches()).toHaveLength(1);
    },
  );

  it("keeps unsaved edits when the page closes and offers to review them", async () => {
    const toasts = installToasts();
    const page = await openChannels();
    page.props().onConfigPatch("telegram", ["channels", "telegram", "dmPolicy"], "open");
    page.close();
    const toast = toasts().at(-1);
    expect(toast?.message).toContain("Telegram");
    toast?.onAction?.();
    expect(fixture.context.router.navigate).toHaveBeenCalled();
    const next = fixture.open(() => createChannelsPageState(fixture.context));
    expect(next.value.props().selectedChannel).toBe("telegram");
    expect(next.value.props().configEdits["telegram"]).toHaveLength(1);
  });
});

describe("channel links", () => {
  it("opens the channel a link names, on arrival and while the page is open", async () => {
    const { props } = await openChannels({ path: "/channels?channel=telegram" });
    expect(props().selectedChannel).toBe("telegram");
    props().onCloseDetail();
    await eventually(() => expect(props().selectedChannel).toBeNull());
    fixture.visit("/channels?channel=discord");
    expect(props().selectedChannel).toBe("discord");
    fixture.visit("/channels");
    expect(props().selectedChannel).toBeNull();
  });
});

describe("pairing requests", () => {
  it("approves a request with the chosen options and reports it", async () => {
    const { props } = await openChannels({
      handlers: {
        "channels.pairing.approve": () => ({
          ...pairingRequest,
          approved: true,
          commandOwnerBootstrapped: false,
          notification: { status: "sent" },
        }),
      },
    });
    await eventually(() => expect(props().channels.pairingSnapshot?.requests).toHaveLength(1));
    props().onPairingApprove(pairingRequest);
    props().onPairingPromptChange({ notify: true });
    expect(props().pairingPrompt).toMatchObject({ kind: "approve", notify: true });
    props().onPairingPromptConfirm();
    expect(props().mutationBusy?.pairing).toBe(true);
    await eventually(() => expect(props().pairingPrompt).toBeNull());
    expect(fixture.calls("channels.pairing.approve")[0]).toMatchObject({
      channel: "whatsapp",
      accountId: "personal",
      requestId: "opaque-request-id",
      notify: true,
    });
    expect(props().pairingNotice).toBeTruthy();
    expect(props().mutationBusy?.pairing).toBe(false);
  });

  it("keeps the prompt and shows an error when approval fails", async () => {
    const toasts = installToasts();
    const { props } = await openChannels({
      handlers: { "channels.pairing.approve": () => Promise.reject(new Error("offline")) },
    });
    props().onPairingApprove(pairingRequest);
    props().onPairingPromptConfirm();
    await eventually(() => expect(toasts()).toHaveLength(1));
    expect(props().pairingPrompt?.request).toEqual(pairingRequest);
  });

  it("neither reads nor manages requests without access", async () => {
    const { props } = await openChannels({ scopes: ["operator.read"] });
    expect(props().canManagePairing).toBe(false);
    expect(props().canAdmin).toBe(false);
    expect(fixture.calls("channels.pairing.list")).toHaveLength(0);
  });

  it("drops the prompt and its filter when the operator loses access", async () => {
    const { props } = await openChannels();
    props().onPairingFilterChange("whatsapp", "personal");
    props().onPairingApprove(pairingRequest);
    const hello = fixture.gateway.snapshot.hello!;
    fixture.publish({ hello: { ...hello, auth: { ...hello.auth, scopes: ["operator.read"] } } });
    expect(props().pairingPrompt).toBeNull();
    expect(props().pairingChannelFilter).toBeNull();
    expect(props().canManagePairing).toBe(false);
  });

  it("clears a filter whose account is gone from the next read", async () => {
    const { props } = await openChannels();
    await eventually(() => expect(props().channels.pairingSnapshot).not.toBeNull());
    props().onPairingFilterChange("whatsapp", "personal");
    fixture.handlers["channels.pairing.list"] = () =>
      pairingSnapshot({ accounts: [{ ...pairingAccount, accountId: "work" }], requests: [] });
    props().onPairingRefresh();
    await eventually(() => expect(props().pairingAccountFilter).toBeNull());
    expect(props().pairingChannelFilter).toBe("whatsapp");
  });
});

describe("channel setup", () => {
  it("runs the wizard and reads the channels again when it is done", async () => {
    const { props } = await openChannels({
      handlers: {
        "wizard.start": () => ({
          sessionId: "s",
          done: false,
          status: "running",
          step: { id: "token", type: "text", message: "Token", initialValue: "draft" },
        }),
        "wizard.next": () => ({ done: true, status: "done" }),
      },
    });
    props().onStartSetup("telegram");
    await eventually(() => expect(props().wizardHost.state().phase).toBe("step"));
    expect(props().wizardHost.draft().textValue).toBe("draft");
    const reads = fixture.calls("channels.status").length;
    props().wizardHost.answer("value");
    await eventually(() => expect(props().wizardHost.state().phase).toBe("done"));
    await eventually(() => expect(fixture.calls("channels.status").length).toBeGreaterThan(reads));
    props().wizardHost.close();
    expect(props().wizardHost.state().phase).toBe("idle");
  });

  it("asks about unsaved edits first and stays when that is cancelled", async () => {
    const choice = vi.fn(async () => null);
    installDialogs({ choice });
    const { props } = await openChannels();
    props().onConfigPatch("telegram", ["channels", "telegram", "dmPolicy"], "open");
    props().onStartSetup("discord");
    await eventually(() => expect(choice).toHaveBeenCalledOnce());
    await settle();
    expect(fixture.calls("wizard.start")).toHaveLength(0);
    expect(props().configEdits["telegram"]).toHaveLength(1);
  });
});

it("reads channels again with a new client", async () => {
  await openChannels();
  const reads = fixture.calls("channels.status").length;
  fixture.replaceClient();
  await eventually(() => expect(fixture.calls("channels.status").length).toBeGreaterThan(reads));
});

it("uses one channel owner for every visit", async () => {
  const page = await openChannels();
  page.close();
  const next = fixture.open(() => createChannelsPageState(fixture.context));
  expect(fixture.context.acquireChannels(createChannelCapability)).toBe(fixture.channels);
  await fixture.channels.refresh(true);
  await settle();
  expect(next.value.props().channels.channelsSnapshot?.channelOrder).toContain("discord");
});
