import type { GatewaySessionRow } from "@ui/api/types.ts";
import { t } from "@ui/i18n/index.ts";
import { describe, expect, it } from "vitest";
import {
  createChatPaneApplication,
  SESSION_KEY,
  sessionRow,
  settle,
} from "./testing/pane-core-fixture";

const person = (id: string, more: Record<string, unknown> = {}) => ({
  instanceId: `browser-${id}`,
  user: { id, identity: { type: "profile", id }, name: id },
  ...more,
});

async function openPane(
  init: {
    row?: Partial<GatewaySessionRow>;
    methods?: string[];
    scopes?: string[];
    agentModel?: string;
    inputs?: Parameters<ReturnType<typeof createChatPaneApplication>["openChatPane"]>[0];
  } = {},
) {
  const application = createChatPaneApplication({
    rows: [sessionRow({ status: "done", ...init.row })],
    methods: init.methods,
    agentModel: init.agentModel ?? "openai/gpt-5",
  });
  const { hello } = application.gateway.snapshot;
  if (init.scopes) {
    application.publish({
      hello: hello && { ...hello, auth: { role: "operator", scopes: init.scopes } },
    });
  }
  const page = { ...application, ...application.openChatPane(init.inputs) };
  await settle();
  return { ...page, access: page.pane.composerAccess };
}

describe("whether the composer can be used", () => {
  it("sends what is in it", async () => {
    const page = await openPane();
    expect(page.access.availability()).toMatchObject({
      canCompose: true,
      canSend: true,
      disabledReason: null,
      disabledBanner: undefined,
    });
    page.host.handleChatDraftChange("Hello", []);
    expect(page.access.canSubmit()).toBe(true);
    await page.pane.chatProps().onSend?.();
    await settle();
    expect(page.calls("chat.send")).toHaveLength(1);
  });

  it("explains that the account may only read", async () => {
    const page = await openPane({ scopes: ["operator.read"] });
    expect(page.access.availability()).toMatchObject({
      canCompose: false,
      canSend: false,
      disabledReason: t("chat.sessionSharing.scopeReadOnlyNotice"),
      disabledReasonTone: "info",
    });
    page.host.handleChatDraftChange("Hello", []);
    await page.pane.chatProps().onSend?.();
    await settle();
    expect(page.calls("chat.send")).toEqual([]);
  });

  it("repeats why the gateway refuses messages in the session", async () => {
    const page = await openPane({ row: { sendDisabledReason: "Kept for the audit" } });
    expect(page.access.availability()).toMatchObject({
      canSend: false,
      disabledReason: "Kept for the audit",
      disabledReasonTone: "info",
    });
  });

  it("still takes commands that need no model when none is set up", async () => {
    const page = await openPane({ agentModel: "" });
    expect(page.access.availability().modelRequiredReason).toBeTruthy();
    page.host.handleChatDraftChange("Hello", []);
    expect(page.access.canSubmit()).toBe(false);
    page.host.handleChatDraftChange("/help", []);
    expect(page.access.canSubmit()).toBe(true);
  });

  it("keeps the composer open while the connection is away, with the reason", async () => {
    const page = await openPane();
    page.disconnect();
    await settle();
    page.host.handleChatDraftChange("Later", []);
    expect(page.access.availability().canCompose).toBe(true);
  });
});

describe("a reader who may only suggest", () => {
  const invited: Partial<GatewaySessionRow> = { visibility: "suggest", sharingRole: "viewer" };
  const methods = ["session.suggestions.add", "session.suggestions.list", "session.typing"];

  it("is one as soon as somebody else is there", async () => {
    const page = await openPane({ row: invited, methods });
    expect(page.access.suggestionViewer()).toBe(false);
    page.emit("presence", { presence: [person("ada"), person("bob")] });
    await settle();
    expect(page.access.suggestionViewer()).toBe(true);
    expect(page.access.nativeConversation()).toBe(false);
    expect(page.access.dictationRecovery()).toBeUndefined();
  });
});

describe("typing", () => {
  it("is reported only while somebody else watches the session", async () => {
    const page = await openPane({ methods: ["session.typing"] });
    page.emit("presence", { presence: [person("ada"), person("bob")] });
    await settle();
    expect(page.access.typingEnabled()).toBe(false);
    page.emit("presence", {
      presence: [person("ada"), person("bob", { watchedSessions: [SESSION_KEY] })],
    });
    await settle();
    expect(page.access.typingEnabled()).toBe(true);
    page.disconnect();
    await settle();
    expect(page.access.typingEnabled()).toBe(false);
  });
});

describe("the account of the reader", () => {
  it("stays the same object while presence repeats it", async () => {
    const page = await openPane();
    const user = person("ada").user as never;
    page.publish({ selfUser: user });
    await settle();
    const seen = page.access.selfUser();
    expect(seen).toMatchObject({ id: "ada" });
    expect(page.access.selfProfileId()).toBe("ada");
    page.publish({ selfUser: { ...(user as object) } as never });
    expect(page.access.selfUser()).toBe(seen);
  });
});
