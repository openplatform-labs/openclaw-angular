import { Component, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { createReturningFocus } from "./returning-focus";

@Component({
  template: `
    <div class="area" tabindex="-1">
      <button type="button" [disabled]="busy()" (click)="keepFocus($event)">Go</button>
    </div>
    <button type="button" class="outside">Outside</button>
  `,
})
class Host {
  readonly busy = signal(false);
  protected readonly keepFocus = createReturningFocus(() => !this.busy(), ".area");
}

let fixture: ComponentFixture<Host>;
const get = (selector: string) =>
  (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(selector)!;

async function setBusy(busy: boolean): Promise<void> {
  fixture.componentInstance.busy.set(busy);
  await fixture.whenStable();
}

beforeEach(async () => {
  fixture = TestBed.createComponent(Host);
  document.body.append(fixture.nativeElement);
  await fixture.whenStable();
});

it("gives the focus back also when the action starts a render after the click", async () => {
  get(".area button").focus();
  get(".area button").click();
  await fixture.whenStable();
  expect(document.activeElement).toBe(get(".area"));
  await setBusy(true);
  expect(document.activeElement).toBe(get(".area"));
  await setBusy(false);
  expect(document.activeElement).toBe(get(".area button"));
});

it("leaves the focus where the person went, and does nothing for a click without it", async () => {
  get(".area button").focus();
  get(".area button").click();
  await setBusy(true);
  get(".outside").focus();
  await setBusy(false);
  expect(document.activeElement).toBe(get(".outside"));
  get(".area button").click();
  await setBusy(true);
  await setBusy(false);
  expect(document.activeElement).toBe(get(".outside"));
});
