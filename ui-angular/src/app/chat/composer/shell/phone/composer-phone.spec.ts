import { TestBed } from "@angular/core/testing";
import { expect, it, onTestFinished, vi } from "vitest";
import { queued, type ComposerFixtureOptions } from "../testing/composer-fixture";
import { prepareJsdomForComposer, renderComposer } from "../testing/composer-page";

prepareJsdomForComposer();
Element.prototype.animate ??= () => ({ cancel: () => undefined }) as unknown as Animation;

async function mount({ props, ...options }: ComposerFixtureOptions = {}) {
  const onComposerEditingChange = vi.fn<(editing: boolean) => void>();
  const page = await renderComposer({
    ...options,
    props: { mobileComposer: true, onComposerEditingChange, ...props },
  });
  const outside = document.body.appendChild(document.createElement("button"));
  onTestFinished(() => outside.remove());
  return {
    ...page,
    outside,
    onComposerEditingChange,
    shell: () => page.get(".agent-chat__composer-shell"),
    async focus(target: HTMLElement) {
      target.focus();
      await Promise.resolve();
      TestBed.tick();
    },
  };
}

it("keeps the draft and caret through controls, outside focus, and keyboard recovery", async () => {
  const page = await mount({
    draft: "A draft kept across focus changes",
    props: {
      mobileKeyboardVisible: true,
      queue: [queued("queued", { sendState: "waiting-idle" })],
    },
  });
  const field = page.textarea();
  const editing = page.onComposerEditingChange;
  expect(editing).toHaveBeenLastCalledWith(false);
  await page.focus(field);
  const text = "Updated draft kept across focus changes";
  page.type(text);
  field.setSelectionRange(2, 7);
  TestBed.tick();
  expect(editing).toHaveBeenLastCalledWith(true);
  for (const selector of [".agent-chat__input-btn--attach", ".chat-queue__remove"]) {
    await page.focus(page.get(selector));
    expect(editing).toHaveBeenLastCalledWith(true);
  }
  await page.focus(page.outside);
  expect(editing).toHaveBeenLastCalledWith(false);
  const kept = () => {
    expect(page.textarea()).toBe(field);
    expect(field.value).toBe(text);
    expect([field.selectionStart, field.selectionEnd]).toEqual([2, 7]);
  };
  kept();

  await page.focus(field);
  await page.patch({ mobileKeyboardVisible: false });
  expect(editing).toHaveBeenLastCalledWith(false);
  kept();
  expect(document.activeElement).toBe(field);

  editing.mockClear();
  page.pointer(field, "pointerdown");
  TestBed.tick();
  expect(editing).toHaveBeenLastCalledWith(true);
  expect(page.shell().dataset["composerEditing"]).toBe("true");
  const box = page.get(".agent-chat__input");
  expect(page.pointer(box, "mousedown").defaultPrevented).toBe(true);
  expect(page.pointer(field, "mousedown").defaultPrevented).toBe(false);
  expect(editing).not.toHaveBeenCalledWith(false);
  kept();
  expect(page.state.sent()).toEqual([]);
});

it("does not send when expansion moves an action beneath the first editor tap", async () => {
  const page = await mount({ draft: "Keep this" });
  page.pointer(page.textarea(), "pointerdown");
  await page.focus(page.textarea());
  page.pointer(page.primary(), "click", { detail: 1 });
  expect(page.state.sent()).toEqual([]);
  expect(page.textarea().value).toBe("Keep this");
  // The next tap starts on the button.
  page.pointer(page.primary(), "pointerdown");
  page.pointer(page.primary(), "click", { detail: 1 });
  expect(page.state.sent()).toEqual(["Keep this"]);
});

it("does not activate mobile editing in a desktop composer", async () => {
  const page = await mount({ props: { mobileComposer: false } });
  await page.focus(page.textarea());
  expect(page.onComposerEditingChange).not.toHaveBeenCalledWith(true);
  expect(page.query('[data-mobile-composer="true"]')).toBeNull();
});

it("says that nothing is edited when it goes away, and stops listening", async () => {
  const page = await mount();
  await page.focus(page.textarea());
  expect(page.onComposerEditingChange).toHaveBeenLastCalledWith(true);
  page.fixture.destroy();
  expect(page.onComposerEditingChange).toHaveBeenLastCalledWith(false);
  page.onComposerEditingChange.mockClear();
  await page.focus(page.outside);
  expect(page.onComposerEditingChange).not.toHaveBeenCalled();
});
