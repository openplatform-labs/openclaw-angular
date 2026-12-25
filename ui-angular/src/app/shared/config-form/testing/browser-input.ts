import { TestBed } from "@angular/core/testing";

/**
 * Test support only: stands in for `vitest/browser`, so that original tests made for a real browser
 * also run in jsdom. It moves the focus and sends the events that a person would cause. Sizes and
 * the browser's own number stepping are checked in a real browser.
 */
function focusFrom(target: Element): void {
  const focusable = target.closest<HTMLElement>(
    "button, input, select, textarea, summary, a[href]",
  );
  if (focusable) focusable.focus();
  else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
}

function click(target: Element): void {
  if (target !== document.activeElement) {
    leave();
    focusFrom(target);
  }
  (target as HTMLElement).click();
}

const edited = new WeakSet<Element>();

/** A browser reports a change when an edited field loses the focus. */
function leave(): void {
  const field = document.activeElement;
  if (field && edited.delete(field)) field.dispatchEvent(new Event("change", { bubbles: true }));
}

function type(field: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  field.value = value;
  edited.add(field);
  field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
}

const isField = (element: Element | null): element is HTMLInputElement | HTMLTextAreaElement =>
  element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement;

function press(key: string): void {
  const target = document.activeElement ?? document.body;
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  if (!target.dispatchEvent(event)) return;
  if (key === "Enter" && target instanceof HTMLButtonElement) target.click();
  else if (key.length === 1 && isField(target)) type(target, target.value + key);
}

/** The page has time to render between two actions. */
async function act(action: () => void): Promise<void> {
  action();
  TestBed.tick();
}

export const userEvent = {
  click: (target: Element): Promise<void> => act(() => click(target)),
  keyboard: async (text: string): Promise<void> => {
    for (const [token, name] of text.matchAll(/\{(\w+)\}|./gu)) {
      await act(() => press(name ?? token));
    }
  },
  selectOptions: (select: HTMLSelectElement, option: HTMLOptionElement): Promise<void> =>
    act(() => {
      select.value = option.value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }),
};

export const page = {
  elementLocator: (target: Element) => ({
    click: (): Promise<void> => act(() => click(target)),
    fill: (value: string): Promise<void> =>
      act(() => {
        if (!isField(target)) throw new Error("Only a field can be filled");
        if (target !== document.activeElement) {
          leave();
          target.focus();
        }
        type(target, value);
      }),
  }),
};
