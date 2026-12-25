import { Component, input, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { expect, it, onTestFinished, vi } from "vitest";
import { removedRowFocus } from "./removed-row-focus";

@Component({
  selector: "app-test-row",
  template: `<button class="row-button" [disabled]="off()" (click)="press()">{{ name() }}</button>`,
})
class Row {
  readonly name = input.required<string>();
  readonly off = input(false);
  readonly remove = input.required<(name: string) => Promise<void>>();
  private readonly keepFocus = removedRowFocus(".row-button, .add");

  protected async press(): Promise<void> {
    await this.keepFocus(() => this.remove()(this.name()));
  }
}

@Component({
  imports: [Row],
  template: `
    <button class="add">Add</button>
    @for (name of names(); track name) {
      <app-test-row [name]="name" [off]="off().includes(name)" [remove]="remove()" />
    }
  `,
})
class List {
  readonly names = signal(["one", "two", "three"]);
  readonly off = signal<readonly string[]>([]);
  readonly remove = signal(async (name: string) => {
    await Promise.resolve();
    this.names.update((names) => names.filter((other) => other !== name));
  });
}

async function open() {
  const fixture = TestBed.createComponent(List);
  document.body.append(fixture.nativeElement);
  onTestFinished(() => fixture.destroy());
  await fixture.whenStable();
  const button = (name: string) =>
    [...document.querySelectorAll("button")].find((each) => each.textContent === name)!;
  const press = async (name: string) => {
    await fixture.whenStable();
    button(name).focus();
    button(name).click();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  return { list: fixture.componentInstance, press, button };
}

const focused = () => document.activeElement?.textContent;

it("goes to the next row, then to the one before, then to what is outside", async () => {
  const { press } = await open();
  await press("two");
  await vi.waitFor(() => expect(focused()).toBe("three"));
  await press("three");
  await vi.waitFor(() => expect(focused()).toBe("one"));
  await press("one");
  await vi.waitFor(() => expect(focused()).toBe("Add"));
});

it("passes by a row that cannot take the focus", async () => {
  const { list, press } = await open();
  list.off.set(["two"]);
  await press("one");
  await vi.waitFor(() => expect(focused()).toBe("three"));
});

it("goes back to a button that was off while the removal failed", async () => {
  const { list, press, button } = await open();
  list.remove.set(async (name) => {
    list.off.set([name]);
    await new Promise((resolve) => setTimeout(resolve));
    // A browser takes the focus from a button that is off, jsdom does not.
    button(name).blur();
    list.off.set([]);
  });
  await press("two");
  await vi.waitFor(() => expect(focused()).toBe("two"));
  expect(list.names()).toHaveLength(3);
});

it("leaves the focus alone when the row stays, or when it is elsewhere by then", async () => {
  const { list, press, button } = await open();
  const { remove } = list;
  const real = remove();
  remove.set(async () => undefined);
  await press("one");
  expect(focused()).toBe("one");
  remove.set(async (name) => {
    button("Add").focus();
    await real(name);
  });
  await press("one");
  expect(list.names()).toEqual(["two", "three"]);
  expect(focused()).toBe("Add");
});
