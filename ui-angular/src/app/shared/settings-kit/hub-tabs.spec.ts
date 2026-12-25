import { Component, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import type { NavigationRouteId } from "@ui/app-navigation.ts";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { HubPageHeader, type HubPageTabs } from "./hub-page-header";
import { type HubTab, HubTabs } from "./hub-tabs";

prepareJsdomForCarbon();

@Component({
  imports: [HubPageHeader, HubTabs],
  template: `
    @for (page of [page()]; track page) {
      <app-hub-tabs
        id="hub"
        label="Hub"
        [variant]="variant()"
        [tabs]="tabs()"
        [active]="active()"
        (tabSelect)="chosen.push($event)"
        (activate)="elements.push($event)"
      />
    }
    <app-hub-page-header
      active="sessions"
      docsUrl="https://docs.example.com"
      [tabs]="header"
      (tabSelect)="routes.push($event)"
    >
      <button data-header-action type="button">New</button>
    </app-hub-page-header>
    <app-hub-page-header class="own" active="usage" heading="Own title" subtitle="" />
    <app-hub-page-header class="part" active="usage" heading="Hub" headingDetail="– Part" />
    <app-hub-page-header class="inner" page="memory" active="memories" />
  `,
})
class Host {
  readonly page = signal(1);
  readonly variant = signal<"primary" | "segmented">("primary");
  readonly active = signal<string | null>("a");
  readonly tabs = signal<HubTab[]>([
    { value: "a", label: "A" },
    { value: "x", label: "Never", disabled: true },
    { value: "b", label: "B", count: 0, badge: "New", testId: "tab-b" },
  ]);
  readonly chosen: string[] = [];
  readonly elements: HTMLElement[] = [];
  readonly routes: string[] = [];
  readonly header: HubPageTabs<NavigationRouteId> = {
    id: "head",
    label: "Sessions",
    items: [
      { value: "sessions", label: "Sessions" },
      { value: "projects", label: "Projects" },
    ],
  };
}

type Tab = HTMLElementTagNameMap["cds-tab"];
let fixture: ComponentFixture<Host>;
let host: Host;
const tab = (name: string) => document.getElementById(`hub-tab-${name}`) as Tab;
const strip = () => document.getElementById("hub-tabs") as HTMLElementTagNameMap["cds-tabs"];
const selected = () =>
  [...strip().children]
    .filter((child) => (child as Tab).selected)
    .map((child) => child.getAttribute("value"));

async function settle(): Promise<void> {
  await fixture.whenStable();
  for (const list of document.querySelectorAll("cds-tabs")) await list.updateComplete;
  await strip().updateComplete;
  await Promise.all([...strip().children].map((child) => (child as Tab).updateComplete));
  await fixture.whenStable();
}

function press(name: string, key: string): boolean {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  tab(name).dispatchEvent(event);
  return event.defaultPrevented;
}

beforeEach(async () => {
  HTMLElement.prototype.scrollIntoView ??= () => undefined;
  fixture = TestBed.createComponent(Host);
  host = fixture.componentInstance;
  document.body.append(fixture.nativeElement);
  await settle();
});

afterEach(() => fixture.destroy());

describe("hub tabs", () => {
  it("have the ids that panels point to, and names with count and badge", () => {
    expect(strip().getAttribute("aria-label")).toBe("Hub");
    expect(strip().parentElement?.matches(".hub-tabs.hub-hub-tabs:not([id])")).toBe(true);
    expect(selected()).toEqual(["a"]);
    expect(tab("b").tabTitle).toBe("B 0 New");
    expect(tab("b").textContent.replaceAll(/\s+/gu, " ").trim()).toBe("B 0 New");
    expect(tab("b").dataset["testId"]).toBe("tab-b");
  });

  it("ask, and wait for the owner to change the tab", async () => {
    tab("b").click();
    await settle();
    expect([host.chosen, host.elements, selected()]).toEqual([["b"], [tab("b")], ["a"]]);
    host.active.set("b");
    await settle();
    expect(selected()).toEqual(["b"]);
    tab("b").click();
    tab("x").click();
    expect(host.chosen).toEqual(["b"]);
  });

  it("move with the arrow keys and select with Enter or Space", async () => {
    const focused: (string | null)[] = [];
    for (const name of ["a", "b"]) {
      tab(name).focus = () => void focused.push(name);
    }
    expect(press("a", "ArrowRight")).toBe(true);
    press("b", "ArrowRight");
    press("a", "End");
    press("b", "Home");
    expect([focused, host.chosen]).toEqual([["b", "a", "b", "a"], []]);
    expect(press("b", " ")).toBe(true);
    press("b", "Enter");
    expect(host.chosen).toEqual(["b", "b"]);
    expect(press("a", "ArrowDown")).toBe(false);
  });

  it("follow the direction of the text", () => {
    let focused = 0;
    tab("b").focus = () => (focused += 1);
    fixture.nativeElement.style.direction = "rtl";
    press("a", "ArrowLeft");
    expect(focused).toBe(1);
  });

  it("give the focus on to the same tab of the next page", async () => {
    press("a", "End");
    press("b", "Enter");
    host.active.set("b");
    host.page.set(2);
    await settle();
    await new Promise((resolve) => setTimeout(resolve));
    expect(document.activeElement).toBe(tab("b"));
  });

  it("stay reachable without a selected tab", async () => {
    expect(strip().hasAttribute("tabindex")).toBe(false);
    host.active.set(null);
    await settle();
    expect(selected()).toEqual([]);
    expect(strip().getAttribute("tabindex")).toBe("0");
    let focused = 0;
    tab("a").focus = () => (focused += 1);
    strip().dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(focused).toBe(1);
  });

  it("do the same as a segmented control", async () => {
    host.variant.set("segmented");
    await settle();
    expect(strip().localName).toBe("cds-content-switcher");
    expect(selected()).toEqual(["a"]);
    tab("b").click();
    await settle();
    expect([host.chosen, selected()]).toEqual([["b"], ["a"]]);
    host.active.set("b");
    await settle();
    expect(selected()).toEqual(["b"]);
  });
});

describe("the header of a hub page", () => {
  const find = (selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector)!;

  it("takes title and subtitle from the route", () => {
    expect(find(".hub-page-header h1").textContent).toBe("Sessions");
    expect(find(".hub-page-header .page-subtitle").textContent).toMatch(/^\w.+\.\s+Learn more$/u);
    expect(find(".learn-more-link cds-link")).toMatchObject({
      href: "https://docs.example.com",
      target: "_blank",
    });
    expect(find(".hub-page-header__actions button")).not.toBeNull();
    expect(find(".own h1").textContent).toBe("Own title");
    expect(find(".own .page-subtitle").matches(":empty")).toBe(true);
    expect(find(".part h1").textContent).toBe("Hub – Part");
    expect(find(".part h1 .sr-only").textContent).toBe(" – Part");
    expect(find(".own").classList).toContain("hub-page-header--untabbed");
    expect(find(".inner h1").textContent).toBe("Memory");
    expect(find(".inner .page-subtitle").textContent).toContain("agent memory");
  });

  it("passes the chosen tab on", () => {
    document.getElementById("head-tab-projects")!.click();
    expect(host.routes).toEqual(["projects"]);
  });
});
