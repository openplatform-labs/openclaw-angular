import { Component, signal, viewChild } from "@angular/core";
import { DeferBlockBehavior, TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PhoneSheetLayout } from "../floating/menu-sheet";
import {
  clickOn,
  focused,
  type Page,
  point,
  press,
  renderPage,
  wait,
} from "../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../floating/testing/popover-dom";
import {
  PickerGroupLeading,
  PickerHeader,
  PickerLeading,
  type PickerOption,
  PickerRow,
  PickerTrigger,
  SelectPicker,
} from "./select-picker";

prepareJsdomForPopovers();

type TestOption = PickerOption & { readonly maker?: string };

const OPTIONS: TestOption[] = [
  { value: "opus", label: "Claude Opus", maker: "Anthropic" },
  { value: "sonnet", label: "Claude Sonnet", maker: "Anthropic", description: "Fast" },
  { value: "gpt", label: "GPT", maker: "OpenAI", badgeText: "New" },
  { value: "pro", label: "GPT Pro", maker: "OpenAI", disabled: true, disabledReason: "No key" },
  { value: "gone", label: "Gone", disabled: true },
  { value: "zeta", label: "Zeta" },
];
const many = (count: number): TestOption[] =>
  Array.from({ length: count }, (_, index) => ({ value: `v${index}`, label: `Option ${index}` }));

@Component({
  imports: [
    PickerGroupLeading,
    PickerHeader,
    PickerLeading,
    PickerRow,
    PickerTrigger,
    SelectPicker,
  ],
  template: `
    <button id="before">Before</button>
    <openclaw-select-picker
      label="Model"
      triggerId="model"
      describedBy="hint"
      searchPlaceholder="Search models"
      [options]="options()"
      [value]="value()"
      [placeholder]="placeholder()"
      [disabled]="disabled()"
      [readOnly]="readOnly()"
      [invalid]="invalid()"
      [variant]="variant()"
      [sheet]="sheet"
      [phoneSheet]="phoneSheet()"
      [searchable]="searchable()"
      [groupBy]="groupBy()"
      [showSelectedDescription]="showDescription()"
      [loading]="loading()"
      [error]="error()"
      [emptyText]="emptyText()"
      [clearable]="clearable()"
      (valueChange)="changed($event)"
      (cleared)="cleared()"
      (opened)="opened()"
      (closed)="closed()"
      (retry)="retry()"
    >
      @if (templates()) {
        <ng-template appPickerHeader><i id="header"></i></ng-template>
        <ng-template [appPickerTrigger]="options()" let-option let-open="open">
          <b id="own">{{ option?.maker }} {{ open }}</b>
        </ng-template>
        <ng-template [appPickerRow]="options()" let-option let-selected="selected">
          <b class="own">{{ option.maker }} {{ selected }}</b>
        </ng-template>
      }
      @if (artwork()) {
        <ng-template [appPickerLeading]="options()" let-option>
          @if (option.maker) {
            <i class="art">{{ option.maker }}</i>
          }
        </ng-template>
        <ng-template appPickerGroupLeading let-group
          ><i class="mark"></i>{{ group.id }}</ng-template
        >
      }
    </openclaw-select-picker>
    <p id="hint">Hint</p>
  `,
})
class Host {
  static sheet = false;
  readonly picker = viewChild.required(SelectPicker);
  readonly options = signal<readonly TestOption[]>(OPTIONS);
  readonly value = signal<string | null>("sonnet");
  readonly placeholder = signal<string | undefined>(undefined);
  readonly disabled = signal(false);
  readonly readOnly = signal(false);
  readonly invalid = signal(false);
  readonly variant = signal<"field" | "submenu" | "plain">("field");
  readonly sheet = Host.sheet;
  readonly phoneSheet = signal<boolean | undefined>(undefined);
  readonly searchable = signal<boolean | "always">(false);
  readonly groupBy = signal<
    ((option: TestOption) => { id: string; label: string } | undefined) | undefined
  >(undefined);
  readonly showDescription = signal(false);
  readonly loading = signal(false);
  readonly error = signal<string | undefined>(undefined);
  readonly emptyText = signal<string | undefined>(undefined);
  readonly clearable = signal(false);
  readonly templates = signal(false);
  readonly artwork = signal(false);
  readonly changed = vi.fn<(value: string) => void>((value) => this.value.set(value));
  readonly cleared = vi.fn(() => this.value.set(null));
  readonly opened = vi.fn();
  readonly closed = vi.fn();
  readonly retry = vi.fn();
}

const byMaker = ({ maker }: TestOption) => (maker ? { id: maker, label: maker } : undefined);
const phone = signal(false);

let page: Page<Host>;
const trigger = () => page.get("#model") as HTMLButtonElement;
const isOpen = () => page.host.picker().isOpen();
const rows = () => [...page.root.querySelectorAll<HTMLElement>('[role="option"]')];
const values = () => rows().map((row) => row.dataset["value"]);
const row = (value: string) => page.get(`[role="option"][data-value="${value}"]`);
const active = () => page.root.querySelector<HTMLElement>("[data-active]")?.dataset["value"];
const text = (element: Element) => element.textContent.replaceAll(/\s+/gu, " ").trim();
const field = () => page.get(".picker-select__search") as HTMLInputElement;
async function type(value: string) {
  field().value = value;
  field().dispatchEvent(new InputEvent("input", { bubbles: true }));
  await page.settle();
}
async function set(change: (host: Host) => void) {
  change(page.host);
  await page.settle();
}
async function openByKey(key = "Enter") {
  trigger().focus();
  press(key);
  await page.settle();
}
async function keys(...pressed: string[]) {
  for (const key of pressed) {
    press(key);
  }
  await page.settle();
}

describe("SelectPicker", () => {
  beforeEach(async () => {
    phone.set(false);
    Host.sheet = false;
    TestBed.configureTestingModule({
      providers: [{ provide: PhoneSheetLayout, useValue: { active: phone } }],
      deferBlockBehavior: DeferBlockBehavior.Playthrough,
    });
    page = await renderPage(Host);
  });
  afterEach(() => page.fixture.destroy());

  describe("trigger", () => {
    it("names the field and what is selected", async () => {
      expect(trigger().getAttribute("aria-label")).toBe("Model: Claude Sonnet");
      expect(trigger().getAttribute("aria-haspopup")).toBe("listbox");
      expect(trigger().getAttribute("aria-describedby")).toBe("hint");
      await set((host) => host.showDescription.set(true));
      expect(trigger().getAttribute("aria-label")).toBe("Model: Claude Sonnet · Fast");
      await set((host) => host.value.set("gpt"));
      expect(trigger().getAttribute("aria-label")).toBe("Model: GPT · New");
      await set((host) => host.value.set(null));
      expect(trigger().getAttribute("aria-label")).toBe("Model");
      expect(text(trigger())).toBe("Model");
      await set((host) => host.placeholder.set("Choose"));
      expect(trigger().getAttribute("aria-label")).toBe("Model: Choose");
      expect(text(trigger())).toBe("Choose");
    });

    it("keeps a value that is not among the options", async () => {
      await set((host) => host.value.set("retired"));
      expect(text(trigger())).toBe("retired");
      await openByKey();
      expect(values()).toContain("retired");
      expect(row("retired").getAttribute("aria-selected")).toBe("true");
    });

    it("tells that it is invalid, busy or disabled", async () => {
      await set((host) => {
        host.invalid.set(true);
        host.loading.set(true);
      });
      expect(trigger().getAttribute("aria-invalid")).toBe("true");
      expect(trigger().getAttribute("aria-busy")).toBe("true");
      await openByKey();
      expect(isOpen()).toBe(true);
      await set((host) => host.disabled.set(true));
      expect(isOpen()).toBe(false);
      page.host.picker().open();
      expect(isOpen()).toBe(false);
    });

    it("shows a read-only value that can be reached, but not changed", async () => {
      await set((host) => {
        host.clearable.set(true);
        host.readOnly.set(true);
      });
      expect(trigger().disabled).toBe(false);
      expect(trigger().getAttribute("aria-disabled")).toBe("true");
      expect(page.root.querySelector(".picker-select__clear")).toBeNull();
      await openByKey();
      await keys("ArrowDown", "Delete", "z");
      trigger().click();
      page.host.picker().open();
      await page.settle();
      expect(isOpen()).toBe(false);
      expect(page.host.changed).not.toHaveBeenCalled();
      expect(page.host.cleared).not.toHaveBeenCalled();
      expect(focused()).toBe(trigger());
      await set((host) => host.readOnly.set(false));
      expect(trigger().hasAttribute("aria-disabled")).toBe(false);
      await openByKey();
      expect(isOpen()).toBe(true);
      await set((host) => host.readOnly.set(true));
      expect(isOpen()).toBe(false);
    });

    it("draws what its owner wants inside", async () => {
      await set((host) => {
        host.templates.set(true);
        host.variant.set("plain");
      });
      expect(text(page.get("#own"))).toBe("Anthropic false");
      await openByKey();
      expect(text(page.get("#own"))).toBe("Anthropic true");
      expect(page.get("#header").isConnected).toBe(true);
      expect(rows().map(text).slice(0, 2)).toEqual(["Anthropic false", "Anthropic true"]);
      expect(trigger().getAttribute("aria-label")).toBe("Model: Claude Sonnet");
    });
  });

  describe("list", () => {
    it("does nothing for its options before it opens", async () => {
      const groupBy = vi.fn(byMaker);
      await set((host) => host.groupBy.set(groupBy));
      expect(rows()).toHaveLength(0);
      expect(groupBy).not.toHaveBeenCalled();
    });

    it("opens with a click, takes the focus and returns it", async () => {
      clickOn(trigger());
      await page.settle();
      const list = page.get('[role="listbox"]');
      expect(isOpen()).toBe(true);
      expect(page.host.opened).toHaveBeenCalledOnce();
      expect(focused()).toBe(list);
      expect(list.getAttribute("aria-label")).toBe("Model");
      expect(trigger().getAttribute("aria-expanded")).toBe("true");
      expect(trigger().getAttribute("aria-controls")).toBe(list.id);
      expect(list.getAttribute("aria-activedescendant")).toBe(row("sonnet").id);
      row("gpt").click();
      await page.settle();
      expect(page.host.changed.mock.calls).toEqual([["gpt"]]);
      expect(page.host.closed).toHaveBeenCalledOnce();
      expect(isOpen()).toBe(false);
      expect(focused()).toBe(trigger());
      expect(text(trigger())).toBe("GPT New");
    });

    it("shows what the owner stores, not what was chosen", async () => {
      page.host.changed.mockImplementation(() => undefined);
      await openByKey();
      row("gpt").click();
      await page.settle();
      expect(text(trigger())).toBe("Claude Sonnet");
    });

    it("chooses nothing that is disabled, and says why", async () => {
      await openByKey();
      expect(row("pro").getAttribute("aria-disabled")).toBe("true");
      expect(text(row("pro"))).toBe("GPT Pro No key");
      row("pro").click();
      row("gone").click();
      await keys("ArrowDown", "ArrowDown");
      expect(active()).toBe("pro");
      await keys("Enter");
      expect(page.host.changed).not.toHaveBeenCalled();
      expect(isOpen()).toBe(true);
      await keys("ArrowDown");
      expect(active()).toBe("zeta");
    });

    it("chooses with the keyboard", async () => {
      await openByKey("ArrowDown");
      expect(active()).toBe("sonnet");
      await keys("Home");
      expect(active()).toBe("opus");
      await keys("End");
      expect(active()).toBe("zeta");
      await keys("ArrowUp", "ArrowUp", " ");
      expect(page.host.changed.mock.calls).toEqual([["gpt"]]);
      expect(focused()).toBe(trigger());
    });

    it("starts at the end when ArrowUp opens it without a value", async () => {
      await set((host) => host.value.set(null));
      await openByKey("ArrowUp");
      expect(active()).toBe("zeta");
    });

    it("finds an option by its first letters, also while closed", async () => {
      await openByKey("z");
      expect(isOpen()).toBe(true);
      expect(active()).toBe("zeta");
      await wait(400);
      await keys(..."gpt p");
      expect(isOpen()).toBe(true);
      expect(active()).toBe("pro");
    });

    it("leaves keys alone that belong to somebody else", async () => {
      trigger().focus();
      expect(press("a", { ctrlKey: true })).toBe(false);
      expect(press("Escape")).toBe(false);
      expect(press("x", { isComposing: true })).toBe(false);
      expect(isOpen()).toBe(false);
      const outside = vi.fn();
      document.addEventListener("keydown", outside);
      await openByKey();
      outside.mockClear();
      await keys("ArrowDown", "q");
      expect(outside).not.toHaveBeenCalled();
      document.removeEventListener("keydown", outside);
    });

    it("closes with Escape and with Tab", async () => {
      await openByKey();
      expect(press("Escape")).toBe(true);
      await page.settle();
      expect(isOpen()).toBe(false);
      expect(focused()).toBe(trigger());
      await openByKey();
      expect(press("Tab")).toBe(false);
      await page.settle();
      expect(isOpen()).toBe(false);
      expect(page.host.changed).not.toHaveBeenCalled();
    });

    it("closes when something else is pressed", async () => {
      await openByKey();
      clickOn(page.get("#before"));
      await page.settle();
      expect(isOpen()).toBe(false);
    });

    it("highlights what the mouse points at", async () => {
      await openByKey();
      row("gpt").dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
      await page.settle();
      expect(active()).toBe("gpt");
      row("gone").dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
      await page.settle();
      expect(active()).toBe("gpt");
    });

    it("takes no click twice inside a label", async () => {
      const label = document.createElement("label");
      page.root.before(label);
      label.append(page.root);
      trigger().click();
      await page.settle();
      row("gpt").click();
      await page.settle();
      expect(isOpen()).toBe(false);
      expect(page.host.changed).toHaveBeenCalledOnce();
      document.body.append(page.root);
      label.remove();
    });

    it("has distinct ids for values that look like its own parts", async () => {
      await set((host) =>
        host.options.set(
          ["content", "trigger", "groups", "group-0"].map((value) => ({ value, label: value })),
        ),
      );
      await openByKey();
      const ids = [...page.root.querySelectorAll("[id]")].map(({ id }) => id);
      expect(new Set(ids).size).toBe(ids.length);
    });

    it("does not choose an option that is gone", async () => {
      await openByKey();
      const gpt = row("gpt");
      await set((host) => host.options.set(OPTIONS.filter(({ value }) => value !== "gpt")));
      gpt.click();
      await page.settle();
      expect(isOpen()).toBe(true);
      expect(page.host.changed).not.toHaveBeenCalled();
      expect(active()).toBe("sonnet");
    });
  });

  describe("search", () => {
    beforeEach(() => set((host) => host.searchable.set("always")));

    it("is a combobox over the list", async () => {
      await openByKey();
      expect(focused()).toBe(field());
      expect(field().placeholder).toBe("Search models");
      expect(field().getAttribute("role")).toBe("combobox");
      expect(field().getAttribute("aria-controls")).toBe(page.get('[role="listbox"]').id);
      expect(field().getAttribute("aria-activedescendant")).toBe(row("sonnet").id);
      expect(page.get('[role="listbox"]').tabIndex).toBe(-1);
    });

    it("finds every word in labels, values and descriptions", async () => {
      await openByKey();
      await type("claude fas");
      expect(values()).toEqual(["sonnet"]);
      expect(active()).toBe("sonnet");
      await type("pro gpt");
      expect(values()).toEqual(["pro"]);
      expect(active()).toBeUndefined();
      await type("nothing like it");
      expect(values()).toEqual([]);
      expect(text(page.get('[role="status"]'))).toBe("No matches");
      await keys("Enter");
      expect(page.host.changed).not.toHaveBeenCalled();
      await type("zet");
      await keys("Enter");
      expect(page.host.changed.mock.calls).toEqual([["zeta"]]);
    });

    it("finds text in either form of Unicode", async () => {
      await set((host) =>
        host.options.set([
          { value: "a", label: "Café".normalize("NFD") },
          { value: "b", label: "Bar" },
        ]),
      );
      await openByKey();
      await type("café".normalize("NFC"));
      expect(values()).toEqual(["a"]);
    });

    it("keeps the rows that still match", async () => {
      await openByKey();
      const gpt = row("gpt");
      await type("gpt");
      expect(row("gpt")).toBe(gpt);
    });

    it("starts with the letter that opened it", async () => {
      await openByKey("g");
      expect(field().value).toBe("g");
      expect(values()).toEqual(["gpt", "pro", "gone"]);
      expect(active()).toBe("gpt");
    });

    it("empties with the first Escape, closes with the second, and forgets the text", async () => {
      await openByKey();
      await type("gpt");
      await keys("Escape");
      expect(isOpen()).toBe(true);
      expect(field().value).toBe("");
      await keys("Escape");
      expect(isOpen()).toBe(false);
      await openByKey();
      expect(field().value).toBe("");
      expect(rows()).toHaveLength(OPTIONS.length);
    });

    it("leaves the keys of a text field to it", async () => {
      await openByKey();
      expect(press("Home")).toBe(false);
      expect(press(" ")).toBe(false);
      expect(press("ArrowLeft")).toBe(false);
      expect(isOpen()).toBe(true);
    });

    it("is left out of a short list unless there are groups", async () => {
      await set((host) => host.searchable.set(true));
      await openByKey();
      expect(page.root.querySelector(".picker-select__search")).toBeNull();
      await keys("Escape");
      await set((host) => host.options.set(many(9)));
      await openByKey();
      expect(focused()).toBe(field());
      await keys("Escape");
      await set((host) => {
        host.options.set(OPTIONS);
        host.groupBy.set(byMaker);
      });
      await openByKey();
      expect(focused()).toBe(field());
    });
  });

  describe("groups", () => {
    beforeEach(async () => {
      await set((host) => {
        host.groupBy.set(byMaker);
        host.artwork.set(true);
      });
      await openByKey();
    });

    const toggle = (name: string) =>
      page.get(`[role="group"][aria-label="${name}"] button`) as HTMLButtonElement;

    it("come after the options without one", () => {
      expect(values()).toEqual(["gone", "zeta", "opus", "sonnet", "gpt", "pro"]);
      expect(
        [...page.root.querySelectorAll('[role="listbox"]')].map((list) =>
          list.getAttribute("aria-label"),
        ),
      ).toEqual(["Model", "Anthropic", "OpenAI"]);
      expect([...toggle("Anthropic").children].map(text)).toEqual(["", "Anthropic", "2", ""]);
      expect(page.root.querySelectorAll('[role="option"] .art')).toHaveLength(0);
      const controls = trigger().getAttribute("aria-controls")?.split(" ") ?? [];
      expect(controls).toHaveLength(3);
      expect(controls.every((id) => document.getElementById(id))).toBe(true);
    });

    it("fold away, and the arrow keys pass over them", async () => {
      toggle("Anthropic").click();
      await page.settle();
      expect(toggle("Anthropic").getAttribute("aria-expanded")).toBe("false");
      expect(values()).toEqual(["gone", "zeta", "gpt", "pro"]);
      page.get("[appPickerList], .picker-select__options").focus();
      await keys("Home", "ArrowDown");
      expect(active()).toBe("gpt");
    });

    it("unfold for a search, and are found by name", async () => {
      await set((host) => host.searchable.set("always"));
      await keys("Escape");
      await openByKey();
      toggle("OpenAI").click();
      await page.settle();
      await type("openai");
      expect(values()).toEqual(["gpt", "pro"]);
      expect(toggle("OpenAI").disabled).toBe(true);
    });

    it("let Tab go to their headings", async () => {
      expect(press("Tab")).toBe(false);
      await page.settle();
      expect(isOpen()).toBe(true);
    });
  });

  describe("artwork", () => {
    it("stands in the trigger and in the rows that have one", async () => {
      await set((host) => host.artwork.set(true));
      expect(trigger().querySelector(".art")?.textContent).toBe("Anthropic");
      await openByKey();
      expect(row("gpt").querySelector(".art")?.textContent).toBe("OpenAI");
      expect(row("zeta").querySelector(".art")).toBeNull();
    });
  });

  describe("states of the list", () => {
    it("tells that options are on their way below those that are there", async () => {
      await set((host) => host.loading.set(true));
      await openByKey();
      expect(rows()).toHaveLength(OPTIONS.length);
      expect(page.get('[role="listbox"]').getAttribute("aria-busy")).toBe("true");
      expect(text(page.get('[role="status"]'))).toBe("Loading…");
    });

    it("keeps the focus when the list is loaded again", async () => {
      await set((host) => {
        host.options.set([]);
        host.value.set(null);
        host.error.set("Offline");
      });
      await openByKey();
      expect(text(page.get('[role="status"]'))).toBe("Offline");
      const retry = page.get("app-picker-state button");
      expect(press("Tab")).toBe(false);
      await page.settle();
      expect(isOpen()).toBe(true);
      retry.focus();
      expect(press("Enter")).toBe(false);
      retry.click();
      page.host.error.set(undefined);
      page.host.loading.set(true);
      await page.settle();
      expect(page.host.retry).toHaveBeenCalledOnce();
      expect(isOpen()).toBe(true);
      expect(focused()).toBe(page.get('[role="listbox"]'));
      await set((host) => {
        host.loading.set(false);
        host.options.set(OPTIONS);
      });
      expect(active()).toBe("opus");
    });

    it("says that there are none, in the words of its owner", async () => {
      await set((host) => {
        host.options.set([]);
        host.value.set(null);
        host.emptyText.set("No models yet");
      });
      await openByKey();
      expect(text(page.get('[role="status"]'))).toBe("No models yet");
    });
  });

  describe("clearing", () => {
    const clear = () => page.root.querySelector<HTMLElement>(".picker-select__clear");
    beforeEach(() => set((host) => host.clearable.set(true)));

    it("has a named button while there is something to clear", async () => {
      expect(clear()?.getAttribute("aria-label")).toBe("Remove Claude Sonnet");
      clear()?.focus();
      clear()?.click();
      await page.settle();
      expect(page.host.cleared).toHaveBeenCalledOnce();
      expect(page.host.changed).not.toHaveBeenCalled();
      expect(clear()).toBeNull();
      expect(isOpen()).toBe(false);
      expect(focused()).toBe(trigger());
    });

    it("works with Delete, and not while disabled", async () => {
      await set((host) => host.disabled.set(true));
      expect(clear()).toBeNull();
      await set((host) => host.disabled.set(false));
      trigger().focus();
      expect(press("Delete")).toBe(true);
      await page.settle();
      expect(page.host.cleared).toHaveBeenCalledOnce();
      expect(press("Delete")).toBe(false);
    });
  });

  describe("submenu", () => {
    beforeEach(() => set((host) => host.variant.set("submenu")));

    it("opens and closes with the arrow keys towards and from its side", async () => {
      expect(text(trigger())).toBe("Model Claude Sonnet");
      await openByKey("ArrowRight");
      expect(isOpen()).toBe(true);
      await keys("ArrowLeft");
      expect(isOpen()).toBe(false);
      expect(focused()).toBe(trigger());
    });

    it("opens under the mouse without taking the focus", async () => {
      const host = page.get("openclaw-select-picker");
      page.get("#before").focus();
      point(host, "pointerenter");
      await wait(220);
      await page.settle();
      expect(isOpen()).toBe(true);
      expect(focused()).toBe(page.get("#before"));
      trigger().click();
      await page.settle();
      expect(isOpen()).toBe(true);
      point(host, "pointerleave");
      await wait(120);
      await page.settle();
      expect(isOpen()).toBe(false);
    });

    it("does not open for a finger or a mouse that passes by", async () => {
      const host = page.get("openclaw-select-picker");
      point(host, "pointerenter", { pointerType: "touch" });
      point(host, "pointerenter");
      point(host, "pointerleave");
      await wait(220);
      expect(isOpen()).toBe(false);
    });
  });

  describe("on a phone", () => {
    const sheet = () => page.root.querySelector("[data-picker-phone-sheet]");
    beforeEach(() => phone.set(true));

    it("a short list stays beside its trigger", async () => {
      await openByKey();
      expect(sheet()).toBeNull();
    });

    it("a long list is a sheet, and does not bring up the keyboard", async () => {
      await set((host) => {
        host.options.set(many(9));
        host.searchable.set(true);
      });
      clickOn(trigger());
      await page.settle();
      expect(sheet()).not.toBeNull();
      expect(focused()).toBe(page.get('[role="listbox"]'));
      expect(page.root.querySelector(".picker-select__search")).not.toBeNull();
    });

    it("does what its owner says", async () => {
      await set((host) => host.phoneSheet.set(true));
      await openByKey();
      expect(sheet()).not.toBeNull();
      await keys("Escape");
      await set((host) => {
        host.phoneSheet.set(false);
        host.options.set(many(20));
      });
      await openByKey();
      expect(sheet()).toBeNull();
    });
  });

  describe("long lists", () => {
    it("have only the rows in view in the document", async () => {
      vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(400);
      vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(200);
      const read = vi.fn(() => false);
      await set((host) => {
        host.options.set(
          many(2000).map((option, index) =>
            index === 1500
              ? Object.defineProperty({ ...option }, "disabledReason", { get: read })
              : option,
          ),
        );
        host.value.set("v3");
      });
      await openByKey();
      await vi.waitFor(() => expect(rows().length).toBeGreaterThan(0));
      expect(rows().length).toBeLessThan(80);
      expect(row("v3").getAttribute("aria-posinset")).toBe("4");
      expect(row("v3").getAttribute("aria-setsize")).toBe("2000");
      expect(active()).toBe("v3");
      expect(read).not.toHaveBeenCalled();
      await keys("End");
      await page.settle();
      expect(active()).toBe("v1999");
      expect(page.get('[role="listbox"]').getAttribute("aria-activedescendant")).toBe(
        row("v1999").id,
      );
      await keys("Enter");
      expect(page.host.changed.mock.calls).toEqual([["v1999"]]);
      vi.restoreAllMocks();
    });
  });
});

describe("SelectPicker as a page of a sheet", () => {
  beforeEach(async () => {
    phone.set(true);
    Host.sheet = true;
    TestBed.configureTestingModule({
      providers: [{ provide: PhoneSheetLayout, useValue: { active: phone } }],
    });
    page = await renderPage(Host);
  });
  afterEach(() => page.fixture.destroy());

  it("shows the list with a way back", async () => {
    const surface = page.get(".picker-select__menu");
    expect(surface.hidden).toBe(true);
    expect(surface.hasAttribute("popover")).toBe(false);
    clickOn(trigger());
    await page.settle();
    expect(surface.hidden).toBe(false);
    const back = page.get(".picker-select__back");
    expect(back.getAttribute("aria-label")).toBe("Back");
    expect(focused()).toBe(back);
    back.click();
    await page.settle();
    expect(surface.hidden).toBe(true);
    expect(focused()).toBe(trigger());
    await openByKey();
    expect(focused()).toBe(page.get('[role="listbox"]'));
  });
});
