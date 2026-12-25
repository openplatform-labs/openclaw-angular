import {
  createEnvironmentInjector,
  EnvironmentInjector,
  runInInjectionContext,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { undo } from "@codemirror/commands";
import { StateEffect } from "@codemirror/state";
import { Decoration, EditorView } from "@codemirror/view";
import type { HumanMention } from "@ui/lib/chat/chat-types.ts";
import {
  focusComposerInput,
  readComposerEditor,
  selectComposerInput,
  syncComposerInput,
} from "@ui/lib/composer-input.ts";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { mountComposerEditor, type ComposerEditorOptions } from "./chip-editor-view";
import { injectComposerChips } from "./composer-chips";
import { stubTextLayout } from "./testing/editor-page";

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  const restore = stubTextLayout();
  return () => {
    restore();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.replaceChildren();
  };
});

function textareaOf(value: string) {
  const parent = document.createElement("div");
  const input = document.createElement("textarea");
  input.value = value;
  parent.append(input);
  document.body.append(parent);
  return input;
}

/** The view without the parts for people, skills and sessions. */
function mount(value: string, options: ComposerEditorOptions) {
  const input = textareaOf(value);
  const { view, destroy } = mountComposerEditor(input, options);
  onTestFinished(destroy);
  return { input, view };
}

describe("the view over the textarea", () => {
  it("reuses effects that did not change, and combines them with other attributes", async () => {
    const iterate = vi.fn(() => [][Symbol.iterator]());
    let effects: readonly StateEffect<unknown>[] = Object.freeze(
      Object.assign([], { [Symbol.iterator]: iterate }),
    );
    const marker = StateEffect.define<string>();
    const received: string[] = [];
    const { input, view } = mount("Hello", {
      extensions: EditorView.updateListener.of((update) => {
        for (const effect of update.transactions.flatMap((transaction) => transaction.effects)) {
          if (effect.is(marker)) {
            received.push(effect.value);
          }
        }
      }),
      sync: () => effects,
    });
    iterate.mockClear();
    syncComposerInput(input);
    await Promise.resolve();
    syncComposerInput(input);
    await Promise.resolve();
    expect(iterate).not.toHaveBeenCalled();
    effects = Object.freeze([marker.of("first"), marker.of("second")]);
    input.value = "Changed";
    input.setAttribute("aria-label", "Updated message");
    syncComposerInput(input);
    await Promise.resolve();
    expect(view.state.doc.toString()).toBe("Changed");
    expect(view.contentDOM.getAttribute("aria-label")).toBe("Updated message");
    expect(received).toEqual(["first", "second"]);
    expect(effects.map((effect) => effect.value)).toEqual(["first", "second"]);
  });

  it("shows other decorations too", () => {
    const { input, view } = mount("Hello world", {
      extensions: EditorView.decorations.of(
        Decoration.set([Decoration.mark({ class: "test-inline-highlight" }).range(0, 5)]),
      ),
    });
    expect(view.dom.querySelector(".test-inline-highlight")?.textContent).toBe("Hello");
    expect(view.dom.querySelector(".chat-composer-mention")).toBeNull();
    focusComposerInput(input);
    selectComposerInput(input, 2, 2);
    view.dispatch(view.state.replaceSelection("!"), { userEvent: "input.type" });
    expect(input.value).toBe("He!llo world");
    expect(undo(view)).toBe(true);
    expect(input.value).toBe("Hello world");
  });
});

describe("the connection of a textarea", () => {
  const alex: readonly HumanMention[] = [{ profileId: "alex-one", start: 0, end: 5 }];

  function connect(value: string, getMentions: () => readonly HumanMention[]) {
    const input = textareaOf(value);
    const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
    const release = runInInjectionContext(injector, injectComposerChips)(input, getMentions);
    return { input, release };
  }

  it("does nothing after it was released, also not from a frame that waits", async () => {
    const getMentions = vi.fn(() => alex);
    const queued: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      queued.push(callback);
      return 0;
    });
    const { input, release } = connect("", getMentions);
    input.dispatchEvent(new CompositionEvent("compositionstart"));
    input.value = "@Alex";
    input.setAttribute("aria-label", "Composing");
    await Promise.resolve();
    expect(input.hidden).toBe(false);
    input.dispatchEvent(new CompositionEvent("compositionend"));
    expect(queued).toHaveLength(1);
    release();
    getMentions.mockClear();
    queued[0]!(performance.now());
    expect(getMentions).not.toHaveBeenCalled();
    expect(readComposerEditor(input)).toBeUndefined();
  });

  it("gives the textarea back as it was", async () => {
    const { input, release } = connect("@Alex", () => alex);
    await vi.waitFor(() => expect(readComposerEditor(input)).toBeDefined());
    release();
    expect(readComposerEditor(input)).toBeUndefined();
    expect(input.hidden).toBe(false);
    expect(input.getAttribute("style") ?? "").toBe("");
    expect(input.parentElement!.children).toHaveLength(1);
  });
});
