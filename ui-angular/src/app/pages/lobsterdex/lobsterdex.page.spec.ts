import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import type { RouteLocation } from "@openclaw/uirouter";
import { currentThemeBranding, setCurrentThemeBranding } from "@ui/app/theme-branding.ts";
import { getLobsterdexEntries, recordLobsterVisit } from "@ui/components/lobster-dex.ts";
import { i18n } from "@ui/i18n/index.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { onTestFinished } from "vitest";
import { CONTROL_UI_BASE_PATH } from "../../core/routing/base-path";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { LobsterdexPage } from "./lobsterdex.page";

const original = currentThemeBranding();
const show = (lobsterdex: boolean) => {
  setCurrentThemeBranding({ ...original, lobsterdex });
  TestBed.tick();
};

beforeEach(async () => {
  vi.stubGlobal("localStorage", createStorageMock());
  await i18n.setLocale("en");
});
afterEach(() => {
  setCurrentThemeBranding(original);
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function mount(hash = "") {
  const location = signal<RouteLocation>({ pathname: "/settings/lobsterdex", search: "", hash });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: CONTROL_UI_BASE_PATH, useValue: "" },
      { provide: ROUTE_PAGE, useValue: { location, connect: () => {} } },
    ],
  });
  const fixture = TestBed.createComponent(LobsterdexPage);
  fixture.componentRef.setInput("routeId", "lobsterdex");
  const host: HTMLElement = fixture.nativeElement;
  document.body.append(host);
  onTestFinished(() => {
    fixture.destroy();
    host.remove();
  });
  TestBed.tick();
  return {
    fixture,
    host,
    location,
    grid: () => host.querySelector(".lobsterdex-page__grid"),
    card: (id: string) => host.querySelector<HTMLElement>(`#lobsterdex-${id}`),
    count: () =>
      host.querySelector(".lobsterdex-page__count > :not([aria-hidden])")?.textContent ?? null,
  };
}

const text = (element: Element | null | undefined, part: string) =>
  element?.querySelector(`.lobsterdex-page__${part}`)?.textContent;

it("follows the theme that hides the Lobsterdex", () => {
  setCurrentThemeBranding({ ...original, lobsterdex: true });
  const { host, grid, count } = mount();
  expect(grid()).not.toBeNull();
  show(false);
  expect(grid()).toBeNull();
  expect(count()).toBeNull();
  expect(host.querySelector('[role="status"]')?.textContent).toContain("Your collection");
  expect(host.querySelector("a")?.getAttribute("href")).toBe("/settings/appearance");
  show(true);
  expect(grid()).not.toBeNull();
});

describe("the card that the address names", () => {
  const HIGHLIGHT = "lobsterdex-page__card--highlight";
  const ended = (animationName: string) =>
    Object.assign(new Event("animationend"), { animationName });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
    setCurrentThemeBranding({ ...original, lobsterdex: true });
  });

  it("comes into view and lights up once", () => {
    const { card, location } = mount("#lobsterdex-blue");
    const blue = card("blue")!;
    const scroll = vi.fn();
    blue.scrollIntoView = scroll;
    expect(blue.classList).toContain(HIGHLIGHT);
    vi.advanceTimersByTime(16);
    expect(scroll).not.toHaveBeenCalled();
    vi.advanceTimersByTime(16);
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: "center" });
    blue.dispatchEvent(ended("other"));
    expect(blue.classList).toContain(HIGHLIGHT);
    blue.dispatchEvent(ended("lobsterdex-card-highlight"));
    expect(blue.classList).not.toContain(HIGHLIGHT);

    location.update((current) => ({ ...current, hash: "#lobsterdex-crimson" }));
    show(false);
    show(true);
    const crimson = card("crimson")!;
    crimson.scrollIntoView = scroll;
    vi.advanceTimersByTime(32);
    expect(scroll).toHaveBeenCalledOnce();
    expect(crimson.classList).not.toContain(HIGHLIGHT);
  });

  it("stays as it is when the theme hides it at first", () => {
    setCurrentThemeBranding({ ...original, lobsterdex: false });
    const { card } = mount("#lobsterdex-blue");
    show(true);
    vi.advanceTimersByTime(32);
    expect(card("blue")?.classList).not.toContain(HIGHLIGHT);
  });

  it("does not scroll after the page has gone", () => {
    const { card, fixture } = mount("#lobsterdex-blue");
    const scroll = vi.fn();
    card("blue")!.scrollIntoView = scroll;
    vi.advanceTimersByTime(16);
    fixture.destroy();
    vi.advanceTimersByTime(32);
    expect(scroll).not.toHaveBeenCalled();
  });
});

describe("discovery", () => {
  beforeEach(() => {
    setCurrentThemeBranding({ ...original, lobsterdex: true });
    vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-07-10T12:00:00.000Z"));
  });

  it("renders discovered lore, first visit, hidden hints, and the count", () => {
    const date = new Date(Date.now()).toLocaleDateString("en");
    recordLobsterVisit("crimson", { name: "Ruby", shiny: true });
    const { host, card, count } = mount();
    expect(count()).toBe("1/52 visited");

    const seen = card("crimson");
    expect(host.querySelector(".lobster-pet--palette-crimson")?.closest("article")).toBe(seen);
    expect(seen?.querySelector("h2")?.textContent).toBe("Ruby");
    expect(text(seen, "lore")).toBe("The classic red, first in every tide pool.");
    expect(text(seen, "date")).toContain(date);
    expect(seen?.querySelectorAll(".lobsterdex-page__date")).toHaveLength(2);
    expect(text(seen, "dates")).toContain(`✦ Shiny spotted ${date}`);
    expect(seen?.querySelector(".lobsterdex-page__star")).not.toBeNull();

    const unseen = card("watermelon");
    expect(unseen?.querySelector("h2")?.textContent).toBe("?");
    expect(text(unseen, "lore")).toBe("Ripe when thumped.");
    expect(unseen?.querySelector(".lobsterdex-page__date")).toBeNull();
  });

  it.each`
    id                        | name                        | hint                                         | flavor
    ${"clawnstantine"}        | ${"Clawnstantine"}          | ${"All tides lead here."}                    | ${"Built an empire. Still rules from the ledge."}
    ${"clawiestardust"}       | ${"Clawie Stardust"}        | ${"Something electric washed ashore."}       | ${"Changes shells. Never changes style."}
    ${"taylorpinch"}          | ${"Taylor Pinch"}           | ${"Someone is shaking off the sand."}        | ${"Turns every tide into an era."}
    ${"clawtoodeetoo"}        | ${"Clawtoo Deetoo"}         | ${"A resourceful little droid."}             | ${"Speaks fluent beep. Fixes things anyway."}
    ${"leonardodepinchy"}     | ${"Leonardo DaPinchy"}      | ${"A little Renaissance is washing ashore."} | ${"Every shell is a canvas."}
    ${"shellvis"}             | ${"Shellvis"}               | ${"Someone brought blue suede claws."}       | ${"The king of rock and claw."}
    ${"alexandergrahamshell"} | ${"Alexander Graham Shell"} | ${"A familiar ringing from the shore."}      | ${"Good ideas ring a bell."}
    ${"santaclaws"}           | ${"Santa Claws"}            | ${"A jolly knock on the chimney."}           | ${"Makes a list. Pinches it twice."}
    ${"clawnadian"}           | ${"Clawnadian"}             | ${"A polite knock from up north."}           | ${"Says sorry when you poke it."}
    ${"clawlombian"}          | ${"Clawlombian"}            | ${"A cumbia beat drifts in on the tide."}    | ${"Dances cumbia sideways. Naturally."}
  `(
    "discovers $id by palette, preserving first visitor and shiny sightings",
    ({ id, name, hint, flavor }: Record<"id" | "name" | "hint" | "flavor", string>) => {
      recordLobsterVisit("crimson", { name });
      const { card } = mount();
      const sprite = card(id)?.querySelector("svg");
      expect(card(id)?.querySelector("h2")?.textContent).toBe("?");
      expect(card(id)?.textContent).toContain(hint);

      recordLobsterVisit(id, { name, shiny: true });
      recordLobsterVisit(id, { name: "Impostor" });
      TestBed.tick();
      expect(card(id)?.querySelector("h2")?.textContent).toBe(name);
      expect(getLobsterdexEntries().get("crimson")?.name).toBe(name);
      expect(card(id)?.textContent).toContain(flavor);
      expect(card(id)?.querySelector(`.lob-${id}`)).not.toBeNull();
      expect(card(id)?.querySelector(".lobsterdex-page__star")).not.toBeNull();
      expect(card(id)?.querySelectorAll("time")).toHaveLength(2);
      expect(card(id)?.classList).not.toContain("lobsterdex-page__card--unseen");
      // The animation of the artwork goes on.
      expect(card(id)?.querySelector("svg")).toBe(sprite);
    },
  );
});
