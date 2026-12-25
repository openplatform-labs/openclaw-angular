import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { SessionParticipant } from "@openclaw/gateway-protocol/schema/session-participant";
import type { AuthenticatedUser } from "@ui/app/user-profile.ts";
import type { PersonActivityRouting } from "@ui/components/person-activity-link.ts";
import type { PresenceViewer } from "@ui/lib/presence-users.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { renderPage, type Page } from "../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { createIdentityContext } from "./testing/identity-context";
import { ViewerFacepile, type RegisterPersonLink } from "./viewer-facepile";

prepareJsdomForPopovers();

const SESSION = "agent:main:launch";
const user = (name: string): PresenceViewer => ({
  id: name.toLowerCase(),
  identity: { type: "profile", id: name.toLowerCase() },
  name,
  watchedSessions: [SESSION],
});
const entry = ({ id, identity, name }: PresenceViewer, watched = SESSION) => ({
  ts: 1,
  user: { id, identity, name },
  watchedSessions: [watched],
});

@Component({
  imports: [ViewerFacepile],
  template: `
    <openclaw-viewer-facepile
      [presencePayload]="presence()"
      [selfUser]="self"
      [sessionKey]="key"
      [excludeIdentities]="excluded()"
      [staticUsers]="users()"
      [staticParticipants]="participants()"
      [maxVisible]="slots()"
      [overflowInSlots]="overflowInSlots()"
      [totalCount]="total()"
      [personActivity]="routing()"
      [registerLink]="register"
      [appearance]="appearance()"
    />
  `,
})
class Host {
  readonly key = SESSION;
  readonly self: AuthenticatedUser = { id: "ada", identity: { type: "profile", id: "ada" } };
  readonly presence = signal<unknown>(undefined);
  readonly excluded = signal<NonNullable<PresenceViewer["identity"]>[]>([]);
  readonly users = signal<PresenceViewer[] | undefined>(undefined);
  readonly participants = signal<SessionParticipant[] | undefined>(undefined);
  readonly slots = signal(3);
  readonly overflowInSlots = signal(false);
  readonly total = signal<number | undefined>(undefined);
  readonly routing = signal<PersonActivityRouting | undefined>(undefined);
  readonly release = vi.fn();
  readonly register = vi.fn<RegisterPersonLink>(() => this.release);
  readonly appearance = signal<"session" | "header">("session");
}

let page: Page<Host>;
const pile = () => page.root.querySelector<HTMLElement>(".viewer-facepile");
const faces = () => pile()!.querySelectorAll(".viewer-avatar:not(.viewer-avatar--overflow)");
const more = () => pile()!.querySelector<HTMLElement>(".viewer-avatar--overflow");

describe("ViewerFacepile", () => {
  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: APPLICATION_CONTEXT, useValue: createIdentityContext().context }],
    });
    page = await renderPage(Host);
  });

  it("shows who else watches the session, once each, and nothing when nobody does", async () => {
    expect(pile()).toBeNull();
    const [ada, bob, eve] = ["Ada", "Bob", "Eve"].map(user) as [
      PresenceViewer,
      PresenceViewer,
      PresenceViewer,
    ];
    page.host.presence.set({
      presence: [entry(ada), entry(bob), entry(bob), entry(eve, "agent:main:other")],
    });
    await page.settle();
    expect(pile()!.getAttribute("aria-label")).toBe("Bob");
    expect(pile()!.dataset["viewerCount"]).toBe("1");
    expect(page.root.querySelector<HTMLElement>("[data-viewer-id]")!.dataset["viewerId"]).toBe(
      "bob",
    );
  });

  it("counts those who do not fit, and names them", async () => {
    page.host.users.set(["Ada", "Bob", "Eve", "Kim", "Lee"].map(user));
    await page.settle();
    expect(faces()).toHaveLength(3);
    expect(more()!.textContent).toBe("+2");
    expect(more()!.getAttribute("aria-label")).toBe("Kim\nLee");
    page.host.overflowInSlots.set(true);
    await page.settle();
    expect([faces().length, more()!.textContent]).toEqual([2, "+3"]);
    page.host.total.set(12);
    await page.settle();
    expect(more()!.textContent).toBe("+10");
    // The names of the others are not known.
    expect(more()!.getAttribute("aria-label")).toContain("10");
    expect(more()!.getAttribute("aria-label")).not.toContain("Kim");
  });

  it("keeps the element of a person while others come and go", async () => {
    page.host.users.set(["Ada", "Bob"].map(user));
    await page.settle();
    const bob = faces()[1];
    page.host.users.set(["Bob", "Eve"].map(user));
    await page.settle();
    expect(faces()[0]).toBe(bob);
  });

  it("tells a person from an agent with the same id", async () => {
    page.host.participants.set([
      { identity: { type: "profile", id: "same" }, label: "Ada" },
      { identity: { type: "agent", id: "same" }, label: "Research" },
    ]);
    await page.settle();
    expect(faces()).toHaveLength(2);
    expect(page.root.querySelector(".identity-avatar--agent")).not.toBeNull();
    expect(page.root.querySelector("[data-viewer-id]")).toBeNull();
    expect(pile()!.getAttribute("aria-label")).toBe("Ada, Research");
  });

  it("links to the activity of a person and hands the link out while it is there", async () => {
    const navigate = vi.fn();
    page.host.users.set([user("Ada"), { id: "guest", name: "Guest", watchedSessions: [] }]);
    page.host.routing.set({ basePath: "/ui", navigate });
    await page.settle();
    const links = pile()!.querySelectorAll("a");
    expect(links).toHaveLength(1);
    expect(links[0]!.getAttribute("href")).toBe("/ui/activity/ada");
    expect(page.host.register).toHaveBeenCalledExactlyOnceWith(links[0]);
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    links[0]!.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(navigate).toHaveBeenCalledOnce();
    page.host.routing.set(undefined);
    await page.settle();
    expect(page.host.release).toHaveBeenCalledOnce();
    expect(pile()!.querySelector("a")).toBeNull();
  });

  it("draws rings in a header", async () => {
    page.host.users.set([user("Ada")]);
    page.host.appearance.set("header");
    await page.settle();
    expect(pile()!.classList.contains("viewer-facepile--header")).toBe(true);
    expect(faces()[0]!.classList.contains("viewer-avatar--ring")).toBe(true);
  });
});
