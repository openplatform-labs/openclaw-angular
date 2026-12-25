import { Component, signal } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CopyText } from "./copy-text";

@Component({
  imports: [CopyText],
  template: `<app-copy-text label="Copy code" [text]="text()" [kind]="kind()" />`,
})
class Host {
  readonly text = signal("first");
  readonly kind = signal<"button" | "ghost" | "link">("button");
}

const writeText = vi.fn<(text: string) => Promise<void>>();
const fallback = vi.fn(() => true);
const originals = [
  [navigator, "clipboard", Object.getOwnPropertyDescriptor(navigator, "clipboard")],
  [document, "execCommand", Object.getOwnPropertyDescriptor(document, "execCommand")],
] as const;

let fixture: ComponentFixture<Host>;
const root = () => fixture.nativeElement as HTMLElement;
const button = () => root().querySelector("button")!;
const shown = () => root().querySelector(".shown")!.textContent.trim();
const status = () => root().querySelector<HTMLElement>('[role="status"]')!;

async function settle(ms = 0): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  TestBed.tick();
}

describe("CopyText", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    writeText.mockReset().mockResolvedValue(undefined);
    fallback.mockReset().mockReturnValue(true);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    Object.defineProperty(document, "execCommand", { configurable: true, value: fallback });
    fixture = TestBed.createComponent(Host);
    document.body.append(root());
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

  it.each(["button", "ghost", "link"] as const)("copies and says so as a %s", async (kind) => {
    fixture.componentInstance.kind.set(kind);
    TestBed.tick();
    expect([button().type, shown(), status().hidden]).toEqual(["button", "Copy code", true]);
    button().click();
    await settle();
    expect(writeText.mock.calls).toEqual([["first"]]);
    expect([shown(), status().hidden, status().textContent]).toEqual(["Copied", false, "Copied"]);
    await settle(10_000);
    expect([shown(), status().hidden]).toEqual(["Copy code", true]);
  });

  it("keeps its label and shows a message when nothing was copied", async () => {
    writeText.mockRejectedValue(new Error("Denied"));
    fallback.mockReturnValue(false);
    button().click();
    await settle();
    expect(shown()).toBe("Copy code");
    expect(status().textContent).toBe("Couldn’t copy. Try again.");
    expect([status().hidden, status().className]).toEqual([false, "failed"]);
  });

  it("starts anew with another text", async () => {
    button().click();
    await settle();
    fixture.componentInstance.text.set("second");
    TestBed.tick();
    expect(shown()).toBe("Copy code");
    button().click();
    await settle();
    expect(writeText).toHaveBeenLastCalledWith("second");
  });
});
