import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorkingPhrase } from "./working-phrase";

const SHOW_AFTER_MS = 30_000;
const ROTATE_EVERY_MS = 45_000;
const NOW = 2_000_000_000;

describe("openclaw-working-phrase", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  function mount(inputs: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(WorkingPhrase);
    for (const [name, value] of Object.entries({ seed: "run", startMs: NOW, ...inputs })) {
      fixture.componentRef.setInput(name, value);
    }
    TestBed.tick();
    const host = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      host,
      text: () => host.textContent.replace(/\s+/gu, " ").trim(),
      async after(ms: number) {
        await vi.advanceTimersByTimeAsync(ms);
        TestBed.tick();
      },
    };
  }

  it("says nothing for half a minute and then keeps a phrase until its turn ends", async () => {
    const view = mount();
    expect(view.host.style.display).toBe("contents");
    await view.after(SHOW_AFTER_MS - 1_000);
    expect(view.text()).toBe("");
    await view.after(1_000);
    const first = view.text();
    expect(first).toMatch(/^· [A-Z]\S+$/u);
    expect(first).not.toContain("chat.progressLabels");
    await view.after(ROTATE_EVERY_MS - 1_000);
    expect(view.text()).toBe(first);
    await view.after(1_000);
    expect(view.text()).toMatch(/^· \S+$/u);
    expect(view.text()).not.toBe(first);
  });

  it.each([1, 6, 19])("shows each of %i phrases of a theme before one returns", async (count) => {
    const phrases = Array.from({ length: count }, (_, index) => `Phrase ${index + 1}`);
    const view = mount({ phrases });
    await view.after(SHOW_AFTER_MS);
    const shown = [view.text()];
    for (let turn = 1; turn < count; turn++) {
      await view.after(ROTATE_EVERY_MS);
      shown.push(view.text());
    }
    expect(new Set(shown)).toEqual(new Set(phrases.map((phrase) => `· ${phrase}`)));
    const [first] = shown;
    await view.after(ROTATE_EVERY_MS);
    expect(view.text()).toBe(first);
  });

  it("shows nothing for a theme without phrases or a run that has not started", async () => {
    const view = mount({ phrases: [] });
    await view.after(SHOW_AFTER_MS + ROTATE_EVERY_MS);
    expect(view.text()).toBe("");
    expect(vi.getTimerCount()).toBe(0);
    view.fixture.componentRef.setInput("phrases", undefined);
    TestBed.tick();
    expect(view.text()).toMatch(/^· \S+$/u);
    view.fixture.componentRef.setInput("startMs", null);
    TestBed.tick();
    expect(view.text()).toBe("");
    expect(vi.getTimerCount()).toBe(0);
  });
});
