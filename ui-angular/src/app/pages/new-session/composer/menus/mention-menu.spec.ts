import type { UsersMentionableResult } from "@openclaw/gateway-protocol";
import { GatewayBrowserClient, GatewayRequestError } from "@ui/api/gateway.ts";
import type { HumanMention } from "@ui/lib/chat/chat-types.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { composerContext, renderComposer } from "../testing/composer-harness";
import { createHumanMentionMenu } from "./mention-menu";

const people: UsersMentionableResult = {
  users: [
    { profileId: "profile-alex-online", displayName: "Alex", online: true },
    { profileId: "profile-alex-offline", displayName: "Alex", online: false },
  ],
  truncated: false,
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function open(message = "", mentions: readonly HumanMention[] = [], inviteAccess = false) {
  const client = new GatewayBrowserClient({ url: "ws://gateway.test" });
  const mentionable = vi.fn(async (_params: unknown): Promise<unknown> => people);
  vi.spyOn(client, "request").mockImplementation(async (method: string, params?: unknown) =>
    // SAFETY: each method returns its own answer.
    method === "commands.list"
      ? ({ commands: [] } as never)
      : ((await mentionable(params)) as never),
  );
  const hello = gatewayHelloForMethods(
    [
      "sessions.create",
      "users.mentionable",
      ...(inviteAccess ? ["session.members.setAccess"] : []),
    ],
    ["operator.sessions.write"],
  );
  const context = composerContext({
    client,
    phase: "connected",
    hello,
    selfUser: { id: "sender-one", identity: { type: "profile", id: "sender-one" } },
  });
  const onSubmit = vi.fn();
  const view = renderComposer({
    context,
    isCatalogTarget: false,
    message,
    mentions,
    getMentions: () => view.current().mentions ?? [],
    onSubmit,
  });
  const menu = () => view.composer.menus().mention;
  return {
    ...view,
    menu,
    mentionable,
    onSubmit,
    users: () => {
      const { search } = menu().state;
      return search?.kind === "ready" ? search.result.users : [];
    },
    write: (value: string, init: InputEventInit = {}) => {
      const field = view.textarea();
      const start = field.value.length;
      field.setSelectionRange(start, start);
      const event = { bubbles: true, inputType: "insertText", data: value, ...init };
      field.dispatchEvent(new InputEvent("beforeinput", event));
      field.value = value;
      field.setSelectionRange(value.length, value.length);
      field.dispatchEvent(new InputEvent("input", event));
      view.settle();
    },
    until: (check: () => void) =>
      vi.waitFor(() => {
        view.settle();
        check();
      }),
  };
}

it("searches people for the agent of the draft and mentions the chosen one", async () => {
  const view = open();
  view.write("Ask @Al");
  await view.until(() => expect(view.users()).toHaveLength(2));
  expect(view.mentionable).toHaveBeenCalledWith(
    expect.objectContaining({ agentId: "main", query: "Al" }),
  );
  expect(view.composer.input().ariaActiveDescendant).not.toBeNull();
  view.key("ArrowDown");
  view.key("Tab");
  expect(view.current()).toMatchObject({
    message: "Ask @Alex ",
    mentions: [{ profileId: "profile-alex-offline", start: 4, end: 9 }],
  });
  expect(view.menu().open).toBe(false);
  expect(view.onSubmit).not.toHaveBeenCalled();
  view.key("Enter");
  expect(view.onSubmit).toHaveBeenCalledOnce();
});

it.each([[[]], [[{ profileId: "profile-alex-online", start: 4, end: 9 }]]])(
  "dismisses a rejected trigger without searching earlier text: %j",
  async (mentions: readonly HumanMention[]) => {
    const initial = "Ask @Alex and ";
    const view = open(initial, mentions);
    view.mentionable.mockRejectedValueOnce(
      new GatewayRequestError({ code: "INVALID_REQUEST", message: "Session was not found." }),
    );
    view.write(`${initial}@`, { data: "@" });
    await view.until(() =>
      expect(view.menu().state.search).toEqual({ kind: "error", reason: "rejected" }),
    );
    view.write(initial, { inputType: "deleteContentBackward", data: null });
    expect(view.menu().open).toBe(false);
    expect(view.mentionable).toHaveBeenCalledOnce();
    expect(view.current()).toMatchObject({ message: initial, mentions });
  },
);

it("offers the invitation of somebody without access and lets it be lowered", async () => {
  const view = open("", [], true);
  view.mentionable.mockResolvedValue({
    users: [
      {
        profileId: "profile-peter",
        displayName: "Peter",
        online: false,
        inviteAccessOptions: ["read", "suggest"],
      },
    ],
    truncated: false,
  });
  expect(view.composer.inviteAccess()).toBeNull();
  view.write("@Peter");
  await view.until(() => expect(view.users()).toHaveLength(1));
  view.key("Enter");
  const access = view.composer.inviteAccess();
  expect(access?.mentions).toEqual([
    { profileId: "profile-peter", start: 0, end: 6, access: "read" },
  ]);
  expect(access?.options.get("profile-peter")).toEqual(["read", "suggest"]);
  view.textarea().blur();
  access?.change([{ profileId: "profile-peter", start: 0, end: 6, access: "suggest" }]);
  view.settle();
  expect(view.current().mentions?.[0]?.access).toBe("suggest");
  expect(document.activeElement).toBe(view.textarea());
});

it("closes the search when the draft may no longer mention people", async () => {
  const view = open();
  view.write("@Al");
  await view.until(() => expect(view.users()).toHaveLength(2));
  view.change({ isCatalogTarget: true });
  expect(view.menu().open).toBe(false);
  view.write("@Ale");
  expect(view.menu().open).toBe(false);
});

it.each(["pending", "denied"])(
  "fences reused directory descriptors while a replacement is %s",
  async (replacement) => {
    const menu = createHumanMentionMenu();
    onTestFinished(() => menu.dispose());
    const client = new GatewayBrowserClient({ url: "ws://gateway.test" });
    const original = Promise.withResolvers<UsersMentionableResult>();
    const current = Promise.withResolvers<UsersMentionableResult>();
    const fresh: UsersMentionableResult = {
      users: [{ profileId: "fresh", displayName: "Fresh", online: true }],
      truncated: false,
    };
    const request = vi
      .spyOn(client, "request")
      .mockResolvedValue(fresh)
      .mockReturnValueOnce(original.promise)
      .mockReturnValueOnce(current.promise);
    const directory = { client, ownerKey: "A", params: { sessionKey: "agent:main:chat" } };
    const other = { ...directory, ownerKey: "B" };
    const input = { value: "@Al", selectionStart: 3, selectionEnd: 3 };
    menu.syncDirectory(directory);
    menu.update(input, "trigger");
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    menu.syncDirectory(other);
    menu.syncDirectory(directory);
    menu.update(input, "trigger");
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    if (replacement === "denied") {
      current.reject(new GatewayRequestError({ code: "FORBIDDEN", message: "Access revoked" }));
      await vi.waitFor(() => expect(menu.state.search?.kind).toBe("error"));
      menu.syncDirectory(other);
      menu.syncDirectory(directory);
    }
    original.resolve(people);
    await original.promise;
    menu.close();
    menu.update(input, "trigger");
    expect(menu.activeLabel()).toBe("");
    current.resolve(fresh);
    await vi.waitFor(() => expect(menu.activeLabel()).toBe("Fresh"));
    expect(request).toHaveBeenCalledTimes(replacement === "pending" ? 2 : 3);
  },
);
