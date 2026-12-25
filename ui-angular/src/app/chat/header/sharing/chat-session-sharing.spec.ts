import { describe, expect, it, vi } from "vitest";
import type { ChatSessionSharingOutcome } from "../../../pages/chat/session-features/substitutes/session-sharing-shared";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import {
  human,
  mountSharing,
  publicShare,
  sharingOwner,
  sharingProps,
  sharingSession,
  sharingState,
} from "./testing/sharing-fixture";

prepareJsdomForPopovers();

const SEARCH = '[aria-label="Search people…"]';
const READ_SEND: ("read" | "send")[] = ["read", "send"];
const visibilities = (root: HTMLElement) =>
  root.querySelectorAll('[data-value^="visibility:"]').length;

describe("the sharing panel of the header", () => {
  it("leaves Tab on its button to the browser", async () => {
    const view = await mountSharing(sharingProps(), false);
    const event = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    view.trigger()!.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it("reads the people when it opens, and keeps their rows", async () => {
    const onOpen = vi.fn();
    const sharing = (count: number, selected = false) =>
      sharingProps({
        session: sharingSession({ visibility: "read-only" }),
        onOpen,
        state: sharingState({
          members: selected ? [{ identityId: "person-10", addedBy: "owner", addedAt: 1 }] : [],
          permissions: Array.from({ length: count }, (_, index) => ({
            identityId: `person-${index}`,
            level: selected && index === 10 ? ("send" as const) : ("read" as const),
            options: READ_SEND,
          })),
          identities: Array.from({ length: count }, (_, index) =>
            human(`person-${index}`, `É ${index} (${count})`),
          ),
          allowedVisibilities: ["shared", "read-only"],
        }),
      });
    const view = await mountSharing(sharing(10), false);
    expect(view.trigger()).not.toBeNull();
    await view.update(sharing(11));
    expect(onOpen).not.toHaveBeenCalled();
    expect(view.root.querySelector("app-chat-session-sharing-content")).toBeNull();
    await view.open();
    expect(onOpen).toHaveBeenCalledOnce();
    expect(view.root.querySelectorAll(".chat-pane__sharing-person")).toHaveLength(11);
    const member = view.root.querySelector('[data-value="member:person-10"]');
    const avatar = member?.querySelector("openclaw-session-owner-chip");
    expect(avatar).not.toBeNull();
    await view.update({ ...sharing(12, true), memberRemoveDisabledReason: "Requires write" });
    expect(view.root.querySelector('[data-value="member:person-10"]')).toBe(member);
    expect(member?.querySelector("openclaw-session-owner-chip")).toBe(avatar);
    const permission = view.item("permission:person-10");
    expect(permission?.title).toBe("Requires write");
    expect(permission?.getAttribute("aria-label")).toContain("Can send");
    expect(member?.querySelector(".chat-pane__sharing-member-label")?.textContent).toBe(
      "É 10 (12)",
    );

    const toggle = view.root.querySelector<HTMLButtonElement>(SEARCH)!;
    toggle.click();
    await view.settle();
    const search = view.root.querySelector<HTMLInputElement>("input[data-search]")!;
    expect(document.activeElement).toBe(search);
    search.value = "e\u0301 11";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await view.settle();
    expect(view.root.querySelector("input[data-search]")).toBe(search);
    expect(document.activeElement).toBe(search);
    expect(view.root.querySelectorAll(".chat-pane__sharing-person")).toHaveLength(1);
    // Escape ends the search first, then closes the panel.
    search.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    await view.settle();
    expect(view.panel.matches(":popover-open")).toBe(true);
    expect(view.root.querySelector("input[data-search]")).toBeNull();
    expect(document.activeElement).toBe(toggle);
    toggle.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    await view.settle();
    expect(view.panel.matches(":popover-open")).toBe(false);
  });

  it("shows the people only where their access differs from that of everyone", async () => {
    const props = sharingProps({
      state: sharingState({
        owner: sharingOwner,
        identities: [human("alice", "Alice")],
        permissions: [{ identityId: "alice", level: "read", options: READ_SEND }],
      }),
      onPublicShareChange: vi.fn(),
    });
    const view = await mountSharing(props);
    for (const visibility of [undefined, "read-only", "shared", "suggest", "draft"] as const) {
      await view.update({ ...props, session: sharingSession({ visibility }) });
      const visible = visibility === "read-only" || visibility === "suggest";
      expect(Boolean(view.part("sharing-permissions"))).toBe(visible);
      expect(Boolean(view.item("permission:alice"))).toBe(visible);
      expect(Boolean(view.root.querySelector(SEARCH))).toBe(visible);
      expect(view.root.textContent).toContain("Session access");
      expect(view.root.textContent).toContain("Link sharing");
    }
    expect(props.onMemberChange).not.toHaveBeenCalled();
    expect(props.onVisibilityChange).not.toHaveBeenCalled();
    expect(props.onPublicShareChange).not.toHaveBeenCalled();
  });

  it("offers the choices of the gateway for people with any id", async () => {
    const onMemberChange = vi.fn();
    const id = "channel:chn_design";
    const result = {
      owner: sharingOwner,
      identities: [human("owner", "Owner"), human(id, "Alex"), human("inherited", "Morgan")],
      permissions: [
        { identityId: "owner", level: "send" as const, options: ["send"] as "send"[] },
        { identityId: id, level: "read" as const, options: READ_SEND },
        { identityId: "inherited", level: "send" as const, options: ["send"] as "send"[] },
      ],
    };
    const props = sharingProps({
      session: sharingSession({ visibility: "read-only" }),
      state: sharingState(result),
      onMemberChange,
    });
    const view = await mountSharing(props);
    expect(view.root.querySelectorAll('[data-value="member:owner"]')).toHaveLength(1);
    expect(view.item("permission:inherited")).toBeNull();
    expect(
      view.root
        .querySelector('[data-value="member:inherited"] .chat-pane__sharing-permission')
        ?.textContent?.trim(),
    ).toBe("Can send");
    const editable = view.item(`permission:${id}`)!;
    expect(editable.textContent?.trim()).toBe("Can read");
    await view.click(`permission:${id}`);
    await view.click(`permission:send:${id}`);
    expect(onMemberChange).toHaveBeenLastCalledWith(id, true);
    await view.update({
      ...props,
      state: sharingState({
        ...result,
        permissions: [{ identityId: id, level: "send", options: READ_SEND }],
      }),
    });
    expect(view.item(`permission:${id}`)).toBe(editable);
    expect(editable.textContent?.trim()).toBe("Can send");
    if (!view.item(`permission:read:${id}`)) {
      await view.click(`permission:${id}`);
    }
    const read = await view.click(`permission:read:${id}`);
    expect(onMemberChange).toHaveBeenLastCalledWith(id, false);
    await view.update({ ...props, session: sharingSession({ visibility: "shared" }) });
    read.click();
    expect(onMemberChange).toHaveBeenCalledTimes(2);
  });

  it("changes the access of invited people with every visibility", async () => {
    const onMemberAccessChange = vi.fn();
    const props = sharingProps({
      onMemberAccessChange,
      state: sharingState({
        identities: [human("alice", "Alice"), human("other", "Other")],
        members: [{ identityId: "alice", addedBy: "owner", addedAt: 1, access: "send" }],
        permissions: [
          {
            identityId: "alice",
            level: "send",
            options: ["read", "suggest", "send"],
            invitation: "member",
          },
          { identityId: "other", level: "read", options: READ_SEND },
        ],
      }),
    });
    const view = await mountSharing(props);
    expect(view.item("permission:other")).toBeNull();
    await view.click("permission:alice");
    await view.click("permission:suggest:alice");
    expect(onMemberAccessChange).toHaveBeenCalledExactlyOnceWith("alice", "suggest");
    expect(props.onMemberChange).not.toHaveBeenCalled();
    await view.update({ ...props, session: sharingSession({ visibility: "draft" }) });
    expect(view.item("permission:alice")).not.toBeNull();
    await view.update({ ...props, onMemberAccessChange: undefined });
    expect(view.item("permission:alice")).toBeNull();
    expect(view.root.textContent).toContain("Can send");
  });

  it("says outside of the panel that anyone can read the session", async () => {
    const session = sharingSession({ visibility: "draft" });
    const state = sharingState({ allowedVisibilities: ["draft", "read-only"], publicShare });
    const shown = (published: boolean) =>
      sharingProps({
        session,
        state: published ? state : sharingState({ ...state.result, publicShare: undefined }),
        onPublicShareChange: vi.fn(),
      });
    const view = await mountSharing(
      { ...shown(true), state: undefined, cachedPublished: true },
      false,
    );
    expect(view.trigger()?.textContent?.trim()).toBe("Public");
    await view.update(shown(true));
    const indicator = view.root.querySelector('.chat-pane__sharing-trigger[data-public="true"]');
    expect(indicator?.textContent?.trim()).toBe("Public");
    expect(indicator?.getAttribute("title")).toContain("anyone can read");
    await view.update(shown(false));
    expect(view.trigger()?.dataset["public"]).toBe("false");
    expect(view.trigger()?.textContent?.trim()).toBe("Draft");
  });

  it("ends the public link without a change for the team", async () => {
    const onPublicShareChange = vi.fn();
    const onCopyPublicLink = vi.fn();
    const onVisibilityChange = vi.fn();
    const view = await mountSharing({
      session: sharingSession({ visibility: "draft" }),
      state: sharingState({ allowedVisibilities: ["draft", "shared"], publicShare }),
      onVisibilityChange,
      onPublicShareChange,
      onCopyPublicLink,
    });
    expect(view.root.textContent).toContain("Anyone can read without signing in.");
    await view.click("public:disable");
    expect(onPublicShareChange).toHaveBeenCalledWith(false);
    expect(onVisibilityChange).not.toHaveBeenCalled();
    await view.click("public:copy");
    expect(onCopyPublicLink).toHaveBeenCalledOnce();
    expect(view.panel.matches(":popover-open")).toBe(true);
  });

  it("says what went wrong until the next try", async () => {
    const retry = Promise.withResolvers<ChatSessionSharingOutcome>();
    const onPublicShareChange = vi
      .fn()
      .mockRejectedValueOnce(new Error("Sharing command failed"))
      .mockReturnValueOnce(retry.promise);
    const view = await mountSharing({
      session: sharingSession({ visibility: "read-only" }),
      state: sharingState(),
      onPublicShareChange,
    });
    const toggle = view.root.querySelector<HTMLButtonElement>(
      ".chat-pane__sharing-public-toggle",
    )!;
    expect(view.part("sharing-permissions")).toBeNull();
    toggle.click();
    await view.until(() =>
      expect(view.root.querySelector('[role="alert"]')?.textContent).toContain(
        "Sharing command failed",
      ),
    );
    expect(view.part("sharing-empty")).not.toBeNull();
    toggle.click();
    await view.settle();
    expect(view.root.querySelector('[role="alert"]')).toBeNull();
    expect(view.part("sharing-permissions")).toBeNull();
    expect(toggle.disabled).toBe(true);
    retry.resolve({ status: "success" });
    await view.until(() => expect(toggle.disabled).toBe(false));
  });

  it("keeps the button of the link while it copies again", async () => {
    const retry = Promise.withResolvers<ChatSessionSharingOutcome>();
    const onCopyPublicLink = vi
      .fn()
      .mockResolvedValueOnce({ status: "failed", error: "Clipboard unavailable" })
      .mockReturnValueOnce(retry.promise);
    const view = await mountSharing({
      state: { ...sharingState({ publicShare }), publicUrl: "https://example.test/shared" },
      onCopyPublicLink,
    });
    const copy = await view.click("public:copy");
    await view.until(() =>
      expect(view.root.querySelector('[role="alert"]')?.textContent).toContain(
        "Clipboard unavailable",
      ),
    );
    await view.click("public:copy");
    expect(view.root.querySelector('[role="alert"]')).toBeNull();
    expect(copy.disabled).toBe(true);
    retry.resolve({ status: "success" });
    await view.until(() => expect(copy.getAttribute("aria-label")).toBe("Copied"));
    expect(view.item("public:copy")).toBe(copy);
    expect(copy.disabled).toBe(false);
    expect(view.panel.matches(":popover-open")).toBe(true);
  });

  it.each(["loading", "read-only", "member"] as const)(
    "refuses a public link: %s",
    async (blocked) => {
      const onPublicShareChange = vi.fn();
      const view = await mountSharing({
        session: sharingSession({ sharingRole: blocked === "member" ? "member" : "owner" }),
        state: sharingState({}, blocked === "loading"),
        publicShareDisabledReason: blocked === "read-only" ? "Requires write" : undefined,
        onPublicShareChange,
      });
      if (blocked === "member") {
        expect(view.panel).toBeNull();
      } else {
        expect(view.item("public:enable")?.disabled).toBe(true);
        await view.click("public:enable");
      }
      expect(onPublicShareChange).not.toHaveBeenCalled();
    },
  );

  it("keeps the people and the search while it reads them again, also when that fails", async () => {
    const first = Promise.withResolvers<void>();
    const session = sharingSession({ visibility: "read-only" });
    const view = await mountSharing({
      session,
      state: { loading: false, read: first.promise },
    });
    expect(view.root.querySelector('[role="status"][aria-label="Loading…"]')).not.toBeNull();
    expect(view.item("permission:alice")).toBeNull();
    const ready = sharingProps({
      session,
      state: sharingState({
        identities: [human("alice", "Alice")],
        permissions: [{ identityId: "alice", level: "read", options: READ_SEND }],
      }),
    });
    await view.update(ready);
    first.resolve();
    await view.until(() => expect(view.item("permission:alice")).not.toBeNull());
    const person = view.item("permission:alice");
    view.root.querySelector<HTMLButtonElement>(SEARCH)!.click();
    await view.settle();
    const search = view.root.querySelector<HTMLInputElement>("input[type=search]")!;
    search.value = "Ali";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    const refresh = Promise.withResolvers<void>();
    await view.update({
      ...ready,
      state: { ...ready.state!, loading: true, read: refresh.promise },
    });
    expect(view.item("permission:alice")).toBe(person);
    expect(view.root.querySelector("input[type=search]")).toBe(search);
    await view.update({
      ...ready,
      state: { ...ready.state!, error: "Membership refresh failed" },
    });
    refresh.resolve();
    await view.until(() =>
      expect(view.root.querySelector('[role="alert"]')?.textContent).toContain(
        "Membership refresh failed",
      ),
    );
    expect(view.item("permission:alice")).toBe(person);
    expect(search.value).toBe("Ali");
    await view.update(ready);
    expect(view.root.querySelector('[role="alert"]')).toBeNull();
  });

  it("has the kinds of access on a page of their own", async () => {
    const onVisibilityChange = vi.fn();
    const onMemberChange = vi.fn();
    const navigate = vi.fn();
    const view = await mountSharing({
      session: sharingSession({ visibility: "read-only" }),
      state: sharingState({
        owner: sharingOwner,
        identities: [human("owner", "Owner"), human("alice", "Alice")],
        permissions: [{ identityId: "alice", level: "read", options: READ_SEND }],
        allowedVisibilities: ["shared", "read-only"],
      }),
      ownerViewing: false,
      personActivity: { basePath: "", navigate },
      onVisibilityChange,
      onMemberChange,
    });
    await view.click("access");
    expect(visibilities(view.root)).toBe(4);
    expect(view.item("access")).toBeNull();
    expect(view.part("sharing-permissions")).toBeNull();
    expect(document.activeElement).toBe(view.item("access:back"));
    expect(view.item("visibility:suggest")?.disabled).toBe(true);
    await view.click("access:back");
    expect(visibilities(view.root)).toBe(0);
    expect(document.activeElement).toBe(view.item("access"));

    const ownerRow = view.part("sharing-person--creator")!;
    expect(ownerRow.textContent).toContain("Owner");
    const link = ownerRow.querySelector<HTMLAnchorElement>("a.person-activity-link");
    expect(link?.getAttribute("href")).toBe("/activity/owner");
    const avatarLink = ownerRow.querySelector<HTMLAnchorElement>("a.person-activity-avatar-link");
    expect(avatarLink?.tabIndex).toBe(-1);
    expect(avatarLink?.getAttribute("aria-hidden")).toBe("true");
    link?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(navigate).toHaveBeenCalledWith("owner", "Owner");

    await view.select("visibility:shared");
    expect(onVisibilityChange).toHaveBeenCalledWith("shared");
    expect(view.panel.matches(":popover-open")).toBe(true);
    await view.click("access:back");
    view
      .item("access")!
      .dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
      );
    await view.settle();
    expect(document.activeElement).toBe(view.item("permission:alice"));
    await view.click("permission:alice");
    await view.click("permission:send:alice");
    expect(onMemberChange).toHaveBeenCalledExactlyOnceWith("alice", true);
  });

  it("shows a draft and its owner to someone who may not change it", async () => {
    const view = await mountSharing({
      session: sharingSession({
        visibility: "draft",
        sharingRole: "member",
        owner: { actor: sharingOwner },
      }),
      ownerViewing: false,
      personActivity: { basePath: "", navigate: vi.fn() },
      showOwner: true,
    });
    expect(view.panel).toBeNull();
    expect(view.part("draft-indicator")?.querySelector("svg")).not.toBeNull();
    expect(view.part("draft-indicator")?.textContent?.trim()).toBe("");
    const link = view.root.querySelector<HTMLAnchorElement>("a.person-activity-avatar-link");
    expect(link?.querySelector("openclaw-session-owner-chip")).not.toBeNull();
    expect(link?.getAttribute("href")).toBe("/activity/owner");
    expect(link?.tabIndex).toBe(0);
    expect(link?.hasAttribute("aria-hidden")).toBe(false);
  });

  it("says why nothing can be changed", async () => {
    const onVisibilityChange = vi.fn();
    const onMemberChange = vi.fn();
    const view = await mountSharing({
      session: sharingSession({ visibility: "read-only" }),
      state: sharingState({
        members: [{ identityId: "alice", addedBy: "owner", addedAt: 1 }],
        permissions: [
          { identityId: "alice", level: "send", options: READ_SEND },
          { identityId: "bob", level: "read", options: READ_SEND },
        ],
        identities: [human("alice", "Alice"), human("bob", "Bob")],
        allowedVisibilities: ["shared", "read-only"],
      }),
      visibilityDisabledReason: "Requires write",
      memberAddDisabledReason: "Requires write",
      memberRemoveDisabledReason: "Requires write",
      onVisibilityChange,
      onMemberChange,
    });
    for (const id of ["alice", "bob"]) {
      const member = view.item(`permission:${id}`)!;
      expect(member.disabled).toBe(true);
      expect(member.title).toBe("Requires write");
      member.click();
    }
    await view.click("access");
    expect(view.item("visibility:read-only")?.title).toBe("Requires write");
    view.item("visibility:shared")?.click();
    await view.settle();
    expect(onVisibilityChange).not.toHaveBeenCalled();
    expect(onMemberChange).not.toHaveBeenCalled();
  });

  it("does not open without the gateway", async () => {
    const onOpen = vi.fn();
    const view = await mountSharing({ openDisabledReason: "Connect to the Gateway", onOpen });
    expect(view.trigger()?.disabled).toBe(true);
    expect(view.trigger()?.title).toBe("Connect to the Gateway");
    view.trigger()?.click();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("works without a list of people", async () => {
    const onVisibilityChange = vi.fn();
    const props = sharingProps({
      allowedVisibilities: ["shared", "read-only"],
      membersAvailable: false,
      onVisibilityChange,
    });
    const view = await mountSharing(props);
    expect(view.root.textContent).not.toContain("Permissions");
    await view.select("visibility:read-only");
    expect(onVisibilityChange).toHaveBeenCalledWith("read-only");
    await view.update({ ...props, state: { loading: false, error: "Visibility update rejected" } });
    const error = view.part("sharing-status--error");
    expect(error?.textContent).toContain("Visibility update rejected");
    expect(error?.getAttribute("role")).toBe("alert");
  });

  it("keeps the rows of a change that failed, and goes back after one that worked", async () => {
    const first = Promise.withResolvers<ChatSessionSharingOutcome>();
    const second = Promise.withResolvers<ChatSessionSharingOutcome>();
    const view = await mountSharing({
      allowedVisibilities: ["shared", "read-only"],
      onVisibilityChange: vi
        .fn()
        .mockReturnValueOnce(first.promise)
        .mockReturnValueOnce(second.promise),
    });
    const button = await view.select("visibility:read-only");
    expect(button.disabled).toBe(true);
    first.reject(new Error("Sharing command rejected"));
    await view.until(() => {
      expect(view.root.querySelector('[role="alert"]')?.textContent).toContain(
        "Sharing command rejected",
      );
      expect(button.disabled).toBe(false);
    });
    button.click();
    await view.settle();
    expect(view.root.querySelector('[role="alert"]')).toBeNull();
    expect(view.item("visibility:read-only")).toBe(button);
    expect(button.disabled).toBe(true);
    second.resolve({ status: "success" });
    await view.until(() => expect(view.item("access")).not.toBeNull());
    expect(document.activeElement).toBe(view.item("access"));
  });

  it("starts again for another session", async () => {
    const view = await mountSharing({ allowedVisibilities: ["shared", "draft"] });
    await view.click("access");
    await view.update(
      sharingProps({
        session: sharingSession({ sessionId: "another" }),
        allowedVisibilities: ["shared", "draft"],
      }),
    );
    expect(view.item("access:back")).toBeNull();
    expect(view.item("access")).not.toBeNull();
  });
});
