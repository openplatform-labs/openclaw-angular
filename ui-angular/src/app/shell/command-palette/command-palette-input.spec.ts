import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CommandPaletteInput, type CommandPaletteInputRef } from "./command-palette-input";

@Component({
  imports: [CommandPaletteInput],
  template: `
    <app-command-palette-input
      mode="search"
      placeholder="Search or start a task…"
      [value]="value()"
      [onInputRef]="inputRef"
      (valueChange)="change($event.value, $event.event)"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPage {
  readonly value = signal("");
  readonly inputRef = vi.fn<CommandPaletteInputRef>();
  readonly change = vi.fn((next: string, _event: InputEvent) => this.value.set(next));
}

function mockLayout(input: HTMLTextAreaElement, height: number) {
  input.style.lineHeight = "24px";
  Object.defineProperties(input, {
    scrollHeight: { configurable: true, get: () => height },
    clientHeight: {
      configurable: true,
      get: () => Number.parseFloat(input.style.height) || 24,
    },
  });
}

function mount() {
  const fixture = TestBed.createComponent(TestPage);
  TestBed.tick();
  const element: unknown = fixture.nativeElement;
  if (!(element instanceof HTMLElement)) {
    throw new Error("The page has no element.");
  }
  const input = element.querySelector("textarea");
  const entry = element.querySelector(".cmd-palette__entry");
  if (!input || !entry) {
    throw new Error("The palette has no input.");
  }
  return { page: fixture.componentInstance, input, entry, unmount: () => fixture.destroy() };
}

const attributes = (element: Element) =>
  element.getAttributeNames().map((name) => [name, element.getAttribute(name)]);

const settle = async () => {
  TestBed.tick();
  await vi.advanceTimersByTimeAsync(20);
};

/** The width that the text has room for. Every observer reports to `resize`. */
let resize: () => void;
const observed = new Set<Element>();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(notify: ResizeObserverCallback) {
        resize = () =>
          notify(
            [...observed].map((target) => ({ target }) as unknown as ResizeObserverEntry),
            this as unknown as ResizeObserver,
          );
      }
      observe(target: Element): void {
        observed.add(target);
      }
      unobserve(target: Element): void {
        observed.delete(target);
      }
      disconnect(): void {
        observed.clear();
      }
    },
  );
});

afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("reports full edit events and retires input refs and pending layout on removal", async () => {
  const { page, input, entry, unmount } = mount();
  mockLayout(input, 48);
  await settle();
  expect(page.inputRef).toHaveBeenCalledWith(input);
  expect(observed.size).toBeGreaterThan(0);

  const prompt = "🦞".repeat(4_097) + "\nFinish the task";
  input.value = prompt;
  const event = new InputEvent("input", { bubbles: true, inputType: "insertText", data: prompt });
  input.dispatchEvent(event);
  expect(page.change).toHaveBeenCalledExactlyOnceWith(prompt, event);
  expect(input).toMatchObject({ value: prompt, style: { height: "48px" } });

  mockLayout(input, 24);
  page.value.set("Restored");
  await settle();
  expect(input).toMatchObject({ value: "Restored", style: { height: "24px" } });

  const initialHeight = input.style.height;
  const initialEntryAttributes = attributes(entry);
  mockLayout(input, 100);
  resize();
  unmount();
  expect(observed.size).toBe(0);
  expect(page.inputRef).toHaveBeenLastCalledWith(undefined, input);
  await settle();
  expect(input.style.height).toBe(initialHeight);
  expect(attributes(entry)).toEqual(initialEntryAttributes);

  const remounted = mount();
  mockLayout(remounted.input, 72);
  resize();
  await settle();
  expect(remounted.input.style.height).toBe("72px");
  remounted.input.value = "Remounted";
  remounted.input.dispatchEvent(new InputEvent("input", { bubbles: true }));
  expect(remounted.page.change).toHaveBeenLastCalledWith("Remounted", expect.any(InputEvent));
  remounted.unmount();
  expect(observed.size).toBe(0);
});

it("grows to three lines, then scrolls and shows where there is more", async () => {
  const { input, entry } = mount();
  mockLayout(input, 200);
  resize();
  await settle();
  expect(input.style).toMatchObject({ height: "72px", overflowY: "auto" });
  expect(entry.hasAttribute("data-scroll-fade-top")).toBe(false);
  expect(entry.hasAttribute("data-scroll-fade-bottom")).toBe(true);
  input.scrollTop = 128;
  input.dispatchEvent(new Event("scroll"));
  expect(entry.hasAttribute("data-scroll-fade-top")).toBe(true);
  expect(entry.hasAttribute("data-scroll-fade-bottom")).toBe(false);
});
