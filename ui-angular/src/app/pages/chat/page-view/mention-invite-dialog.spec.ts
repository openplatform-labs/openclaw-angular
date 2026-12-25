import { TestBed } from "@angular/core/testing";
import type { UsersMentionableResult } from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient, GatewayEventListener } from "@ui/api/gateway.ts";
import { startOpenClawIdFeatureLifetime } from "@ui/lib/openclaw-id/feature-lifetime.ts";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { installDialogDom, openModals } from "../../../shared/dialogs/testing/dialog-dom";
import { renderDialogPage } from "../../../shared/dialogs/testing/dialog-page";
import { showMentionInviteDialog } from "../../new-session/composer/menus/mention-invite";
import { ChatDialogs } from "./chat-dialogs";

type Person = UsersMentionableResult["users"][number];

const URL = "https://claw.test/join#synthetic";
const friend: Person = {
  profileId: "profile-a",
  displayName: "friend@example.test",
  online: false,
  invitePending: true,
};
const role = (name: string, admin = false) => ({
  name,
  defined: true,
  sessions: "invited",
  admin,
  requiresSandbox: false,
});

let dom: ReturnType<typeof installDialogDom>;
beforeEach(() => (dom = installDialogDom()));
afterEach(() => dom.restore());

/** The dialog as the composer opens it, for an OpenClaw ID with a membership list. */
async function openInvite(init: { email?: string; members?: unknown[]; roles?: unknown[] } = {}) {
  const page = await renderDialogPage(dom);
  TestBed.inject(ChatDialogs);
  onTestFinished(startOpenClawIdFeatureLifetime());
  const invite = { inviteId: "new", profileId: "profile-a" };
  const request = vi.fn(async (method: string, params: Record<string, unknown> = {}) => {
    if (method === "openclawId.status") {
      return { link: { linked: true, clawId: "claw-2" } };
    }
    return params["action"] === "list"
      ? {
          clawId: "claw-2",
          role: "owner",
          members: init.members ?? [],
          invites: [{ ...invite, kind: "member", expiresAtMs: Date.now() + 3_600_000 }],
          revision: 8,
          digest: "current",
          roles: init.roles ?? [role("guest")],
        }
      : { ...invite, url: URL, expiresAt: Math.floor(Date.now() / 1000) + 3600 };
  });
  const events = new Set<GatewayEventListener>();
  let directory: ((state: "offline" | "connected" | "changed") => void) | undefined;
  const resolvePerson = vi.fn(async (): Promise<Person | undefined> => friend);
  const result = showMentionInviteDialog({
    // SAFETY: the dialog only calls request().
    client: { request } as unknown as GatewayBrowserClient,
    email: init.email ?? "",
    resolvePerson,
    subscribeEvents: (listener) => {
      events.add(listener);
      return () => events.delete(listener);
    },
    subscribeDirectory: (listener) => {
      directory = listener;
      return () => {
        directory = undefined;
      };
    },
  });
  await page.settle();
  const dialog = () => document.querySelector<HTMLElement>("app-mention-invite-dialog");
  const field = () => dialog()?.querySelector("cds-text-input");
  return {
    ...page,
    result,
    resolvePerson,
    dialog,
    field,
    text: () => dialog()?.textContent?.replace(/\s+/gu, " ") ?? "",
    alert: () => dialog()?.querySelector('[role="alert"]')?.textContent?.trim(),
    invited: () => request.mock.calls.filter(([, params]) => params?.["action"] === "inviteMember"),
    button: (name: string) =>
      [...(dialog()?.querySelectorAll("button") ?? [])].find(
        (button) => (button.getAttribute("aria-label") ?? button.textContent?.trim()) === name,
      ),
    write: async (value: string) => {
      const input = field()!;
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
      await page.settle();
    },
    directoryChanged: async (state: "offline" | "connected" | "changed") => {
      directory?.(state);
      await page.settle();
    },
    listens: () => events.size > 0 || directory !== undefined,
  };
}

it("invites by email, shows the link, and mentions the person", async () => {
  // jsdom does not pass the focus on into the shadow root of the field.
  const focus = vi.spyOn(HTMLElement.prototype, "focus");
  const view = await openInvite();
  expect(openModals()).toHaveLength(1);
  expect(view.field()?.label).toBe("Email address to invite");
  expect(focus.mock.contexts).toContain(view.field());
  expect(view.button("Create invite link")?.disabled).toBe(true);
  await view.write("friend@example.test");
  view.button("Create invite link")?.click();
  await view.settle();
  expect(view.invited()).toHaveLength(1);
  expect(view.text()).toContain("Invitation for friend@example.test");
  expect(view.dialog()?.querySelector("code")?.textContent).toBe(URL);
  expect(view.dialog()?.querySelector('p[role="status"]')?.textContent).toContain(
    "Send this link privately",
  );
  expect(view.button("Copy link")).toBeDefined();
  expect(view.button("Close")).toBeUndefined();
  view.button("Mention them")?.click();
  await expect(view.result).resolves.toEqual(friend);
  await view.settle();
  expect(openModals()).toHaveLength(0);
  expect(document.activeElement).toBe(view.trigger);
  expect(view.listens()).toBe(false);
});

it("asks again before an administrator or somebody who is a member already", async () => {
  const view = await openInvite({
    email: "friend@example.test",
    members: [{ email: "Friend@example.test", displayName: "Friend" }],
    roles: [role("operator", true)],
  });
  view.button("Create invite link")?.click();
  await view.settle();
  expect(view.text()).toContain("Friend is already a member of this claw.");
  view.button("Create a new link anyway")?.click();
  await view.settle();
  expect(view.dialog()?.querySelectorAll('[role="note"]')).toHaveLength(2);
  expect(view.invited()).toEqual([]);
  view.button("Invite as administrator")?.click();
  await view.settle();
  expect(view.invited()).toHaveLength(1);
});

it("hides the link while offline, and keeps the focus in the dialog", async () => {
  const view = await openInvite({ email: "friend@example.test" });
  view.button("Create invite link")?.click();
  await view.settle();
  view.button("Copy link")?.focus();
  await view.directoryChanged("offline");
  expect(view.dialog()?.querySelector("code")).toBeNull();
  expect(view.dialog()?.querySelector('p[role="status"]')?.textContent).toBe(
    "Reconnect to check this invitation.",
  );
  expect(document.activeElement).toBe(view.dialog()?.querySelector("h2"));
  await view.directoryChanged("changed");
  await expect(view.result).resolves.toBeUndefined();
});

it("says when the person cannot be mentioned here, and leaves without one", async () => {
  const view = await openInvite({ email: "friend@example.test" });
  view.resolvePerson.mockResolvedValue(undefined);
  view.button("Create invite link")?.click();
  await view.settle();
  expect(view.alert()).toBe("This person is not available to mention in this conversation.");
  expect(view.button("Mention them")).toBeUndefined();
  view.button("Close")?.click();
  await expect(view.result).resolves.toBeUndefined();
});
