import { Component, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { CopyButton } from "./copy-button";

@Component({
  imports: [CopyButton],
  template: `
    <app-copy-button [text]="text()" [label]="label()" />
    <input aria-label="Other control" />
  `,
})
class Host {
  readonly text = signal("first");
  readonly label = signal<string | undefined>(undefined);
}

const writeText = vi.fn<(text: string) => Promise<void>>();
const fallback = vi.fn(() => true);
const originals = [
  [navigator, "clipboard", Object.getOwnPropertyDescriptor(navigator, "clipboard")],
  [document, "execCommand", Object.getOwnPropertyDescriptor(document, "execCommand")],
] as const;

let fixture: ComponentFixture<Host>;
const button = () => (fixture.nativeElement as HTMLElement).querySelector("button")!;
const status = () => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>("[role]")!;

async function settle(ms = 0): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  TestBed.tick();
}

beforeEach(() => {
  vi.useFakeTimers();
  writeText.mockReset().mockResolvedValue(undefined);
  fallback.mockClear();
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  Object.defineProperty(document, "execCommand", { configurable: true, value: fallback });
  fixture = TestBed.createComponent(Host);
  document.body.append(fixture.nativeElement as HTMLElement);
  TestBed.tick();
});

afterEach(() => {
  fixture.destroy();
  vi.useRealTimers();
  for (const [target, name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(target, name, descriptor);
    else Reflect.deleteProperty(target, name);
  }
});

describe("copy button", () => {
  it("shows and announces the result, then its name again", async () => {
    expect(button().getAttribute("aria-label")).toBe("Copy as markdown");
    expect(button().title).toBe("Copy as markdown");
    expect(status().hidden).toBe(true);
    button().click();
    await settle();
    expect(writeText.mock.calls).toEqual([["first"]]);
    expect(button().getAttribute("aria-label")).toBe("Copied");
    expect(button().title).toBe("Copied");
    expect(status().hidden).toBe(false);
    expect(status().textContent).toBe("Copied");
    await settle(1_500);
    expect(button().getAttribute("aria-label")).toBe("Copy as markdown");
    expect(button().title).toBe("Copy as markdown");
    expect(status().hidden).toBe(true);
  });

  it("says that it failed", async () => {
    writeText.mockRejectedValueOnce(new Error("Synthetic clipboard rejection"));
    fallback.mockReturnValueOnce(false);
    button().click();
    await settle();
    expect(button().dataset["copyState"]).toBe("error");
    expect(status().textContent).toBe(button().getAttribute("aria-label"));
    expect(status().textContent).not.toBe("Copied");
  });

  it.each(["resolve", "reject"] as const)("drops an older copy: %s", async (settlement) => {
    const pending = Promise.withResolvers<void>();
    writeText.mockReturnValueOnce(pending.promise);
    const previous = button();
    previous.click();
    fixture.componentInstance.text.set("second");
    await settle();
    expect(button()).not.toBe(previous);
    expect(button().disabled).toBe(false);
    button().click();
    await settle();
    if (settlement === "resolve") pending.resolve();
    else pending.reject(new Error("Synthetic clipboard rejection"));
    await settle();
    expect(fallback).not.toHaveBeenCalled();
    expect(writeText.mock.calls).toEqual([["first"], ["second"]]);
    expect(status().textContent).toBe("Copied");

    fixture.componentInstance.text.set("third");
    await settle();
    expect(status().hidden).toBe(true);
    expect(button().title).toBe("Copy as markdown");
    await settle(1_500);
    expect(button().getAttribute("aria-label")).toBe("Copy as markdown");
  });

  it("keeps the focus and a pending copy when its label changes", async () => {
    const pending = Promise.withResolvers<void>();
    writeText.mockReturnValueOnce(pending.promise);
    const same = button();
    same.focus();
    same.click();
    fixture.componentInstance.label.set("Copier la valeur");
    await settle();
    expect(button()).toBe(same);
    expect(document.activeElement).toBe(same);
    pending.resolve();
    await settle();
    expect(same.getAttribute("aria-label")).toBe("Copied");
    await settle(1_500);
    expect(same.getAttribute("aria-label")).toBe("Copier la valeur");
  });

  it("does not take the focus back from another control", async () => {
    const pending = Promise.withResolvers<void>();
    writeText.mockReturnValueOnce(pending.promise);
    button().focus();
    button().click();
    button().click();
    expect(writeText).toHaveBeenCalledTimes(1);
    const input = (fixture.nativeElement as HTMLElement).querySelector("input")!;
    input.focus();
    pending.resolve();
    await settle();
    expect(document.activeElement).toBe(input);
    expect(button().disabled).toBe(false);
  });
});
