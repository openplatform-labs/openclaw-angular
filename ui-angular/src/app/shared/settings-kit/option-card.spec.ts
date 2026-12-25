import { Component, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { OptionCard, type OptionCardOption } from "./option-card";

prepareJsdomForCarbon();

@Component({
  imports: [OptionCard],
  template: `
    <input />
    <app-option-card
      header="Access"
      [question]="question()"
      [options]="options()"
      [disabled]="disabled()"
      (choose)="answers.push($event)"
      (skip)="answers.push('skipped')"
    />
  `,
})
class Host {
  readonly question = signal("How?");
  readonly options = signal<OptionCardOption[]>([
    { value: "a", label: "A" },
    { value: "b", label: "B", description: "Best", recommended: true },
    { value: "c", label: "C" },
    { value: "d", label: "D" },
    { value: "e", label: "Too many" },
  ]);
  readonly disabled = signal(false);
  readonly answers: string[] = [];
}

let fixture: ComponentFixture<Host>;
let host: Host;
const element = () => fixture.nativeElement as HTMLElement;
const choices = () => [...element().querySelectorAll<HTMLButtonElement>("[role=radio]")];
const checked = () =>
  choices()
    .filter((choice) => choice.getAttribute("aria-checked") === "true")
    .map((choice) => choice.dataset["optionValue"]);
const press = async (key: string) => {
  document.activeElement!.dispatchEvent(
    new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
  );
  await fixture.whenStable();
};

beforeEach(async () => {
  fixture = TestBed.createComponent(Host);
  host = fixture.componentInstance;
  document.body.append(element());
  await fixture.whenStable();
});

afterEach(() => fixture.destroy());

it("shows up to four answers and starts on the recommended one", () => {
  expect(choices().map((choice) => choice.dataset["optionValue"])).toEqual(["a", "b", "c", "d"]);
  expect(checked()).toEqual(["b"]);
  expect(document.activeElement).toBe(choices()[1]);
  expect(choices().map((choice) => choice.tabIndex)).toEqual([-1, 0, -1, -1]);
  expect(element().querySelector("[role=radiogroup]")!.getAttribute("aria-label")).toBe("How?");
});

it("moves with the keys without answering, and answers with a click", async () => {
  await press("ArrowRight");
  expect([checked(), document.activeElement]).toEqual([["c"], choices()[2]]);
  await press("Home");
  await press("ArrowUp");
  expect([checked(), host.answers]).toEqual([["d"], []]);
  choices()[0]!.click();
  await fixture.whenStable();
  expect([checked(), host.answers]).toEqual([["a"], ["a"]]);
  element().querySelector("cds-button")!.click();
  expect(host.answers).toEqual(["a", "skipped"]);
});

it("keeps the choice while the same question changes its words, not for another one", async () => {
  choices()[2]!.click();
  host.options.update((options) =>
    options.map((option) => ({ ...option, description: "Changed" })),
  );
  await fixture.whenStable();
  expect(checked()).toEqual(["c"]);
  host.question.set("And now?");
  await fixture.whenStable();
  expect([checked(), document.activeElement]).toEqual([["b"], choices()[1]]);
});

it("does not take the focus from another place, and waits while disabled", async () => {
  const field = element().querySelector("input")!;
  field.focus();
  host.question.set("Another?");
  await fixture.whenStable();
  expect(document.activeElement).toBe(field);
  field.blur();
  host.disabled.set(true);
  host.question.set("Later?");
  await fixture.whenStable();
  expect(document.activeElement).toBe(document.body);
  choices()[0]!.click();
  element().querySelector("cds-button")!.click();
  expect(host.answers).toEqual([]);
  host.disabled.set(false);
  await fixture.whenStable();
  expect(document.activeElement).toBe(choices()[1]);
});
