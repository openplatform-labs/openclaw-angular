import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { expect, it, onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import type {
  ChatSessionSharingOutcome,
  PreparedChatSessionSharing,
} from "../../../pages/chat/session-features/substitutes/session-sharing-shared";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { ChatSessionAccessMobile, ChatSessionSharingMobile } from "./chat-session-sharing-mobile";
import {
  type ChatSessionSharingMobileAdapter,
  createChatSessionSharingMobileAdapter,
} from "./chat-session-sharing-mobile-adapter";
import {
  human,
  preparedSharing,
  settle,
  sharingSession,
  sharingState,
  withSource,
} from "./testing/sharing-fixture";

prepareJsdomForPopovers();
prepareJsdomForCarbon();

@Component({
  imports: [ChatSessionAccessMobile, ChatSessionSharingMobile],
  template: `
    @if (page() === "access") {
      <app-chat-session-access-mobile [access]="adapter().access()" />
    } @else {
      <app-chat-session-sharing-mobile [sharing]="adapter().sharing()" />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SharingPageTest {
  readonly adapter = input.required<ChatSessionSharingMobileAdapter>();
  readonly page = input<"sharing" | "access">("sharing");
}

async function mount(initial: PreparedChatSessionSharing, page: "sharing" | "access" = "sharing") {
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: {} }],
  });
  const navigation = {
    onOpenSharing: vi.fn(),
    onOpenAccess: vi.fn(),
    onApplied: vi.fn(),
  };
  let target: object | undefined = {};
  const { source, made: adapter } = withSource(initial, (read) =>
    createChatSessionSharingMobileAdapter(read, { ...navigation, accessTarget: () => target }),
  );
  const fixture = TestBed.createComponent(SharingPageTest);
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  onTestFinished(() => {
    fixture.destroy();
    root.remove();
  });
  fixture.componentRef.setInput("adapter", adapter);
  fixture.componentRef.setInput("page", page);
  await settle(fixture);
  const query = (text: string) =>
    [...document.querySelectorAll<HTMLButtonElement>("button, [role=menuitemradio]")].find(
      (button) => (button.getAttribute("aria-label") ?? button.textContent)?.includes(text),
    );
  const view = {
    ...navigation,
    adapter,
    root,
    source,
    query,
    button(text: string) {
      const found = query(text);
      if (!found) {
        throw new Error(`No button "${text}" in ${root.textContent}`);
      }
      return found;
    },
    alert: () => root.querySelector('[role="alert"]')?.textContent?.trim(),
    settle: () => settle(fixture),
    async click(text: string) {
      const button = view.button(text);
      button.click();
      await settle(fixture);
      return button;
    },
    async update(patch: Partial<PreparedChatSessionSharing>) {
      source.update((props) => ({ ...props, ...patch }));
      await settle(fixture);
    },
    leave: () => {
      target = {};
    },
  };
  return view;
}

const READ_ONLY = sharingSession({ visibility: "read-only" });

it("keeps the kinds of access until one was accepted", async () => {
  const onVisibilityChange = vi.fn<PreparedChatSessionSharing["onVisibilityChange"]>();
  const view = await mount(preparedSharing({ onVisibilityChange }), "access");
  const draft = view.button("Draft");
  for (const outcome of [
    new Error("Visibility command failed"),
    { status: "cancelled" },
    { status: "failed", error: "Rejected" },
    { status: "success" },
  ] satisfies (ChatSessionSharingOutcome | Error)[]) {
    const pending = Promise.withResolvers<ChatSessionSharingOutcome>();
    onVisibilityChange.mockReturnValueOnce(pending.promise);
    await view.click("Draft");
    expect(onVisibilityChange).toHaveBeenLastCalledWith("draft");
    expect(draft.disabled).toBe(true);
    expect(view.alert()).toBeUndefined();
    if (outcome instanceof Error) {
      pending.reject(outcome);
    } else {
      pending.resolve(outcome);
    }
    await vi.waitFor(async () => {
      await view.settle();
      expect(draft.disabled).toBe(false);
    });
    expect(view.button("Draft")).toBe(draft);
    expect(view.alert()).toBe(outcome instanceof Error ? outcome.message : undefined);
    const applied = !(outcome instanceof Error) && outcome.status === "success";
    expect(view.onApplied).toHaveBeenCalledTimes(applied ? 1 : 0);
  }
});

it.each(["page", "session"] as const)(
  "does not go back from another %s because of a late answer",
  async (replaced) => {
    const pending = Promise.withResolvers<ChatSessionSharingOutcome>();
    const lifetime = new AbortController();
    const view = await mount(
      preparedSharing({
        onVisibilityChange: vi.fn(() => pending.promise),
        operationSignal: lifetime.signal,
      }),
      "access",
    );
    await view.click("Draft");
    if (replaced === "page") {
      view.leave();
      pending.resolve({ status: "success" });
    } else {
      lifetime.abort();
      await view.update({
        operationSignal: new AbortController().signal,
        session: sharingSession({ sessionId: "replacement", visibility: "read-only" }),
      });
      expect(view.button("Read-only").getAttribute("aria-pressed")).toBe("true");
      expect(view.button("Draft").disabled).toBe(false);
      pending.reject(new Error("Retired update rejected"));
    }
    await pending.promise.catch(() => undefined);
    await view.settle();
    expect(view.onApplied).not.toHaveBeenCalled();
    expect(view.alert()).toBeUndefined();
  },
);

it("shows the people only where their access differs from that of everyone", async () => {
  const view = await mount(preparedSharing());
  for (const visibility of [undefined, "read-only", "shared", "suggest", "draft"] as const) {
    await view.update({ session: sharingSession({ visibility }) });
    const visible = visibility === "read-only" || visibility === "suggest";
    expect(view.root.textContent?.includes("Permissions")).toBe(visible);
    expect(Boolean(view.query("Pat Member, Can read"))).toBe(visible);
    expect(Boolean(view.query("Search people…"))).toBe(visible);
    expect(view.root.textContent).toContain("Session access");
    expect(view.root.textContent).toContain("Link sharing");
  }
});

it("changes the access of an invited person apart from the members", async () => {
  const onMemberAccessChange = vi.fn(async () => ({ status: "success" as const }));
  const view = await mount(
    preparedSharing({
      session: READ_ONLY,
      onMemberAccessChange,
      state: sharingState({
        identities: [human("member", "Pat Member")],
        members: [{ identityId: "member", addedBy: "owner", addedAt: 1, access: "send" }],
        permissions: [
          {
            identityId: "member",
            level: "send",
            options: ["read", "suggest", "send"],
            invitation: "member",
          },
        ],
      }),
    }),
  );
  const permission = await view.click("Pat Member, Can send");
  expect(permission.getAttribute("aria-expanded")).toBe("true");
  await view.click("Can suggest");
  expect(onMemberAccessChange).toHaveBeenCalledExactlyOnceWith("member", "suggest");
  expect(view.source().onMemberChange).not.toHaveBeenCalled();
});

it("moves the switch of the link only when the gateway did", async () => {
  const confirmation = Promise.withResolvers<ChatSessionSharingOutcome>();
  const onPublicShareChange = vi.fn(() => confirmation.promise);
  const view = await mount(preparedSharing({ session: READ_ONLY, onPublicShareChange }));
  const toggle = () =>
    view.root
      .querySelector("cds-toggle")
      ?.shadowRoot?.querySelector<HTMLElement>('[role="switch"]') ?? undefined;
  await vi.waitFor(() => expect(toggle()).toBeDefined());
  const checked = () => toggle()?.getAttribute("aria-checked") === "true";
  expect(checked()).toBe(false);
  toggle()?.click();
  await view.settle();
  expect(onPublicShareChange).toHaveBeenCalledExactlyOnceWith(true);
  expect(checked()).toBe(false);
  confirmation.resolve({ status: "cancelled" });
  await view.settle();
  expect(checked()).toBe(false);
  const url = "https://example.test/public/complete-session-link";
  await view.update({
    state: {
      ...sharingState({
        ...view.source().state?.result,
        publicShare: { token: "synthetic-public-token", createdAt: 1 },
      }),
      publicUrl: url,
    },
  });
  expect(checked()).toBe(true);
  const copy = await view.click("Copy public link");
  expect(copy.textContent).toContain(url);
  expect(view.source().onCopyPublicLink).toHaveBeenCalledOnce();
  await view.update({ session: sharingSession({ sharingRole: "member" }) });
  expect(view.adapter.available()).toBe(false);
  expect(view.root.querySelector("cds-toggle")?.disabled).toBe(true);
});

it("keeps the focus on a person while something changes", async () => {
  const view = await mount(preparedSharing({ session: READ_ONLY }));
  const state = view.source().state!;
  const permission = view.button("Pat Member, Can read");
  permission.focus();
  await view.update({ state: { ...state, loading: true } });
  expect(document.activeElement).toBe(permission);
  expect(permission.getAttribute("aria-disabled")).toBe("true");
  expect(permission.disabled).toBe(false);
  permission.click();
  await view.settle();
  expect(view.source().onMemberChange).not.toHaveBeenCalled();
  await view.update({ state });
  expect(permission.getAttribute("aria-disabled")).toBeNull();
  await view.click("Pat Member, Can read");
  await view.click("Can send");
  expect(view.source().onMemberChange).toHaveBeenCalledExactlyOnceWith("member", true);
  expect(view.query("Owner,")).toBeUndefined();
});

it("keeps the people while it reads them again, also when that fails", async () => {
  const read = Promise.withResolvers<void>();
  const ready = preparedSharing({ session: READ_ONLY });
  const view = await mount({ ...ready, state: { loading: false, read: read.promise } });
  const loading = () => view.root.querySelector('[role="status"][aria-label="Loading…"]');
  expect(loading()).not.toBeNull();
  expect(view.query("Pat Member, Can read")).toBeUndefined();
  await view.update({ state: ready.state });
  read.resolve();
  await vi.waitFor(async () => {
    await view.settle();
    expect(loading()).toBeNull();
  });
  const person = view.button("Pat Member, Can read");
  const refresh = Promise.withResolvers<void>();
  await view.update({ state: { ...ready.state!, loading: true, read: refresh.promise } });
  expect(view.button("Pat Member, Can read")).toBe(person);
  expect(loading()).toBeNull();
  await view.update({ state: { ...ready.state!, error: "Permission refresh failed" } });
  refresh.resolve();
  await view.settle();
  expect(view.alert()).toBe("Permission refresh failed");
  expect(view.button("Pat Member, Can read")).toBe(person);
});

it("shows what someone may use in this session, and takes it back", async () => {
  const onToolGrantRevoke = vi.fn(async () => ({ status: "success" as const }));
  const view = await mount(
    preparedSharing({
      onMemberAccessChange: vi.fn(async () => ({ status: "success" as const })),
      onToolGrantRevoke,
      state: sharingState({
        owner: human("owner", "Owner"),
        identities: [human("member", "Pat Member")],
        permissions: [
          {
            identityId: "member",
            invitation: "member",
            level: "send",
            options: ["read", "suggest", "send"],
          },
        ],
        toolGrants: [
          {
            identityId: "member",
            tool: "write",
            grantedBy: "owner",
            grantedAt: 1,
            actions: ["revoke"],
          },
        ],
      }),
    }),
  );
  expect(view.root.textContent).toContain("Allowed for this session");
  await view.click("Revoke write for Pat Member");
  expect(onToolGrantRevoke).toHaveBeenCalledExactlyOnceWith("member", "write");
  await view.update({ toolGrantRevokeDisabledReason: "Read only" });
  expect(view.button("Revoke write for Pat Member").disabled).toBe(true);
});

it("opens the pages only when they can be used", async () => {
  const view = await mount(preparedSharing());
  view.adapter.options().onOpen();
  expect(view.source().onOpen).toHaveBeenCalledOnce();
  expect(view.onOpenSharing).toHaveBeenCalledOnce();
  await view.click("Shared");
  expect(view.onOpenAccess).toHaveBeenCalledOnce();
  await view.update({ openDisabledReason: "Connect to the Gateway" });
  view.adapter.options().onOpen();
  expect(view.adapter.options().openDisabledReason).toBe("Connect to the Gateway");
  expect(view.onOpenSharing).toHaveBeenCalledOnce();
  expect(view.button("Shared").disabled).toBe(true);
});
