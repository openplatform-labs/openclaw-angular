import {
  Component,
  computed,
  inject,
  InjectionToken,
  signal,
  type WritableSignal,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { buildLocalUserMessage } from "@ui/pages/chat/user-message-content.ts";
import { expect, it, onTestFinished, vi } from "vitest";
import {
  prepareJsdomForComposer,
  provideComposerApplication,
} from "../../../chat/composer/shell/testing/composer-page";
import type { DraftCompletion, NewSessionDraftPageView } from "../submission/draft-page-view";
import { NewSessionBody } from "./new-session-body";

prepareJsdomForComposer();

type State = {
  readonly error?: string | null;
  readonly pendingMessage?: ReturnType<typeof buildLocalUserMessage> | null;
  readonly userId?: string | null;
  readonly completion?: DraftCompletion;
  readonly statusLabel?: string;
  readonly submitting: boolean;
};
const STATE = new InjectionToken<WritableSignal<State>>("BodyState");

@Component({
  imports: [NewSessionBody],
  template: `
    <app-new-session-body
      [view]="view"
      [submitting]="state().submitting"
      [openImage]="openImage"
      [draft]="draft"
    />
    <ng-template #draft><textarea aria-label="Draft message"></textarea></ng-template>
  `,
})
class Host {
  readonly state = inject(STATE);
  readonly openImage = vi.fn();
  // SAFETY: the body reads only these members.
  readonly view = {
    error: computed(() => this.state().error ?? null),
    pendingMessage: computed(() => this.state().pendingMessage ?? null),
    userId: computed(() => this.state().userId ?? null),
    completion: computed(() => this.state().completion),
    statusLabel: computed(() => this.state().statusLabel),
  } as unknown as NewSessionDraftPageView;
}

async function mount(initial: State) {
  provideComposerApplication();
  const state = signal(initial);
  TestBed.configureTestingModule({ providers: [{ provide: STATE, useValue: state }] });
  const fixture = TestBed.createComponent(Host);
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  onTestFinished(() => {
    fixture.destroy();
    root.remove();
  });
  const settle = async () => {
    TestBed.tick();
    await vi.dynamicImportSettled();
    TestBed.tick();
  };
  await settle();
  return {
    root,
    settle,
    set: async (next: Partial<State>) => {
      state.update((current) => ({ ...current, ...next }));
      await settle();
    },
    eventually: (check: () => void) =>
      vi.waitFor(async () => {
        await settle();
        check();
      }),
  };
}

it.each([
  { userId: "profile-alex", placement: "gutter" },
  { userId: null, placement: "footer" },
])("shows the picture of the user in the $placement at once", async ({ userId, placement }) => {
  const avatarUrl = "/api/users/profile-alex/avatar?v=1";
  const { root, eventually } = await mount({
    pendingMessage: buildLocalUserMessage({
      createdAt: 1,
      text: "Hello from Alex",
      sender: {
        identity: { type: "profile", id: "profile-alex" },
        name: "Alex",
        profileAvatarUrl: avatarUrl,
      },
    }),
    userId,
    submitting: true,
  });
  await eventually(() => {
    const group = root.querySelector(".chat-group.user");
    const place = placement === "gutter" ? ".chat-avatar-slot" : ".chat-group-footer__meta";
    expect(group?.querySelector(`${place} img`)?.getAttribute("src")).toBe(avatarUrl);
    expect(group?.classList).toContain("chat-group--with-footer");
    expect(group?.querySelector(":scope > .chat-group-footer")).not.toBeNull();
    expect(group?.closest(".chat-thread--direct") !== null).toBe(placement === "footer");
  });
});

it("keeps a message without a sender in the footer layout for a signed-in viewer", async () => {
  const { root, eventually } = await mount({
    pendingMessage: buildLocalUserMessage({ createdAt: 1, text: "Hello" }),
    userId: "profile-alex",
    submitting: true,
  });
  await eventually(() => {
    const group = root.querySelector(".chat-group.user");
    expect(group?.closest(".chat-thread--direct")).not.toBeNull();
    expect(group?.querySelector(":scope > .chat-group-footer")).not.toBeNull();
    expect(group?.querySelector(".chat-avatar-slot")).toBeNull();
    expect(root.querySelector(".chat-working-indicator")).not.toBeNull();
  });
  expect(root.querySelector("textarea")).toBeNull();
});

it("locks the draft that came back until the submission settles, and hides secrets", async () => {
  const { root, set } = await mount({
    error: "Failed to create session: Authorization: Bearer sk-ant-api03-secretsecretsecretsecret",
    submitting: true,
  });
  const scroll = root.querySelector(".new-session-page__scroll");
  expect(scroll?.hasAttribute("inert")).toBe(true);
  expect(scroll?.getAttribute("aria-busy")).toBe("true");
  expect(root.querySelector("[role=alert]")?.textContent).toContain("Failed to create session");
  expect(root.textContent).not.toContain("secretsecretsecretsecret");
  await set({ submitting: false });
  expect(scroll?.hasAttribute("inert")).toBe(false);
  expect(scroll?.getAttribute("aria-busy")).toBe("false");
  expect(root.querySelector("textarea")).not.toBeNull();
});

it("replaces the progress with a way to open the session, above the next draft", async () => {
  const open = vi.fn();
  const { root, set, eventually } = await mount({
    pendingMessage: buildLocalUserMessage({ createdAt: Date.now(), text: "Start working" }),
    submitting: true,
    statusLabel: "Cloning the repository",
  });
  await eventually(() => expect(root.querySelector(".chat-working-indicator")).not.toBeNull());
  expect(root.querySelector(".sr-only")?.textContent).toBe("Cloning the repository");
  await set({ completion: { label: "Session ready", disabled: false, open } });
  await eventually(() => {
    expect(root.querySelector(".chat-working-indicator")).toBeNull();
    expect(root.querySelector(".sr-only")?.textContent).toBe("Session ready");
  });
  const button = [...root.querySelectorAll("button")].find(
    (element) => element.textContent.trim() === "Open session",
  );
  button?.click();
  expect(open).toHaveBeenCalledOnce();
  expect(root.querySelector("textarea")).not.toBeNull();
});
