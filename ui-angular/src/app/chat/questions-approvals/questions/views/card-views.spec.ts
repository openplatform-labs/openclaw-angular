import { TestBed } from "@angular/core/testing";
import type { NodePermissionRequest } from "@openclaw/gateway-protocol/node-permissions";
import type { SessionMemberPermissionLevel } from "@openclaw/gateway-protocol";
import type { HumanMention } from "@ui/lib/chat/chat-types.ts";
import { createNativeDeviceSettingsSnapshot } from "@ui/test-helpers/native-device-settings.ts";
import { projectChatSessionToolGrants } from "@ui/pages/chat/components/chat-session-tool-grants-data.ts";
import {
  createGatewayFixture,
  gatewayClient,
  type RequestHandler,
} from "../../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../../shared/floating/testing/popover-dom";
import { renderView } from "../../testing/view-page";
import { ChatBrowserSignIn } from "./chat-browser-sign-in";
import { ChatInviteAccess } from "./chat-invite-access";
import { ChatPermissionCard } from "./chat-permission-card";
import { ChatSessionToolGrants } from "./chat-session-tool-grants";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

/** Port of what chat-browser-sign-in.test.tsx sees in the document. */
describe("sign-in for the browser of an agent", () => {
  const history = [
    {
      role: "toolResult",
      toolCallId: "browser-sign-in",
      toolName: "browser",
      content: "ok",
      details: { browserTab: { target: "host", profile: "managed", targetId: "tab-1" } },
    },
  ];
  async function mount(answer: unknown) {
    const send = vi.fn<RequestHandler>().mockResolvedValueOnce(answer);
    const { gateway } = createGatewayFixture({ client: gatewayClient(send) });
    Object.assign(gateway, { subscribeEvents: () => () => undefined });
    TestBed.configureTestingModule({
      providers: [{ provide: APPLICATION_GATEWAY, useValue: gateway }],
    });
    const page = await renderView(ChatBrowserSignIn, {
      sessionKey: "agent:main:chat",
      messages: history,
    });
    const fields = () => page.all("input") as HTMLInputElement[];
    return { ...page, send, fields };
  }

  it("sends the password once, and keeps it neither in the fields nor in the page", async () => {
    const page = await mount({ pendingLoginId: "pending", site: "example.test", canSubmit: true });
    const [user, password] = page.fields();
    if (!user || !password) {
      throw new Error("No fields");
    }
    expect(password.type).toBe("password");
    expect([user, password].map((field) => field.autocomplete)).toEqual(["off", "off"]);
    expect(document.activeElement).toBe(document.body);
    expect(page.send).toHaveBeenCalledOnce();
    user.value = "member";
    password.value = "test-only";
    const sent = Promise.withResolvers<unknown>();
    page.send.mockReturnValueOnce(sent.promise);
    page.get("form").dispatchEvent(new SubmitEvent("submit", { cancelable: true }));
    expect([user.value, password.value]).toEqual(["", ""]);
    await page.settle();
    expect(page.fields().every((field) => field.disabled)).toBe(true);
    expect(page.root.outerHTML).not.toContain("test-only");
    expect(page.send).toHaveBeenLastCalledWith(
      "browser.request",
      expect.objectContaining({
        path: "/login/form",
        body: { id: "pending", username: "member", password: "test-only" },
      }),
    );
    sent.resolve({ ok: true });
    await page.settle();
    expect(page.query("form")).toBeNull();
    expect(page.send).toHaveBeenCalledTimes(2);
  });

  it("asks for no password when only the page itself can take it, and can be skipped", async () => {
    const page = await mount({ pendingLoginId: "pending" });
    expect(page.fields()).toEqual([]);
    expect(page.button("Open in browser").type).toBe("submit");
    page.send.mockResolvedValueOnce({ ok: true });
    await page.click(page.button("Skip"));
    expect(page.send).toHaveBeenLastCalledWith(
      "browser.request",
      expect.objectContaining({ method: "DELETE", body: { id: "pending" } }),
    );
    expect(page.query("form")).toBeNull();
  });
});

describe("permission of a device", () => {
  const request: NodePermissionRequest = {
    nodeId: "node-other",
    nodeName: "Example Mac",
    command: "screen.capture",
    capabilities: ["screenRecording"],
    state: "denied",
  };

  it("only tells where another device can be changed", async () => {
    const page = await renderView(ChatPermissionCard, { request, onRetry: vi.fn() });
    expect(page.text(page.root)).toContain("Example Mac");
    expect(page.query("button")).toBeNull();
  });

  it("asks this device on a click, and sends a message only after another one", async () => {
    const snapshot = createNativeDeviceSettingsSnapshot();
    snapshot.device.nodeId = request.nodeId;
    snapshot.permissions.entries = [{ id: "screenRecording", status: "denied", state: "denied" }];
    const listeners = new Set<() => void>();
    const answer = Promise.withResolvers<void>();
    const resolvePermission = vi.fn(() => answer.promise);
    const nativeDeviceSettings = {
      snapshot,
      resolvePermission,
      subscribe(listener: () => void) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    TestBed.configureTestingModule({
      providers: [{ provide: APPLICATION_CONTEXT, useValue: { nativeDeviceSettings } }],
    });
    const onRetry = vi.fn();
    const page = await renderView(ChatPermissionCard, { request, onRetry });
    expect(document.activeElement).toBe(document.body);
    expect(resolvePermission).not.toHaveBeenCalled();
    const button = page.get<HTMLButtonElement>("button");
    await page.click(button);
    expect(resolvePermission).toHaveBeenCalledOnce();
    expect(button.disabled).toBe(true);
    answer.reject(new Error("The app is closed"));
    await page.settle();
    expect(page.text(page.get("[role=alert]"))).toBe("The app is closed");

    nativeDeviceSettings.snapshot = {
      ...snapshot,
      permissions: {
        ...snapshot.permissions,
        entries: [{ id: "screenRecording", status: "granted" }],
      },
    };
    listeners.forEach((listener) => listener());
    await page.settle();
    expect(onRetry).not.toHaveBeenCalled();
    await page.click(page.button("Try again"));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});

describe("tools that a person may use", () => {
  const grants =
    projectChatSessionToolGrants({
      sessionKey: "agent:main:main",
      members: [],
      role: "owner",
      allowedVisibilities: [],
      identities: [{ type: "human", id: "owner", label: "Mia" }],
      toolGrants: [
        {
          identityId: "guest",
          tool: "write",
          grantedBy: "owner",
          grantedAt: 1,
          actions: ["revoke", "makePermanent"],
        },
        { identityId: "guest", tool: "exec", grantedBy: "unknown", grantedAt: 2, actions: [] },
      ],
    }).get("guest") ?? [];

  it("takes back a tool on a click, and says why it cannot", async () => {
    const onRevoke = vi.fn();
    const page = await renderView(ChatSessionToolGrants, {
      person: "guest",
      name: "Noah",
      grants,
      onRevoke,
    });
    expect(page.all("code").map((node) => page.text(node))).toEqual(["exec", "write"]);
    const revoke = page.get<HTMLButtonElement>(".chat-session-tool-grants__revoke");
    expect(revoke.getAttribute("aria-label")).toMatch(/write.*Noah/u);
    await page.click(revoke);
    expect(onRevoke).toHaveBeenCalledExactlyOnceWith("write");
    await page.set({ disabledReason: "Not connected" });
    expect(revoke.disabled).toBe(true);
    expect(revoke.title).toBe("Not connected");
  });
});

describe("access of invited people", () => {
  const mention: HumanMention = { profileId: "noah", start: 0, end: 5, access: "read" };
  const options = new Map<string, readonly SessionMemberPermissionLevel[]>([
    ["noah", ["read", "suggest", "send"]],
  ]);

  it("changes the level of every mention of one person", async () => {
    const other: HumanMention = { profileId: "mia", start: 6, end: 10, access: "read" };
    const mentions = [mention, other, { ...mention, start: 11, end: 16 }];
    const page = await renderView(ChatInviteAccess, {
      text: "@Noah @Mia @Noah",
      mentions,
      options,
    });
    const changed = vi.fn();
    page.view.mentionsChange.subscribe(changed);
    expect(page.all(".chat-invite-access")).toHaveLength(2);
    await page.click(page.get(".chat-invite-access button"));
    const rows = page.all('[role="menuitemradio"]').filter((row) => row.checkVisibility());
    expect(rows.map((row) => row.getAttribute("aria-checked"))).toEqual(["true", "false", "false"]);
    await page.click(rows[2]!);
    expect(changed).toHaveBeenCalledExactlyOnceWith([
      { ...mentions[0], access: "send" },
      other,
      { ...mentions[2], access: "send" },
    ]);
    expect(page.get(".chat-invite-access button").getAttribute("aria-expanded")).toBe("false");
  });
});
