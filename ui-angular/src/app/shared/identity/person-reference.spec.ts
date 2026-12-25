import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { AuthenticatedUser } from "@ui/app/user-profile.ts";
import { i18n } from "@ui/i18n/lib/translate.ts";
import {
  SESSION_NAVIGATION_INTENT_EVENT,
  type SessionNavigationIntent,
} from "@ui/lib/sessions/navigation-handoff.ts";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { point, press, renderPage, wait } from "../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { ownerProfiles } from "../session-actions/testing/menu-harness";
import { PersonReference } from "./person-reference";
import { createIdentityContext, type IdentityContextOptions } from "./testing/identity-context";

prepareJsdomForPopovers();

const SESSION = "agent:main:welcome-sam";
const JOSH = {
  users: [
    { profileId: "profile-joshua", displayName: "Joshua", online: false },
    { profileId: "profile-josh", displayName: "Josh", online: true },
  ],
  truncated: false,
};

@Component({
  imports: [PersonReference],
  template: `
    @if (first()) {
      <app-person-reference id="first" [profileId]="profileId()" [label]="label()" />
    }
    <app-person-reference id="second" profileId="profile-bob" label="Bob" />
    <section [attr.data-chat-session-key]="sessionKey()">
      <app-person-reference id="mention" [profileId]="mentionedId()" [label]="mention()" />
    </section>
    <button id="outside">Outside</button>
  `,
})
class Host {
  readonly first = signal(true);
  readonly profileId = signal("profile-alice");
  readonly label = signal("Alice");
  readonly sessionKey = signal<string | null>(SESSION);
  readonly mentionedId = signal("profile-josh");
  readonly mention = signal("@josh");
}

type Answer = (method: string, params: unknown) => unknown;
const people: Answer = (method) =>
  method === "users.list" ? ownerProfiles("Alice", "Bob") : new Promise(() => undefined);

const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');
const heading = () => dialog()?.querySelector("h2")?.textContent;
const status = () => dialog()?.querySelector('[role="status"]')?.textContent.trim();
const trigger = (id: string) => document.querySelector<HTMLButtonElement>(`#${id} button`)!;

async function render(options: IdentityContextOptions | null = {}, answer: Answer = people) {
  const request = vi.fn(answer);
  const app = createIdentityContext({ ...options, request });
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: options && app.context }],
  });
  const page = await renderPage(Host);
  const calls = (method: string) =>
    request.mock.calls.filter(([name]) => name === method).map(([, params]) => params);
  return { ...app, ...page, calls, request };
}

afterEach(() => TestBed.resetTestingModule());

describe("PersonReference", () => {
  it("shows a person's card, one at a time, from a single read of the directory", async () => {
    const pending = Promise.withResolvers<unknown>();
    const { calls, settle } = await render({}, () => pending.promise);
    trigger("first").click();
    const first = dialog()!;
    expect(status()).toBe("Loading…");
    expect(trigger("first").getAttribute("aria-expanded")).toBe("true");
    trigger("second").click();
    expect(first.isConnected).toBe(false);
    expect(trigger("first").getAttribute("aria-expanded")).toBe("false");
    expect(dialog()!.getAttribute("aria-label")).toBe("Activity for Bob");
    await vi.dynamicImportSettled();
    pending.resolve(ownerProfiles("Alice", "Bob"));
    await vi.waitFor(() => expect(heading()).toBe("Bob"));
    await settle();
    expect(calls("users.list")).toHaveLength(1);
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    trigger("second").click();
    expect(dialog()).toBeNull();
  });

  it("opens for the resting mouse, stays while it is on the card, and closes behind it", async () => {
    await render();
    point(trigger("first"), "pointerenter");
    await wait(100);
    expect(dialog()).toBeNull();
    point(trigger("first"), "pointerleave");
    await wait(300);
    expect(dialog()).toBeNull();
    point(trigger("first"), "pointerenter");
    await vi.waitFor(() => expect(dialog()).not.toBeNull());
    point(trigger("first"), "pointerleave", { relatedTarget: dialog() });
    point(dialog()!, "pointerenter");
    await wait(300);
    expect(dialog()).not.toBeNull();
    point(dialog()!, "pointerleave");
    await vi.waitFor(() => expect(dialog()).toBeNull());
    expect(trigger("first").getAttribute("aria-haspopup")).toBe("dialog");
    // A finger clicks, it does not rest.
    point(trigger("first"), "pointerenter", { pointerType: "touch" });
    await wait(300);
    expect(dialog()).toBeNull();
  });

  it("opens with the focus and closes with Escape, a press or the focus elsewhere", async () => {
    const { get } = await render();
    trigger("first").focus();
    expect(dialog()).not.toBeNull();
    press("Escape");
    expect(dialog()).toBeNull();
    trigger("second").focus();
    expect(dialog()!.getAttribute("aria-label")).toBe("Activity for Bob");
    get("#outside").focus();
    expect(dialog()).toBeNull();
    trigger("second").click();
    point(get("#outside"), "pointerdown");
    expect(dialog()).toBeNull();
  });

  it("closes with the page, the connection and the mention it belongs to", async () => {
    const { emit, goTo, host, settle } = await render();
    const show = () => {
      trigger("first").click();
      expect(dialog()).not.toBeNull();
    };
    show();
    goTo("/settings");
    expect(dialog()).toBeNull();
    show();
    emit({ phase: "reconnecting" });
    expect(dialog()).toBeNull();
    emit({ phase: "connected" });
    show();
    host.profileId.set("profile-alicia");
    await settle();
    expect(dialog()).toBeNull();
    show();
    host.first.set(false);
    await settle();
    expect(dialog()).toBeNull();
  });

  it("follows the name of the mention without a new card", async () => {
    const { host, settle } = await render(null);
    trigger("first").click();
    const card = dialog();
    host.label.set("Alicia");
    await settle();
    expect(dialog()).toBe(card);
    expect(card!.getAttribute("aria-label")).toBe("Activity for Alicia");
    expect(trigger("first").getAttribute("aria-label")).toBe("Activity for Alicia");
  });

  it("listens to the connection only while a card is open", async () => {
    const { context } = await render();
    const { gateway } = context;
    let listeners = 0;
    const { subscribe } = gateway;
    gateway.subscribe = (listener) => {
      listeners += 1;
      const stop = subscribe(listener);
      return () => {
        listeners -= 1;
        stop();
      };
    };
    trigger("first").click();
    await vi.dynamicImportSettled();
    await vi.waitFor(() => expect(heading()).toBe("Alice"));
    expect(listeners).toBeGreaterThan(0);
    press("Escape");
    expect(dialog()).toBeNull();
    // The shared directory keeps its own.
    const shared = listeners;
    trigger("first").click();
    await vi.waitFor(() => expect(heading()).toBe("Alice"));
    press("Escape");
    expect(listeners).toBe(shared);
  });

  it("does not come back when it was closed while it loaded", async () => {
    const pending = Promise.withResolvers<unknown>();
    await render({}, () => pending.promise);
    trigger("first").click();
    const card = dialog()!;
    press("Escape");
    pending.resolve(ownerProfiles("Alice"));
    await vi.dynamicImportSettled();
    await wait(20);
    expect(dialog()).toBeNull();
    expect(card.isConnected).toBe(false);
  });

  it("says in the language of the interface that nobody could be loaded", async () => {
    const { settle } = await render(null);
    trigger("first").click();
    await vi.waitFor(() => expect(status()).toBe("Couldn’t load people. Try again."));
    const card = dialog();
    const locale = i18n.getLocale();
    onTestFinished(async () => void (await i18n.setLocale(locale)));
    await i18n.setLocale("de");
    await settle();
    expect(dialog()).toBe(card);
    expect(card!.getAttribute("aria-label")).toBe("Aktivität von Alice");
  });

  it("keeps the @ for copied text, but not for the eye or a screen reader", async () => {
    await render();
    const mention = trigger("mention");
    expect(mention.textContent).toBe("@josh");
    expect(mention.querySelector(".markdown-person-reference__prefix")!.ariaHidden).toBe("true");
    expect(
      mention.querySelector<HTMLElement>(".markdown-person-reference__avatar")!.dataset["initials"],
    ).toBe("J");
  });
});

describe("a session of the card", () => {
  const review = {
    key: "agent:main:review",
    label: "Review launch notes",
    kind: "direct",
    updatedAt: 1,
    createdActor: {
      type: "human",
      id: "profile-alice",
      identity: { type: "profile", id: "profile-alice" },
    },
  } as GatewaySessionRow;

  it.each(["immediate", "deferred", "reconnected"] as const)("opens: %s", async (mode) => {
    let intent: SessionNavigationIntent | undefined;
    const hold = (event: Event) => {
      event.preventDefault();
      intent = (event as CustomEvent<SessionNavigationIntent>).detail;
    };
    if (mode !== "immediate") {
      addEventListener(SESSION_NAVIGATION_INTENT_EVENT, hold);
      onTestFinished(() => removeEventListener(SESSION_NAVIGATION_INTENT_EVENT, hold));
    }
    const navigate = vi.fn();
    const { context, emit } = await render({ navigate, sessions: [review] });
    trigger("first").click();
    const link = await vi.waitFor(() => {
      const found = dialog()?.querySelector<HTMLElement>(".person-activity-card__session");
      expect(found?.textContent).toContain("Review launch notes");
      return found!;
    });
    link.click();
    expect(dialog()).toBeNull();
    if (mode !== "immediate") {
      expect(navigate).not.toHaveBeenCalled();
      if (mode === "reconnected") {
        const { hello } = context.gateway.snapshot;
        emit({ phase: "reconnecting" });
        emit({ phase: "connected", hello: { ...hello! } });
      }
      expect(intent!.commit()).toBe(mode === "deferred");
    }
    if (mode === "reconnected") {
      expect(navigate).not.toHaveBeenCalled();
    } else {
      expect(navigate).toHaveBeenCalledExactlyOnceWith("chat", { pathname: "/chat/main/review" });
    }
  });
});

describe("a guest", () => {
  const self: AuthenticatedUser = {
    id: "profile-sam",
    identity: { type: "profile", id: "profile-sam" },
    name: "Sam",
  };
  async function renderGuest(
    answer: () => unknown = () => JOSH,
    methods = ["users.mentionable", "sessions.create"],
  ) {
    const page = await render(
      { agents: [{ id: "main" }], methods, scopes: ["operator.sessions.write"] },
      (method) => (method === "users.mentionable" ? answer() : ownerProfiles("Ada")),
    );
    page.emit({ selfUser: self });
    await page.settle();
    return page;
  }

  it("finds a mentioned person among those of the session, once", async () => {
    const { calls } = await renderGuest();
    trigger("mention").click();
    await vi.waitFor(() => expect(heading()).toBe("Josh"));
    press("Escape");
    trigger("mention").click();
    await vi.waitFor(() => expect(heading()).toBe("Josh"));
    expect(calls("users.list")).toEqual([]);
    expect(calls("users.mentionable")).toEqual([{ sessionKey: SESSION, query: "josh" }]);
  });

  it("asks the selected agent outside a session", async () => {
    const { calls, host, settle } = await renderGuest();
    host.sessionKey.set(null);
    await settle();
    trigger("mention").click();
    await vi.waitFor(() => expect(heading()).toBe("Josh"));
    expect(calls("users.mentionable")).toEqual([{ agentId: "main", query: "josh" }]);
  });

  it.each(["themselves", "someone who is gone", "someone the gateway refuses to name"] as const)(
    "sees the name of the mention for %s",
    async (who) => {
      const { calls, host, settle } = await renderGuest(() =>
        who.includes("refuses") ? Promise.reject(new Error("forbidden")) : JOSH,
      );
      const isSelf = who === "themselves";
      host.mentionedId.set(isSelf ? "profile-sam" : "profile-renamed");
      host.mention.set(isSelf ? "@Sam" : "@Old Name");
      await settle();
      trigger("mention").click();
      await vi.waitFor(() => expect(heading()).toBe(isSelf ? "Sam" : "Old Name"));
      expect(dialog()!.textContent).not.toContain("Couldn’t load people");
      expect(calls("users.mentionable")).toHaveLength(isSelf ? 0 : 1);
    },
  );

  it("is not what a member of the staff is: the directory decides", async () => {
    const { calls } = await render();
    trigger("mention").click();
    await vi.waitFor(() => expect(status()).toBe("Couldn’t load people. Try again."));
    expect(calls("users.list").length).toBeGreaterThan(0);
    expect(calls("users.mentionable")).toEqual([]);
  });
});
