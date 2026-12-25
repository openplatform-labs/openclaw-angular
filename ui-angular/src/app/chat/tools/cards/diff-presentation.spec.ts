import { Injector, runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { DiffLine } from "@ui/lib/chat/tool-call-diff.ts";
import { describe, expect, it, vi } from "vitest";
import { DiffBlock } from "./diff-block";
import { createDiffPresentation, DIFF_SYNTAX_RUNTIME } from "./diff-presentation";
import { mountIn } from "./testing/mount-card";
import { flush, waitFor } from "./testing/settle";

const FUNCTION: DiffLine[] = [
  { kind: "ctx", text: "function greet() {", lineNo: 1 },
  { kind: "del", text: "  return 'one';", lineNo: 2 },
  { kind: "add", text: "  return 'two';", lineNo: 2 },
  { kind: "ctx", text: "}", lineNo: 3 },
  { kind: "ctx", text: "greet();", lineNo: 4 },
];

const texts = (container: Element, selector: string) =>
  [...container.querySelectorAll(selector)].map((element) => element.textContent);

describe("the syntax of a diff", () => {
  it("colours both sides and marks the changed words within the colours", async () => {
    const { container } = mountIn(DiffBlock, {
      lines: () => FUNCTION,
      file: () => ({ path: "src/greet.ts" }),
    });
    flush();
    expect(texts(container, ".chat-diff__text")).toEqual(FUNCTION.map(({ text }) => text));
    expect(container.querySelector("[class*=tok-]")).toBeNull();
    await waitFor(() =>
      expect(texts(container, ".tok-keyword")).toEqual(["function", "return", "return"]),
    );
    expect(texts(container, ".tok-string.chat-diff__change--del").join("")).toContain("one");
    expect(texts(container, ".tok-string.chat-diff__change--add").join("")).toContain("two");
    expect(texts(container, ".chat-diff__text")).toEqual(FUNCTION.map(({ text }) => text));
    // A tool card has no folding.
    expect(container.querySelector("button")).toBeNull();
  });

  it("folds a function and shows how much it hides", async () => {
    const lines = signal(FUNCTION);
    const presentation = runInInjectionContext(TestBed.inject(Injector), () =>
      createDiffPresentation({
        get lines() {
          return lines();
        },
        file: { path: "greet.ts" },
      }),
    );
    const { container } = mountIn(DiffBlock, {
      lines,
      file: () => ({ path: "greet.ts" }),
      presentation: () => presentation,
    });
    const toggle = () => container.querySelector<HTMLButtonElement>(".session-diff__code-toggle");
    await waitFor(() => expect(toggle()).not.toBeNull());
    expect(toggle()?.getAttribute("aria-label")).toBe("Collapse code at line 1");
    expect(toggle()?.getAttribute("aria-expanded")).toBe("true");
    toggle()?.click();
    flush();
    expect(texts(container, ".chat-diff__text")).toEqual(["function greet() {", "greet();"]);
    expect(toggle()?.getAttribute("aria-expanded")).toBe("false");
    const placeholder = container.querySelector<HTMLButtonElement>(
      ".session-diff__code-placeholder",
    );
    expect(texts(placeholder!, ".chat-diffstat__add, .chat-diffstat__del")).toEqual(["+1", "-1"]);
    placeholder?.click();
    flush();
    expect(texts(container, ".chat-diff__text")).toHaveLength(FUNCTION.length);
    presentation.collapse(true);
    flush();
    expect(texts(container, ".chat-diff__text")).toHaveLength(2);
    // Another diff has nothing to keep folded.
    lines.set([{ kind: "add", text: "const next = 1;", lineNo: 1 }]);
    flush();
    expect(presentation.closed().size).toBe(0);
    await waitFor(() => expect(texts(container, ".tok-keyword")).toEqual(["const"]));
  });

  it("is not read for a diff that is closed, and a failure leaves the plain lines", async () => {
    const load = vi.fn(() => Promise.reject(new Error("offline")));
    TestBed.configureTestingModule({
      providers: [{ provide: DIFF_SYNTAX_RUNTIME, useValue: load }],
    });
    const active = signal(false);
    const presentation = runInInjectionContext(TestBed.inject(Injector), () =>
      createDiffPresentation({
        get active() {
          return active();
        },
        lines: FUNCTION,
        file: { path: "greet.ts" },
      }),
    );
    flush();
    expect(load).not.toHaveBeenCalled();
    active.set(true);
    flush();
    expect(load).toHaveBeenCalledOnce();
    await Promise.resolve();
    expect(presentation.tokens(FUNCTION[0]!)).toBeUndefined();
    expect(presentation.visibility().lines).toEqual(FUNCTION);
    expect(presentation.visibility().starts.size).toBe(0);
  });
});
