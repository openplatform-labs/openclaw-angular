import { type Signal, signal, type WritableSignal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import type {
  ChatSessionSharingProps,
  PreparedChatSessionSharing,
} from "../../../../pages/chat/session-features/substitutes/session-sharing-shared";
import { ChatSessionSharing } from "../chat-session-sharing";

export type SharingSession = NonNullable<ChatSessionSharingProps["session"]>;
export type SharingResult = NonNullable<NonNullable<ChatSessionSharingProps["state"]>["result"]>;

/** Test and gallery support only. */
export const sharingSession = (patch: Partial<SharingSession> = {}): SharingSession => ({
  key: "agent:main:main",
  sessionId: "original",
  kind: "direct",
  updatedAt: 1,
  visibility: "shared",
  sharingRole: "owner",
  ...patch,
});

export const sharingState = (result: Partial<SharingResult> = {}, loading = false) => ({
  loading,
  result: {
    sessionKey: "agent:main:main",
    members: [],
    identities: [],
    permissions: [],
    role: "owner",
    allowedVisibilities: ["shared"],
    ...result,
  } satisfies SharingResult,
});

export const sharingProps = (
  patch: Partial<ChatSessionSharingProps> = {},
): ChatSessionSharingProps => ({
  session: sharingSession(),
  state: undefined,
  onOpen: vi.fn(),
  onVisibilityChange: vi.fn(),
  onMemberChange: vi.fn(),
  ...patch,
});

export const human = (id: string, label: string) => ({ type: "human" as const, id, label });
export const sharingOwner = {
  type: "human",
  id: "owner",
  identity: { type: "profile", id: "owner" },
  label: "Owner",
} as const;
export const publicShare = { token: `v1.${"a".repeat(96)}`, createdAt: 1 };

export const success = () => vi.fn(async () => ({ status: "success" as const }));

export const preparedSharing = (
  patch: Partial<PreparedChatSessionSharing> = {},
): PreparedChatSessionSharing => ({
  session: sharingSession(),
  state: sharingState({
    allowedVisibilities: ["shared", "read-only", "suggest", "draft"],
    owner: human("owner", "Owner"),
    identities: [human("member", "Pat Member")],
    permissions: [{ identityId: "member", level: "read", options: ["read", "send"] }],
  }),
  onOpen: vi.fn(),
  onVisibilityChange: success(),
  onMemberChange: success(),
  onPublicShareChange: vi.fn(async () => ({ status: "cancelled" as const })),
  onCopyPublicLink: success(),
  ...patch,
});

export async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let round = 0; round < 4; round += 1) {
    await fixture.whenStable();
  }
}

/** Runs `create` with a source that the test can change. */
export function withSource<T, R>(
  initial: T,
  create: (source: Signal<T>) => R,
): { readonly source: WritableSignal<T>; readonly made: R } {
  const source = signal(initial);
  return { source, made: TestBed.runInInjectionContext(() => create(source)) };
}

/** The control of the header, with the panel opened when it can be. */
export async function mountSharing(patch: Partial<ChatSessionSharingProps> = {}, open = true) {
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: {} }],
  });
  const fixture = TestBed.createComponent(ChatSessionSharing);
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  onTestFinished(() => {
    fixture.destroy();
    root.remove();
  });
  const props = sharingProps(patch);
  fixture.componentRef.setInput("sharing", props);
  await settle(fixture);
  const item = (value: string) =>
    root.querySelector<HTMLButtonElement>(`button[data-value="${value}"]`);
  const view = {
    fixture,
    root,
    props,
    item,
    part: (name: string) => root.querySelector<HTMLElement>(`.chat-pane__${name}`),
    get panel() {
      return root.querySelector<HTMLElement>(".chat-pane__sharing-panel")!;
    },
    trigger: () => root.querySelector<HTMLButtonElement>(".chat-pane__sharing-trigger"),
    settle: () => settle(fixture),
    until: (check: () => void) =>
      vi.waitFor(async () => {
        await settle(fixture);
        check();
      }),
    async update(next: ChatSessionSharingProps) {
      fixture.componentRef.setInput("sharing", next);
      await settle(fixture);
    },
    async open() {
      const trigger = view.trigger();
      if (trigger && !trigger.disabled && !view.panel.matches(":popover-open")) {
        trigger.click();
        await view.until(() => {
          if (!item("access") && !item("access:back")) {
            throw new Error("The panel has no rows yet");
          }
        });
      }
    },
    async click(value: string) {
      const button = item(value);
      if (!button) {
        const values = [...root.querySelectorAll<HTMLElement>("[data-value]")];
        throw new Error(`No ${value} among ${values.map((row) => row.dataset["value"])}`);
      }
      button.click();
      await settle(fixture);
      return button;
    },
    /** As a person does it: the kinds of access are on a page of their own. */
    async select(value: string) {
      await view.open();
      if (value.startsWith("visibility:") && !item("access:back")) {
        await view.click("access");
      }
      return view.click(value);
    },
  };
  if (open) {
    await view.open();
  }
  return view;
}
