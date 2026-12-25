import { Component, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { type TabOption, TabPanel, Tabs } from "./tabs";

prepareJsdomForCarbon();

@Component({
  imports: [TabPanel, Tabs],
  template: `
    <app-tabs
      label="Views"
      [tabs]="tabs()"
      [(active)]="active"
      [accept]="accept"
      [activation]="activation()"
    />
    @for (tab of tabs(); track tab.value) {
      <div appTabPanel [label]="tab.label" [active]="active() === tab.value">{{ tab.label }}</div>
    }
  `,
})
class Host {
  readonly tabs = signal<TabOption[]>([
    { value: "a", label: "A" },
    { value: "x", label: "Blocked", disabled: true },
    { value: "b", label: "B" },
  ]);
  readonly active = signal("a");
  readonly activation = signal<"manual" | "auto">("manual");
  allowed = true;
  readonly accept = () => this.allowed;
}

let fixture: ComponentFixture<Host>;
let host: Host;
const element = () => fixture.nativeElement as HTMLElement;
const tabs = () => [...element().querySelectorAll("cds-tab")];
const selected = () =>
  tabs()
    .filter((tab) => tab.selected)
    .map((tab) => tab.textContent.trim());
const panel = () => element().querySelector("[role=tabpanel]:not([hidden])")?.textContent;

async function settle(): Promise<void> {
  await fixture.whenStable();
  await element().querySelector("cds-tabs")!.updateComplete;
  await Promise.all(tabs().map((tab) => tab.updateComplete));
}

async function press(key: string): Promise<void> {
  element()
    .querySelector("cds-tabs")!
    .dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  await settle();
}

beforeEach(async () => {
  HTMLElement.prototype.scrollIntoView ??= () => undefined;
  fixture = TestBed.createComponent(Host);
  host = fixture.componentInstance;
  document.body.append(element());
  await settle();
});

afterEach(() => fixture.destroy());

describe("tabs", () => {
  it("selects by click, and keeps the current tab when refused", async () => {
    expect(selected()).toEqual(["A"]);
    host.allowed = false;
    tabs()[2]!.click();
    await settle();
    expect([host.active(), selected(), panel()]).toEqual(["a", ["A"], "A"]);
    host.allowed = true;
    tabs()[2]!.click();
    await settle();
    expect([host.active(), selected(), panel()]).toEqual(["b", ["B"], "B"]);
    tabs()[1]!.click();
    await settle();
    expect(host.active()).toBe("b");
  });

  it("keeps the elements of tabs that move", async () => {
    const [first, , last] = tabs();
    host.tabs.update((list) => list.toReversed());
    await settle();
    expect(tabs()[0]).toBe(last);
    expect(tabs()[2]).toBe(first);
    expect(selected()).toEqual(["A"]);
  });

  it("moves with the arrow keys from the focused tab and selects with Enter", async () => {
    // jsdom does not pass the focus on to the inside of a tab.
    tabs()[0]!.dispatchEvent(new FocusEvent("focusin", { bubbles: true, composed: true }));
    await settle();
    await press("ArrowRight");
    expect(host.active()).toBe("a");
    await press("Enter");
    expect(host.active()).toBe("b");

    host.active.set("a");
    await settle();
    tabs()[0]!.dispatchEvent(new FocusEvent("focusin", { bubbles: true, composed: true }));
    await settle();
    await press("ArrowLeft");
    await press(" ");
    expect(host.active()).toBe("b");
  });

  it("selects with the arrow keys when asked to", async () => {
    host.activation.set("auto");
    await settle();
    await press("ArrowRight");
    expect(host.active()).toBe("b");
    await press("Home");
    expect(host.active()).toBe("a");
  });

  it("names the strip and the panels", () => {
    const strip = element().querySelector("cds-tabs");
    expect(strip?.getAttribute("role")).toBe("group");
    expect(strip?.getAttribute("aria-label")).toBe("Views");
    expect(element().querySelector("[role=tabpanel]")?.getAttribute("aria-label")).toBe("A");
  });
});
