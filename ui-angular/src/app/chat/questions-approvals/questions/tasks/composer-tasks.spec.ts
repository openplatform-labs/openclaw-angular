import { runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { onTestFinished } from "vitest";
import { createPageInjector } from "../../../../core/adapters/testing/gateway-fixture";
import { ComposerElement } from "../../../../pages/chat/composer-state";
import { createComposerTaskSlot, formatTaskElapsed } from "./task-card";

function mount(value = "my draft") {
  const textarea = document.createElement("textarea");
  textarea.value = value;
  document.body.append(textarea);
  onTestFinished(() => textarea.remove());
  const element = new ComposerElement();
  element.attach(textarea);
  const draft = signal(value);
  textarea.addEventListener("input", () => draft.set(textarea.value));
  const canCompose = signal(true);
  const locked = signal(false);
  const keyHints = signal(true);
  const draftKey = signal("session-1");
  const send = vi.fn(() => true);
  const page = createPageInjector();
  const slot = runInInjectionContext(page, () =>
    createComposerTaskSlot({
      composer: { draft, element },
      canCompose,
      locked,
      keyHints,
      send,
      draftKey,
    }),
  );
  TestBed.tick();
  const start = (title = "Rewrite", retry?: () => void) =>
    slot.tasks.start({ title, signal: new AbortController().signal, retry });
  return { textarea, draft, canCompose, locked, keyHints, draftKey, send, page, slot, start };
}

describe("composer tasks", () => {
  /** Port of ui/src/lib/chat/composer-tasks.runtime.test.ts. */
  it("keeps a proposal and its Undo while the editor is locked", async () => {
    const { slot, textarea } = mount();
    const { tasks } = slot;
    const outcome = tasks.offer("rewritten", { title: "Rewrite" }, new AbortController().signal);
    textarea.readOnly = true;
    expect(tasks.accept(textarea)).toBe(false);
    expect(slot.view()?.kind).toBe("proposal");
    expect(textarea.value).toBe("my draft");
    textarea.readOnly = false;
    slot.accept();
    await expect(outcome).resolves.toBe("accepted");
    expect(textarea.value).toBe("rewritten");
    TestBed.tick();
    textarea.readOnly = true;
    slot.undo();
    expect(tasks.accepted?.title).toBe("Rewrite");
    expect(slot.view()).toMatchObject({
      kind: "accepted",
      hint: expect.stringMatching(/^Rewrite/),
    });
  });

  it("shows what a plugin does, the latest step first, and how long it takes", () => {
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    const { slot, start } = mount();
    const task = start("Research");
    TestBed.tick();
    expect(slot.view()).toMatchObject({ kind: "working", title: "Research", elapsed: "0s" });
    expect(slot.announcement()).toContain("Research");
    task.update({
      steps: [
        { label: "Search", state: "done" },
        { label: "Read", state: "running" },
      ],
      summary: "Two sources",
    });
    vi.advanceTimersByTime(65_000);
    expect(slot.view()).toMatchObject({
      elapsed: "1m 05s",
      summary: "Two sources",
      steps: [
        { glyph: "•", label: "Read" },
        { glyph: "✓", label: "Search" },
      ],
    });
    slot.cancel();
    TestBed.tick();
    expect(task.signal.aborted).toBe(true);
    expect(slot.view()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    task.update({ summary: "Too late" });
    expect(task.fail("Too late")).toBe(false);
    expect(slot.view()).toBeNull();
  });

  it("puts a text in by itself unless an input method composes", async () => {
    const { slot, textarea, send, start } = mount();
    await expect(start().propose("inserted", { title: "Insert", insert: true })).resolves.toBe(
      "accepted",
    );
    expect(textarea.value).toBe("inserted");
    expect(send).not.toHaveBeenCalled();
    await start().propose("sent", { title: "Send", send: true });
    expect(send).toHaveBeenCalledOnce();
    textarea.dispatchEvent(new CompositionEvent("compositionstart"));
    void start().propose("later", { title: "Send", send: true });
    expect(textarea.value).toBe("sent");
    expect(slot.view()).toMatchObject({ kind: "proposal", text: "later" });
    expect(send).toHaveBeenCalledOnce();
  });

  it("says what a proposal replaces, and when it cannot be used", () => {
    const { slot, draft, locked, canCompose, keyHints, start } = mount();
    void start().propose("rewritten", { title: "Rewrite" });
    const view = () => {
      const current = slot.view();
      if (current?.kind !== "proposal") {
        throw new Error("No proposal");
      }
      return current;
    };
    const replaces = view().hint;
    expect(view().use).toMatchObject({ disabled: false, key: expect.any(String) });
    draft.set(" ");
    expect(view().hint).not.toBe(replaces);
    locked.set(true);
    expect(view().use.disabled).toBe(true);
    locked.set(false);
    canCompose.set(false);
    expect(view().use.disabled).toBe(true);
    slot.accept();
    expect(slot.view()?.kind).toBe("proposal");
    keyHints.set(false);
    expect(view().use.key).toBeUndefined();
  });

  it("offers a retry only for a task that can start again", () => {
    const { slot, start } = mount();
    const retry = vi.fn();
    start("Research", retry).fail("No network");
    expect(slot.view()).toMatchObject({
      kind: "failed",
      message: "No network",
      hint: expect.stringMatching(/^Research/),
      retryLabel: expect.any(String),
    });
    slot.retry();
    expect(retry).toHaveBeenCalledOnce();
    expect(slot.view()).toBeNull();
    expect(slot.tasks.report("Voice", "Failed")).toBe(true);
    expect(slot.view()).toMatchObject({ kind: "failed", retryLabel: undefined });
  });

  it("drops the Undo once the user writes on", async () => {
    const { slot, draft, start } = mount();
    await start().propose("inserted", { title: "Insert", insert: true });
    TestBed.tick();
    expect(slot.view()?.kind).toBe("accepted");
    draft.set("inserted and more");
    TestBed.tick();
    expect(slot.view()).toBeNull();
  });

  it("dismisses what waits with another draft or with the composer", async () => {
    const { slot, draftKey, page, start } = mount();
    const first = start().propose("one", { title: "One" });
    draftKey.set("session-2");
    TestBed.tick();
    await expect(first).resolves.toBe("dismissed");
    expect(slot.view()).toBeNull();
    const second = start();
    page.destroy();
    expect(second.signal.aborted).toBe(true);
    expect(() => start()).toThrow();
  });

  it("formats the elapsed time", () => {
    expect([0, 59_999, 60_000, 3_661_000].map((end) => formatTaskElapsed(0, end))).toEqual([
      "0s",
      "59s",
      "1m 00s",
      "61m 01s",
    ]);
  });
});
