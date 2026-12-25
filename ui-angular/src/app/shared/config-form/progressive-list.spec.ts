import { Component, input } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { progressiveList } from "./progressive-list";

@Component({
  selector: "app-test-list",
  template: `
    <div [attr.aria-busy]="visible.pending()">
      @for (row of visible.items(); track row) {
        <input [value]="row" />
      }
    </div>
  `,
})
class TestList {
  readonly rows = input.required<number[]>();
  readonly enabled = input(true);
  protected readonly visible = progressiveList(() => this.rows(), {
    initial: 2,
    batch: 2,
    enabled: () => this.enabled(),
  });
}

const eight = Array.from({ length: 8 }, (_, index) => index);

function render(inputs: { rows: number[]; enabled?: boolean }) {
  const fixture = TestBed.createComponent(TestList);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  TestBed.tick();
  const element: HTMLElement = fixture.nativeElement;
  return {
    fixture,
    count: () => element.querySelectorAll("input").length,
    busy: () => element.firstElementChild?.getAttribute("aria-busy"),
    async step() {
      await vi.advanceTimersToNextTimerAsync();
      TestBed.tick();
    },
  };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("adds larger and larger steps, and says that it is busy", async () => {
  const list = render({ rows: eight });
  expect([list.count(), list.busy()]).toEqual([2, "true"]);
  await list.step();
  expect([list.count(), list.busy()]).toEqual([4, "true"]);
  await list.step();
  expect([list.count(), list.busy()]).toEqual([8, "false"]);
  list.fixture.componentRef.setInput("rows", [...eight, 8, 9]);
  TestBed.tick();
  expect([list.count(), list.busy()]).toEqual([10, "false"]);
});

it("stops when the list goes away", async () => {
  const list = render({ rows: eight });
  expect(vi.getTimerCount()).toBeGreaterThan(0);
  list.fixture.destroy();
  expect(vi.getTimerCount()).toBe(0);
});

it("shows a list that did not ask for steps at once", () => {
  const list = render({ rows: eight, enabled: false });
  expect([list.count(), list.busy()]).toEqual([8, "false"]);
});
