import { runInInjectionContext, signal } from "@angular/core";
import { onTestFinished } from "vitest";
import { createPageInjector } from "../../../../../core/adapters/testing/gateway-fixture";
import { ComposerElement } from "../../../../../pages/chat/composer-state";
import { prepareJsdomForCarbon } from "../../../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../../../shared/floating/testing/popover-dom";
import { renderView } from "../../../testing/view-page";
import { createComposerTaskSlot } from "../task-card";
import { ComposerTaskCardView } from "./composer-task-card";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

async function mount() {
  const textarea = document.createElement("textarea");
  textarea.value = "my draft";
  document.body.append(textarea);
  onTestFinished(() => textarea.remove());
  const element = new ComposerElement();
  element.attach(textarea);
  const draft = signal(textarea.value);
  textarea.addEventListener("input", () => draft.set(textarea.value));
  const send = vi.fn(() => true);
  const slot = runInInjectionContext(createPageInjector(), () =>
    createComposerTaskSlot({
      composer: { draft, element },
      canCompose: signal(true),
      locked: signal(false),
      keyHints: signal(true),
      send,
      draftKey: signal("session-1"),
    }),
  );
  const page = await renderView(ComposerTaskCardView, { slot });
  textarea.focus();
  return { ...page, textarea, send, slot };
}
const card = ".agent-chat__composer-status";

/** Port of chat-composer-task.test.tsx. */
describe("work on the draft by a plugin", () => {
  it("proposes a text beside the draft, and puts it in and takes it back without sending it", async () => {
    const page = await mount();
    void page.slot.tasks.offer("rewritten", { title: "Rewrite" }, new AbortController().signal);
    await page.settle();
    expect(page.get(card).getAttribute("role")).toBe("region");
    expect(document.activeElement).toBe(page.textarea);
    expect(page.textarea.value).toBe("my draft");
    await page.click(page.all(`${card} button`).at(-1)!);
    expect(page.textarea.value).toBe("rewritten");
    expect(page.get(card).getAttribute("role")).toBe("status");
    const command = vi.fn(() => true);
    document.execCommand = command;
    await page.click(page.get(`${card} button`));
    expect(command).toHaveBeenCalledExactlyOnceWith("undo");
    expect(page.query(card)).toBeNull();
    expect(page.send).not.toHaveBeenCalled();
  });

  it("shows the steps, stops on request, and offers another try after a failure", async () => {
    const page = await mount();
    const retry = vi.fn();
    const start = () =>
      page.slot.tasks.start({ title: "Research", signal: new AbortController().signal, retry });
    const task = start();
    task.update({ steps: [{ label: "Read", state: "running" }], summary: "Two sources" });
    await page.settle();
    expect(page.text(page.get(".agent-chat__composer-task-steps"))).toContain("Read");
    await page.click(page.get(`${card} button`));
    expect(task.signal.aborted).toBe(true);
    expect(page.query(card)).toBeNull();

    start().fail("No network");
    await page.settle();
    expect(page.get(card).getAttribute("role")).toBe("alert");
    expect(page.text(page.get(card))).toContain("No network");
    expect(document.activeElement).toBe(page.textarea);
    await page.click(page.all(`${card} button`).at(-1)!);
    expect(retry).toHaveBeenCalledOnce();
  });
});
