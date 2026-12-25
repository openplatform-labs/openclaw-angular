import { runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { t } from "@ui/lib/reactive/i18n.ts";
import { createFrameClock } from "@ui/test-helpers/animation-frame-clock.ts";
import { createMediaQueryList } from "@ui/test-helpers/media-query.ts";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { createComposerPlaceholder } from "./composer-placeholder";

const target = () => t("newSession.messagePlaceholder");

function mount(reducedMotion = false) {
  const clock = createFrameClock();
  vi.stubGlobal("requestAnimationFrame", clock.request);
  vi.stubGlobal("cancelAnimationFrame", clock.cancel);
  vi.stubGlobal("matchMedia", (media: string) =>
    createMediaQueryList(media, reducedMotion && media === "(prefers-reduced-motion: reduce)"),
  );
  const textarea = document.body.appendChild(document.createElement("textarea"));
  onTestFinished(() => textarea.remove());
  const options = signal<{ message: string; nativeTerminal?: boolean; dictationActive?: boolean }>({
    message: "",
  });
  const injector = createPageInjector();
  const placeholder = runInInjectionContext(injector, () =>
    createComposerPlaceholder(options, () => textarea),
  );
  TestBed.tick();
  return {
    clock,
    injector,
    options,
    placeholder,
    textarea,
    advance: (timestamp: number) => {
      clock.flush(timestamp);
      TestBed.tick();
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

it("goes on writing through draft refreshes and stops with the composer", () => {
  const view = mount();
  view.advance(0);
  view.advance(206);
  expect(view.placeholder()).toBe(target().slice(0, 1));
  view.options.set({ message: "" });
  TestBed.tick();
  view.advance(232);
  expect(view.placeholder()).toBe(target().slice(0, 2));
  view.injector.destroy();
  expect(view.clock.frames.size).toBe(0);
});

it("ends at the whole text and stays there", () => {
  const view = mount();
  view.advance(0);
  view.advance(60_000);
  expect(view.placeholder()).toBe(target());
  expect(view.clock.frames.size).toBe(0);
});

it("shows the whole text at once after the user wrote something", () => {
  const view = mount();
  view.advance(0);
  view.advance(206);
  view.options.set({ message: "Keep this draft" });
  TestBed.tick();
  expect(view.placeholder()).toBe(target());
  expect(view.clock.frames.size).toBe(0);
  view.options.set({ message: "" });
  TestBed.tick();
  expect(view.placeholder()).toBe(target());
  expect(view.clock.frames.size).toBe(0);
});

it("does not move for someone who asked for less motion", () => {
  const view = mount(true);
  expect(view.placeholder()).toBe(target());
  expect(view.clock.frames.size).toBe(0);
});

it("is empty while someone dictates and names the terminal prompt", () => {
  const view = mount(true);
  view.options.set({ message: "", dictationActive: true });
  expect(view.placeholder()).toBe("");
  view.options.set({ message: "", nativeTerminal: true });
  expect(view.placeholder()).toBe(t("newSession.nativeTerminalPrompt"));
});

it("stops when the text area left the document", () => {
  const view = mount();
  view.textarea.remove();
  view.advance(0);
  expect(view.clock.frames.size).toBe(0);
});
