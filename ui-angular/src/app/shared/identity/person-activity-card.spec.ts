import { Component, signal } from "@angular/core";
import type { GatewaySessionRow, PresenceEntry, SessionsListResult } from "@ui/api/types.ts";
import type { PresenceViewer } from "@ui/lib/presence-users.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderPage, type Page } from "../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { PersonActivityCard, type PersonCardInput } from "./person-activity-card";

prepareJsdomForPopovers();

const alice: PresenceViewer = {
  id: "alice",
  name: "Alice",
  identity: { type: "profile", id: "alice" },
  watchedSessions: [],
};
const session = (
  key: string,
  updatedAt: number,
  extra: Partial<GatewaySessionRow> = {},
): GatewaySessionRow => ({
  key: `agent:main:${key}`,
  label: key,
  kind: "direct",
  updatedAt,
  createdActor: { type: "human", id: "alice", identity: { type: "profile", id: "alice" } },
  ...extra,
});
const ready = (sessions: GatewaySessionRow[]): PersonCardInput["sessionData"] => ({
  presencePayload: undefined,
  // SAFETY: the card only reads the rows.
  sessions: { status: "ready", result: { sessions } as SessionsListResult },
});

@Component({
  imports: [PersonActivityCard],
  template: `<openclaw-person-activity-card [input]="input()" />`,
})
class Host {
  readonly navigate = vi.fn();
  readonly openSession = vi.fn<PersonCardInput["openSession"]>();
  readonly input = signal<PersonCardInput>({
    user: alice,
    sessionData: undefined,
    watchAgentId: "main",
    mainKey: "main",
    globalScope: false,
    routing: { basePath: "/ui", navigate: this.navigate },
    openSession: this.openSession,
  });
}

let page: Page<Host>;
const show = async (patch: Partial<PersonCardInput>) => {
  page.host.input.update((input) => ({ ...input, ...patch }));
  await page.settle();
};
const part = (name: string) => page.root.querySelector(`.person-activity-card__${name}`);
const links = () => [
  ...page.root.querySelectorAll<HTMLAnchorElement>(".person-activity-card__session"),
];
const names = () =>
  links().map((link) => link.querySelector("app-hover-marquee")!.textContent.trim());
const headings = () => [...page.root.querySelectorAll("h3")].map((title) => title.textContent);

describe("PersonActivityCard", () => {
  beforeEach(async () => {
    page = await renderPage(Host);
  });

  it("lists what the person looks at and their own latest sessions", async () => {
    await show({
      user: { ...alice, watchedSessions: ["agent:main:launch"] },
      sessionData: ready([
        session("one", 5),
        session("subagent:a", 9),
        session("launch", 7, { createdActor: undefined }),
        session("two", 6),
        session("three", 4),
        session("four", 3),
        session("not-hers", 10, { createdActor: undefined }),
      ]),
    });
    expect(headings()).toEqual(["Viewing now", "Recent sessions"]);
    expect(names()).toEqual(["launch", "two", "one", "three"]);
  });

  it("keeps the rows and the focus through an update, in the order they had", async () => {
    await show({ sessionData: ready([session("one", 3), session("two", 2), session("three", 1)]) });
    const second = links()[1]!;
    second.focus();
    await show({
      sessionData: ready([
        session("one", 3),
        session("two", 9, { label: "two updated" }),
        session("three", 1),
        session("new", 20),
      ]),
    });
    expect(names()).toEqual(["one", "two updated", "three"]);
    expect(links()[1]).toBe(second);
    expect(document.activeElement).toBe(second);
  });

  it("opens a session with a click", async () => {
    const row = session("one", 1);
    await show({ sessionData: ready([row]) });
    expect(links()[0]!.getAttribute("href")).toBe("/ui/chat/main/one");
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    links()[0]!.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(page.host.openSession).toHaveBeenCalledExactlyOnceWith(row, "main", {
      pathname: "/ui/chat/main/one",
    });
  });

  it("says whether sessions load, are missing or could not be read", async () => {
    const status = () => page.root.querySelector('[role="status"]')!.textContent.trim();
    expect(status()).toBe("Recent sessions unavailable.");
    await show({ sessionData: { presencePayload: undefined, sessions: { status: "loading" } } });
    expect(status()).toBe("Loading…");
    expect(part("skeleton")!.getAttribute("aria-hidden")).toBe("true");
    await show({ sessionData: ready([]) });
    expect(status()).toBe("No recent visible sessions.");
  });

  it("says whether the person is here", async () => {
    const entry = (lastActivityAt: number): PresenceEntry => ({ ts: Date.now(), lastActivityAt });
    const text = () => part("status")?.textContent.replaceAll(/\s+/gu, " ").trim();
    expect(text()).toBeUndefined();
    await show({ user: { ...alice, entries: [] } });
    expect(text()).toBe("Offline");
    expect(page.root.querySelector("[data-presence-activity]")).toBeNull();
    await show({ user: { ...alice, entries: [entry(Date.now())] } });
    expect(text()).toBe("Active");
    await show({ user: { ...alice, isGuest: true, entries: [entry(Date.now() - 12 * 60_000)] } });
    expect(text()).toBe("Idle for 12m");
    expect(page.root.querySelector("[data-presence-activity]")).toMatchObject({
      dataset: { presenceActivity: "idle" },
    });
    expect(part("guest")!.textContent).toBe("Guest");
  });

  it("shows the time at the person's place while it is another one", async () => {
    const here = new Date().getTimezoneOffset();
    // One of them is not the time here.
    const timeZone = here === -330 ? "America/New_York" : "Asia/Kolkata";
    const entries = [
      { ts: 1, lastActivityAt: 1, timeZone: "UTC" },
      { ts: 1, lastActivityAt: 2, timeZone },
    ];
    await show({ user: { ...alice, entries } });
    expect(part("clock")!.getAttribute("title")).toBe(timeZone);
    expect(part("clock")!.textContent).toMatch(/\d.*local time/u);
    const own = Intl.DateTimeFormat().resolvedOptions().timeZone;
    await show({ user: { ...alice, entries: [{ ts: 1, timeZone: own }] } });
    expect(part("clock")).toBeNull();
    await show({ user: { ...alice, entries: [{ ts: 1, timeZone: "Nowhere/Land" }] } });
    expect(part("clock")).toBeNull();
  });

  it("leads to the activity of a person with a profile", async () => {
    const link = part("activity")!;
    expect(link.getAttribute("href")).toBe("/ui/activity/alice");
    link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(page.host.navigate).toHaveBeenCalledOnce();
    await show({ user: { ...alice, identity: undefined } });
    expect(part("activity")).toBeNull();
  });
});
