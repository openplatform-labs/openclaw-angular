import { Component, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { Checkbox } from "./checkbox";
import { RadioGroup, type RadioOption } from "./radio-group";
import { RadioMark } from "./radio-mark";
import { Switch } from "./switch";
import { SwitchIndicator } from "./switch-indicator";

prepareJsdomForCarbon();

@Component({
  imports: [Checkbox, RadioGroup, RadioMark, Switch, SwitchIndicator],
  template: `
    <app-switch
      label="Notify"
      description="On this device"
      [(checked)]="on"
      [accept]="accept"
      [disabled]="disabled()"
      [saving]="saving()"
      [readOnly]="readOnly()"
      [pending]="pending()"
    />
    <app-switch-indicator [checked]="on()" />
    <app-checkbox
      label="All"
      [(checked)]="all"
      [accept]="accept"
      [indeterminate]="some()"
      [disabled]="disabled()"
    />
    <app-radio-group
      legend="Access"
      [options]="options()"
      [(value)]="access"
      [accept]="accept"
      [disabled]="disabled()"
    />
    <app-radio-mark [checked]="on()" />
  `,
})
class Host {
  readonly on = signal(false);
  readonly all = signal(false);
  readonly some = signal(false);
  readonly access = signal("ask");
  readonly disabled = signal(false);
  readonly saving = signal(false);
  readonly readOnly = signal(false);
  readonly pending = signal(false);
  readonly options = signal<RadioOption[]>([
    { value: "ask", label: "Ask", description: "Every time" },
    { value: "blocked", label: "Blocked", disabled: true },
    { value: "always", label: "Always" },
  ]);
  allowed = true;
  readonly asked: unknown[] = [];
  readonly accept = (value: unknown): boolean => {
    this.asked.push(value);
    return this.allowed;
  };
}

let fixture: ComponentFixture<Host>;
let host: Host;

function find<T extends keyof HTMLElementTagNameMap>(tag: T): HTMLElementTagNameMap[T] {
  return (fixture.nativeElement as HTMLElement).querySelector(tag)!;
}

async function settle(): Promise<void> {
  await fixture.whenStable();
  await Promise.all(
    [find("cds-toggle"), find("cds-checkbox"), find("cds-radio-button-group")].map(
      (element) => element.updateComplete,
    ),
  );
  for (const radio of (fixture.nativeElement as HTMLElement).querySelectorAll("cds-radio-button")) {
    await radio.updateComplete;
  }
}

function press(element: Element, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    composed: true,
    cancelable: true,
    ...init,
  });
  element.dispatchEvent(event);
  return event;
}

beforeEach(async () => {
  fixture = TestBed.createComponent(Host);
  host = fixture.componentInstance;
  document.body.append(fixture.nativeElement as HTMLElement);
  await settle();
});

afterEach(() => fixture.destroy());

const inner = () => find("cds-toggle").shadowRoot!.querySelector<HTMLElement>('[role="switch"]')!;

// The browser scrolls to the hidden control that has the focus. It must move with the page.
it.each(["app-switch", "cds-radio-button"])("holds the hidden control of %s", (selector) => {
  const element = (fixture.nativeElement as HTMLElement).querySelector(selector)!;
  expect(getComputedStyle(element).position).toBe("relative");
});

describe("switch", () => {
  it("has a name, a state and a picture of it", async () => {
    expect(find("cds-toggle").labelText).toBe("Notify. On this device");
    expect(inner().getAttribute("aria-checked")).toBe("false");
    expect(find("app-switch-indicator" as "div").classList.contains("on")).toBe(false);
    inner().click();
    await settle();
    expect(host.on()).toBe(true);
    expect(inner().getAttribute("aria-checked")).toBe("true");
    expect(find("app-switch-indicator" as "div").classList.contains("on")).toBe(true);
  });

  it("goes back when the change is refused", async () => {
    host.allowed = false;
    inner().click();
    await settle();
    expect(host.asked).toEqual([true]);
    expect(host.on()).toBe(false);
    expect(find("cds-toggle").toggled).toBe(false);
    host.allowed = true;
    inner().click();
    await settle();
    expect(host.on()).toBe(true);
  });

  it("sets a side with the arrow keys, mirrored from right to left", async () => {
    expect(press(find("cds-toggle"), "ArrowRight").defaultPrevented).toBe(true);
    await settle();
    expect(host.on()).toBe(true);
    press(find("cds-toggle"), "ArrowRight");
    expect(host.on()).toBe(true);
    press(find("cds-toggle"), "ArrowLeft", { altKey: true });
    expect(host.on()).toBe(true);
    press(find("cds-toggle"), "ArrowLeft");
    expect(host.on()).toBe(false);
    find("cds-toggle").style.direction = "rtl";
    press(find("cds-toggle"), "ArrowLeft");
    expect(host.on()).toBe(true);
  });

  it.each([
    ["disabled", null],
    ["saving", "true"],
    ["readOnly", null],
    ["pending", "true"],
  ] as const)("refuses changes while %s", async (state, busy) => {
    host[state].set(true);
    await settle();
    inner().click();
    press(find("cds-toggle"), "ArrowRight");
    await settle();
    expect(host.on()).toBe(false);
    expect(find("cds-toggle").toggled).toBe(false);
    const component = (fixture.nativeElement as HTMLElement).querySelector("app-switch")!;
    expect(component.getAttribute("aria-busy")).toBe(busy);
    expect(host.asked).toEqual([]);
  });

  it("looks the same while it is saving", async () => {
    host.saving.set(true);
    await settle();
    const { disabled, readOnly } = find("cds-toggle");
    expect([disabled, readOnly]).toEqual([false, false]);
  });
});

describe("checkbox", () => {
  const box = () => find("cds-checkbox").shadowRoot!.querySelector("input")!;

  it("changes, refuses and follows its owner", async () => {
    box().click();
    await settle();
    expect(host.all()).toBe(true);
    host.allowed = false;
    box().click();
    await settle();
    expect(host.all()).toBe(true);
    expect(find("cds-checkbox").checked).toBe(true);
    host.all.set(false);
    await settle();
    expect(box().checked).toBe(false);
  });

  it("keeps the mixed state that its owner still reports", async () => {
    host.some.set(true);
    host.allowed = false;
    await settle();
    expect(box().indeterminate).toBe(true);
    box().click();
    await settle();
    expect(host.all()).toBe(false);
    expect(find("cds-checkbox").indeterminate).toBe(true);
    expect(box().indeterminate).toBe(true);
  });
});

describe("radio group", () => {
  const radios = () => [
    ...(fixture.nativeElement as HTMLElement).querySelectorAll("cds-radio-button"),
  ];

  it("selects by click and refuses", async () => {
    radios()[2]!.click();
    await settle();
    expect(host.access()).toBe("always");
    expect(radios().map((radio) => radio.checked)).toEqual([false, false, true]);
    host.allowed = false;
    radios()[0]!.click();
    await settle();
    expect(host.access()).toBe("always");
    expect(radios().map((radio) => radio.checked)).toEqual([false, false, true]);
  });

  it("moves with the arrow keys across its orientation and skips disabled options", async () => {
    expect(press(radios()[0]!, "ArrowRight").defaultPrevented).toBe(true);
    await settle();
    expect(host.access()).toBe("always");
    press(radios()[2]!, "ArrowRight");
    await settle();
    expect(host.access()).toBe("ask");
    press(radios()[0]!, "ArrowRight", { ctrlKey: true });
    await settle();
    expect(host.access()).toBe("ask");
  });

  it("does nothing while disabled", async () => {
    host.disabled.set(true);
    await settle();
    press(radios()[0]!, "ArrowRight");
    radios()[2]!.click();
    await settle();
    expect(host.access()).toBe("ask");
  });
});
