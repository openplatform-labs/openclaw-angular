import { Component, input, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { ComposerWidth } from "./composer-width";
import type { ComposerWidthOptions } from "./composer-width-options";

@Component({
  imports: [ComposerWidth],
  template: `
    <section class="chat">
      <div #shell class="agent-chat__composer-shell">
        <div #field class="agent-chat__input"><textarea></textarea></div>
        <openclaw-composer-width [options]="options()" [shell]="shell" [field]="field" />
      </div>
    </section>
  `,
})
class WidthPage {
  readonly options = input.required<ComposerWidthOptions>();
}

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function transcriptOf(size: number) {
  const transcript = document.body.appendChild(document.createElement("div"));
  onTestFinished(() => transcript.remove());
  const width = vi.fn(() => size);
  Object.defineProperty(transcript, "clientWidth", { get: width });
  return { transcript, width };
}

/** A composer of 700 pixels in a page of 1000. */
async function setup(options: ComposerWidthOptions) {
  const fixture = TestBed.createComponent(WidthPage);
  const root: HTMLElement = fixture.nativeElement;
  document.body.append(root);
  const page = root.querySelector<HTMLElement>(".chat")!;
  const shell = root.querySelector<HTMLElement>(".agent-chat__composer-shell")!;
  Object.defineProperty(page, "clientWidth", { value: 1000 });
  const shellWidth = signal(700);
  vi.spyOn(shell, "getBoundingClientRect").mockImplementation(
    () => new DOMRect(0, 0, shellWidth(), 100),
  );
  const apply = async (next: ComposerWidthOptions) => {
    fixture.componentRef.setInput("options", next);
    await fixture.whenStable();
  };
  await apply(options);
  const edge = () => root.querySelector<HTMLElement>("[role=separator]");
  return {
    fixture,
    shell,
    shellWidth,
    apply,
    edge,
    open: async () => {
      shell.dispatchEvent(new Event("pointerenter"));
      await vi.waitFor(async () => {
        await fixture.whenStable();
        expect(edge()).not.toBeNull();
      });
      return edge()!;
    },
  };
}

const key = (target: HTMLElement, name: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent("keydown", {
    key: name,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  target.dispatchEvent(event);
  return event;
};

/** Port of ui/src/pages/chat/components/chat-composer-width-ref.test.tsx. */
it("measures the transcript again only when the transcript changes", async () => {
  const first = transcriptOf(900);
  const second = transcriptOf(800);
  const options = (transcript: HTMLElement): ComposerWidthOptions => ({
    chatMessageMaxWidth: "60rem",
    onComposerWidthChange: () => undefined,
    getTranscriptElement: () => transcript,
  });
  const { apply, shell, fixture } = await setup(options(first.transcript));
  expect(first.width).toHaveBeenCalledOnce();
  await apply(options(first.transcript));
  expect(first.width).toHaveBeenCalledOnce();
  await apply(options(second.transcript));
  expect(second.width).toHaveBeenCalledOnce();
  window.dispatchEvent(new Event("resize"));
  expect(second.width).toHaveBeenCalledTimes(2);
  fixture.destroy();
  expect(shell.style.maxWidth).toBe("");
});

it("has no edge when the width is fixed", async () => {
  const { shell, edge, fixture } = await setup({ chatMessageMaxWidth: "60rem" });
  shell.dispatchEvent(new Event("pointerenter"));
  await fixture.whenStable();
  expect(edge()).toBeNull();
  expect(shell.style.maxWidth).toBe("");
});

it("changes the width by steps within the page, and takes it back", async () => {
  const change = vi.fn<(value: string | undefined) => void>();
  const options = { chatMessageMaxWidth: "700px", onComposerWidthChange: change };
  const { open, shellWidth, apply } = await setup(options);
  const edge = await open();
  expect(edge.getAttribute("aria-label")).toBe("Resize message width");
  expect(["now", "min", "max"].map((name) => edge.getAttribute(`aria-value${name}`))).toEqual([
    "700",
    "480",
    "964",
  ]);
  expect(key(edge, "ArrowLeft").defaultPrevented).toBe(true);
  expect(change).toHaveBeenLastCalledWith("720px");
  await apply({ ...options, chatMessageMaxWidth: "720px" });
  shellWidth.set(960);
  key(edge, "ArrowLeft");
  expect(change).toHaveBeenLastCalledWith("964px");
  shellWidth.set(490);
  key(edge, "ArrowRight");
  expect(change).toHaveBeenLastCalledWith("480px");
  expect(key(edge, "ArrowRight", { metaKey: true }).defaultPrevented).toBe(false);
  key(edge, "Home");
  expect(change).toHaveBeenLastCalledWith("700px");
});

it("takes back to a width that was set elsewhere", async () => {
  const change = vi.fn<(value: string | undefined) => void>();
  const options = { chatMessageMaxWidth: "700px", onComposerWidthChange: change };
  const { open, apply } = await setup(options);
  const edge = await open();
  await apply({ ...options, chatMessageMaxWidth: "800px" });
  edge.dispatchEvent(new MouseEvent("dblclick", { cancelable: true }));
  expect(change).toHaveBeenLastCalledWith("800px");
});

it("follows the pointer on both sides and saves at the end", async () => {
  const change = vi.fn<(value: string | undefined) => void>();
  const { open, fixture } = await setup({
    chatMessageMaxWidth: "700px",
    onComposerWidthChange: change,
  });
  const edge = await open();
  Object.assign(edge, {
    setPointerCapture: vi.fn(),
    releasePointerCapture: vi.fn(),
    hasPointerCapture: () => true,
  });
  const pointer = (type: string, clientX: number) =>
    Object.assign(new MouseEvent(type, { clientX, button: 0, bubbles: true, cancelable: true }), {
      pointerId: 1,
      isPrimary: true,
    });
  edge.dispatchEvent(pointer("pointerdown", 100));
  window.dispatchEvent(pointer("pointermove", 50));
  expect(change).not.toHaveBeenCalled();
  window.dispatchEvent(pointer("pointerup", 50));
  expect(change).toHaveBeenCalledExactlyOnceWith("800px");

  edge.dispatchEvent(pointer("pointerdown", 100));
  window.dispatchEvent(pointer("pointermove", 101));
  window.dispatchEvent(pointer("pointerup", 101));
  edge.dispatchEvent(pointer("pointerdown", 100));
  window.dispatchEvent(pointer("pointermove", 50));
  fixture.destroy();
  expect(change).toHaveBeenCalledOnce();
});
