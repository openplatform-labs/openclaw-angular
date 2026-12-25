import { Component, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { SettingsSegmented } from "./settings-segmented";
import { SettingsSegmentedButtons } from "./settings-segmented-buttons";

prepareJsdomForCarbon();

@Component({
  imports: [SettingsSegmented, SettingsSegmentedButtons],
  template: `
    <app-settings-segmented
      label="Mode"
      describedBy="hint"
      required
      [options]="options"
      [(value)]="mode"
      [saving]="saving()"
      [accept]="accept"
      (reselect)="again.push($event)"
    />
    <app-settings-segmented-buttons
      label="Range"
      [options]="ranges"
      [(value)]="range"
      [saving]="saving()"
      (reselect)="again.push($event)"
    />
  `,
})
class Host {
  readonly mode = signal("a");
  readonly saving = signal(false);
  readonly options = [
    { value: "a", label: "A" },
    { value: "x", label: "Never", disabled: true },
    { value: "b", label: "B" },
  ];
  readonly range = signal("day");
  readonly ranges = [
    { value: "day", label: "Last day", compactLabel: "1d", count: 0 },
    { value: "week", label: "Last week" },
  ];
  readonly again: string[] = [];
  allowed = true;
  readonly accept = () => this.allowed;
}

let fixture: ComponentFixture<Host>;
let host: Host;
const element = () => fixture.nativeElement as HTMLElement;
const group = () => element().querySelector("cds-radio-button-group")!;
const radios = () => [...element().querySelectorAll("cds-radio-button")];
const buttons = () => [...element().querySelectorAll("button")];
const checked = () => radios().map((radio) => radio.checked);

async function settle(): Promise<void> {
  await fixture.whenStable();
  await group().updateComplete;
  await Promise.all(radios().map((radio) => radio.updateComplete));
  await fixture.whenStable();
}

function press(index: number, key: string): boolean {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  radios()[index]!.dispatchEvent(event);
  return event.defaultPrevented;
}

beforeEach(async () => {
  fixture = TestBed.createComponent(Host);
  host = fixture.componentInstance;
  document.body.append(element());
  await settle();
});

afterEach(() => fixture.destroy());

describe("radio buttons for a setting", () => {
  it("are a named group", () => {
    expect(group().getAttribute("role")).toBe("radiogroup");
    expect(group().getAttribute("aria-label")).toBe("Mode");
    expect(group().getAttribute("aria-describedby")).toBe("hint");
    expect(group().getAttribute("aria-required")).toBe("true");
    expect(checked()).toEqual([true, false, false]);
  });

  it("change by click, and go back when refused", async () => {
    host.allowed = false;
    radios()[2]!.click();
    await settle();
    expect([host.mode(), checked()]).toEqual(["a", [true, false, false]]);
    host.allowed = true;
    radios()[2]!.click();
    await settle();
    expect([host.mode(), checked()]).toEqual(["b", [false, false, true]]);
    expect(host.again).toEqual([]);
  });

  it("tell when the selected one is chosen again", async () => {
    radios()[0]!.click();
    await settle();
    expect([host.mode(), host.again]).toEqual(["a", ["a"]]);
  });

  it("move with the arrow keys past the disabled one and around the end", async () => {
    expect(press(0, "ArrowRight")).toBe(true);
    await settle();
    expect(host.mode()).toBe("b");
    press(2, "ArrowDown");
    await settle();
    expect(host.mode()).toBe("a");
    element().style.direction = "rtl";
    press(0, "ArrowLeft");
    await settle();
    expect(host.mode()).toBe("b");
  });

  it("hold their value while saving, and let Tab through", async () => {
    host.saving.set(true);
    await settle();
    expect(group().getAttribute("aria-busy")).toBe("true");
    radios()[2]!.click();
    expect(press(0, "ArrowRight")).toBe(true);
    expect(press(0, "Tab")).toBe(false);
    await settle();
    expect([host.mode(), checked(), host.again]).toEqual(["a", [true, false, false], []]);
  });
});

describe("buttons of which one is pressed", () => {
  it("name themselves in full, also when the short text shows", () => {
    expect(buttons().map((button) => button.getAttribute("aria-pressed"))).toEqual([
      "true",
      "false",
    ]);
    expect(buttons()[0]!.getAttribute("aria-label")).toBe("Last day");
    expect(buttons()[1]!.hasAttribute("aria-label")).toBe(false);
    expect(buttons()[0]!.querySelector(".count")?.textContent).toBe("0");
  });

  it("change, tell when used again, and hold while saving", async () => {
    buttons()[0]!.click();
    expect(host.again).toEqual(["day"]);
    buttons()[1]!.click();
    await settle();
    expect(host.range()).toBe("week");
    host.saving.set(true);
    await settle();
    buttons()[0]!.click();
    expect([host.range(), buttons()[0]!.getAttribute("aria-disabled")]).toEqual(["week", "true"]);
  });
});
