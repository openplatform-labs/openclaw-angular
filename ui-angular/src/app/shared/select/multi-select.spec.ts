import { Component, signal, viewChild } from "@angular/core";
import { DeferBlockBehavior, TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clickOn, focused, type Page, point, press, renderPage } from "../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import { MultiSelect, type MultiSelectOption, PickerLeading } from "./multi-select";

prepareJsdomForPopovers();

const OPTIONS: MultiSelectOption[] = [
  { value: "anthropic/opus", label: "Claude Opus", provider: "anthropic" },
  { value: "anthropic/haiku", label: "Claude Haiku", provider: "anthropic", description: "Small" },
  { value: "openai/gpt", label: "GPT", provider: "openai" },
  { value: "openai/pro", label: "GPT Pro", disabled: true, disabledReason: "No key" },
  { value: "google/gemini", label: "Gemini", provider: "google" },
];

@Component({
  imports: [MultiSelect, PickerLeading],
  template: `
    <button id="before">Before</button>
    <openclaw-multi-select
      label="Fallbacks"
      inputId="fallbacks"
      describedBy="hint"
      placeholder="Add a fallback"
      [options]="options()"
      [value]="value()"
      [allowCustom]="allowCustom()"
      [disabled]="disabled()"
      [invalid]="invalid()"
      [isExcluded]="isExcluded()"
      [valueKey]="valueKey()"
      [loading]="loading()"
      [error]="error()"
      (valueChange)="changed($event)"
      (opened)="opened()"
      (retry)="retry()"
    >
      <ng-template [appPickerLeading]="options()" let-option>
        @if (option.provider) {
          <i class="art">{{ option.provider }}</i>
        }
      </ng-template>
    </openclaw-multi-select>
    <p id="hint">Hint</p>
  `,
})
class Host {
  readonly select = viewChild.required(MultiSelect);
  readonly options = signal<readonly MultiSelectOption[]>(OPTIONS);
  readonly value = signal<readonly string[]>([]);
  readonly allowCustom = signal(true);
  readonly disabled = signal(false);
  readonly invalid = signal(false);
  readonly isExcluded = signal<(value: string) => boolean>(() => false);
  readonly valueKey = signal<(value: string) => string>((value) => value);
  readonly loading = signal(false);
  readonly error = signal<string | undefined>(undefined);
  readonly changed = vi.fn<(value: string[]) => void>((value) => this.value.set(value));
  readonly opened = vi.fn();
  readonly retry = vi.fn();
}

let page: Page<Host>;
const field = () => page.get("#fallbacks") as HTMLInputElement;
const isOpen = () => page.host.select().isOpen();
const rows = () => [...page.root.querySelectorAll<HTMLElement>('[role="option"]')];
const values = () => rows().map((row) => row.dataset["value"]);
const row = (value: string) => page.get(`[role="option"][data-value="${value}"]`);
const active = () => page.root.querySelector<HTMLElement>("[data-active]")?.dataset["value"];
const chips = () =>
  [...page.root.querySelectorAll<HTMLElement>(".multi-select__chip")].map(
    (chip) => chip.dataset["value"],
  );
const remove = (label: string) =>
  page.get(`button[aria-label="Remove ${label}"]`) as HTMLButtonElement;
const text = (element: Element) => element.textContent.replaceAll(/\s+/gu, " ").trim();
async function type(value: string) {
  field().focus();
  field().value = value;
  field().dispatchEvent(new InputEvent("input", { bubbles: true }));
  await page.settle();
}
async function set(change: (host: Host) => void) {
  change(page.host);
  await page.settle();
}
async function keys(...pressed: string[]) {
  for (const key of pressed) {
    press(key);
    await page.settle();
  }
}
async function openByKey() {
  field().focus();
  await keys("ArrowDown");
}

describe("MultiSelect", () => {
  beforeEach(async () => {
    TestBed.configureTestingModule({ deferBlockBehavior: DeferBlockBehavior.Playthrough });
    page = await renderPage(Host);
  });
  afterEach(() => page.fixture.destroy());

  it("is a combobox with a list below", async () => {
    expect(field().getAttribute("role")).toBe("combobox");
    expect(field().getAttribute("aria-label")).toBe("Fallbacks");
    expect(field().getAttribute("aria-describedby")).toBe("hint");
    expect(field().getAttribute("aria-expanded")).toBe("false");
    expect(field().placeholder).toBe("Add a fallback");
    expect(rows()).toHaveLength(0);
    await openByKey();
    expect(page.host.opened).toHaveBeenCalledOnce();
    expect(field().getAttribute("aria-expanded")).toBe("true");
    expect(field().getAttribute("aria-controls")).toBe(page.get('[role="listbox"]').id);
    expect(field().getAttribute("aria-activedescendant")).toBe(row("anthropic/opus").id);
    expect(focused()).toBe(field());
    await set((host) => host.invalid.set(true));
    expect(field().getAttribute("aria-invalid")).toBe("true");
  });

  it("opens with a click on the field and stays open while choices are made", async () => {
    clickOn(page.get(".multi-select"));
    await page.settle();
    expect(isOpen()).toBe(true);
    expect(focused()).toBe(field());
    clickOn(row("openai/gpt"));
    await page.settle();
    clickOn(row("anthropic/haiku"));
    await page.settle();
    expect(page.host.changed.mock.calls).toEqual([
      [["openai/gpt"]],
      [["openai/gpt", "anthropic/haiku"]],
    ]);
    expect(isOpen()).toBe(true);
    expect(chips()).toEqual(["openai/gpt", "anthropic/haiku"]);
    expect(values()).toEqual(["anthropic/opus", "openai/pro", "google/gemini"]);
    expect(field().placeholder).toBe("");
  });

  it("chooses with the keyboard, past nothing that says why it is disabled", async () => {
    await openByKey();
    await keys("ArrowDown", "ArrowDown", "ArrowDown", "Enter");
    expect(active()).toBe("openai/pro");
    expect(page.host.changed).not.toHaveBeenCalled();
    row("openai/pro").click();
    expect(page.host.changed).not.toHaveBeenCalled();
    await keys("ArrowDown", "Enter");
    expect(page.host.changed.mock.calls).toEqual([[["google/gemini"]]]);
  });

  it("searches labels, values, providers and descriptions", async () => {
    await type("anthropic");
    expect(isOpen()).toBe(true);
    expect(values()).toEqual(["anthropic/opus", "anthropic/haiku", "anthropic"]);
    await type("SMALL");
    expect(values()).toEqual(["anthropic/haiku", "SMALL"]);
    await set((host) => host.allowCustom.set(false));
    await type("nothing");
    expect(values()).toEqual([]);
    expect(text(page.get('[role="status"]'))).toBe("No matches");
    await keys("Enter");
    expect(page.host.changed).not.toHaveBeenCalled();
  });

  it("puts an option with exactly this value first", async () => {
    await set((host) =>
      host.options.set([
        { value: "gpt-pro", label: "gpt pro" },
        { value: "gpt", label: "Plain" },
      ]),
    );
    await type("gpt");
    expect(values()).toEqual(["gpt", "gpt-pro"]);
    await keys("Enter");
    expect(chips()).toEqual(["gpt"]);
  });

  describe("own values", () => {
    it("are offered as the last row", async () => {
      await type(" local/llama ");
      expect(text(row("local/llama"))).toContain("local/llama");
      expect(row("local/llama").querySelector(".art")?.textContent).toBe("local");
      await keys("Enter");
      expect(page.host.changed.mock.calls).toEqual([[["local/llama"]]]);
      expect(field().value).toBe("");
      expect(page.get(".multi-select__chip .art").textContent).toBe("local");
    });

    it("can come as a list, without what is taken, excluded or disabled", async () => {
      await set((host) => {
        host.value.set(["openai/gpt"]);
        host.isExcluded.set((value) => value === "google/gemini");
      });
      await type("a/b, openai/gpt, google/gemini, openai/pro, c/d, a/b");
      await keys("Enter");
      expect(page.host.changed.mock.calls).toEqual([[["openai/gpt", "a/b", "c/d"]]]);
    });

    it("are taken by a comma, which is text where they are not allowed", async () => {
      await type("a/b");
      expect(press(",")).toBe(true);
      expect(page.host.changed.mock.calls).toEqual([[["a/b"]]]);
      await set((host) => host.allowCustom.set(false));
      expect(press(",")).toBe(false);
    });

    it("are dropped when nobody confirmed them", async () => {
      await type("half a na");
      page.get("#before").focus();
      await page.settle();
      expect(isOpen()).toBe(false);
      expect(field().value).toBe("");
      await type("half a na");
      await keys("Escape");
      expect(isOpen()).toBe(false);
      expect(field().value).toBe("");
      expect(focused()).toBe(field());
      expect(page.host.changed).not.toHaveBeenCalled();
    });
  });

  it("treats values with the same key as one choice", async () => {
    await set((host) => {
      host.valueKey.set((value) => value.toLowerCase());
      host.value.set(["OpenAI/GPT"]);
    });
    expect(text(page.get(".multi-select__chip"))).toContain("GPT");
    await openByKey();
    expect(values()).not.toContain("openai/gpt");
    await type("Google/Gemini");
    expect(values()).toEqual(["google/gemini"]);
  });

  describe("chips", () => {
    beforeEach(() => set((host) => host.value.set(["openai/gpt", "x/y", "openai/pro"])));

    it("have a button that removes them and gives the focus to the field", async () => {
      const button = remove("x/y");
      expect(point(button, "mousedown").defaultPrevented).toBe(true);
      button.click();
      await page.settle();
      expect(chips()).toEqual(["openai/gpt", "openai/pro"]);
      expect(focused()).toBe(field());
      expect(isOpen()).toBe(false);
    });

    it("go one by one with Backspace in the empty field", async () => {
      await type("a");
      expect(press("Backspace")).toBe(false);
      await type("");
      await keys("Backspace", "Backspace");
      expect(chips()).toEqual(["openai/gpt"]);
    });
  });

  it("leaves keys to an input method and to the form", async () => {
    field().focus();
    expect(press("Enter")).toBe(false);
    expect(press("Tab")).toBe(false);
    expect(press("ArrowDown", { isComposing: true })).toBe(false);
    expect(isOpen()).toBe(false);
    await openByKey();
    expect(press("Enter", { isComposing: true })).toBe(false);
    expect(press("Tab")).toBe(false);
    await page.settle();
    expect(isOpen()).toBe(false);
    expect(page.host.changed).not.toHaveBeenCalled();
  });

  it("highlights below the mouse", async () => {
    await openByKey();
    row("openai/gpt").dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
    await page.settle();
    expect(active()).toBe("openai/gpt");
  });

  it("does nothing while it is disabled", async () => {
    await openByKey();
    await set((host) => {
      host.value.set(["openai/gpt"]);
      host.disabled.set(true);
    });
    expect(isOpen()).toBe(false);
    expect(field().disabled).toBe(true);
    expect(remove("GPT").disabled).toBe(true);
    clickOn(page.get(".multi-select"));
    await page.settle();
    expect(isOpen()).toBe(false);
  });

  it("tells that options are on their way or did not come", async () => {
    await set((host) => {
      host.options.set([]);
      host.loading.set(true);
    });
    await openByKey();
    expect(text(page.get('[role="status"]'))).toBe("Loading…");
    await set((host) => {
      host.loading.set(false);
      host.error.set("Offline");
    });
    expect(text(page.get('[role="status"]'))).toBe("Offline");
    page.get("app-picker-state button").click();
    await page.settle();
    expect(page.host.retry).toHaveBeenCalledOnce();
    expect(focused()).toBe(field());
    expect(isOpen()).toBe(true);
  });

  it("has only the rows in view of a long list in the document", async () => {
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(320);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(200);
    await set((host) =>
      host.options.set(
        Array.from({ length: 600 }, (_, index) => ({ value: `v${index}`, label: `V ${index}` })),
      ),
    );
    await openByKey();
    await vi.waitFor(() => expect(rows().length).toBeGreaterThan(0));
    expect(rows().length).toBeLessThan(60);
    await keys("ArrowUp", "Enter");
    expect(page.host.changed.mock.calls).toEqual([[["v599"]]]);
    vi.restoreAllMocks();
  });
});
