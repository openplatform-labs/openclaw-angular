import { Component, signal, viewChild } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { AppearanceGlyph, appearanceColor } from "./appearance-glyph";
import { AppearancePicker, type AppearanceChange } from "./appearance-picker";

prepareJsdomForCarbon();
Element.prototype.checkVisibility ??= () => true;

const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M0 0h9v9"/></svg>';

@Component({
  imports: [AppearancePicker],
  template: `
    <form (submit)="submitted($event)">
      <openclaw-appearance-picker
        [icon]="icon()"
        [color]="color()"
        [disabled]="disabled()"
        [iconDisabled]="iconDisabled()"
        [colorDisabled]="colorDisabled()"
        [clearable]="clearable()"
        [allowSvg]="allowSvg()"
        [layout]="layout()"
        (appearanceChange)="changed($event)"
      />
    </form>
  `,
})
class Host {
  readonly picker = viewChild.required(AppearancePicker);
  readonly icon = signal<string | null>("bot");
  readonly color = signal<string | null>("blue");
  readonly disabled = signal(false);
  readonly iconDisabled = signal<boolean | string>(false);
  readonly colorDisabled = signal<boolean | string>(false);
  readonly clearable = signal(true);
  readonly allowSvg = signal(false);
  readonly layout = signal<"menu" | "page">("menu");
  readonly changed = vi.fn<(change: AppearanceChange) => void>();
  readonly submitted = vi.fn((event: Event) => event.preventDefault());
}

function mount(set: (state: Host) => void = () => undefined) {
  const fixture = TestBed.createComponent(Host);
  const state = fixture.componentInstance;
  set(state);
  const host = fixture.nativeElement as HTMLElement;
  document.body.append(host);
  TestBed.tick();
  const named = (name: string) =>
    [...host.querySelectorAll<HTMLButtonElement>("button")].filter(
      (button) => (button.getAttribute("aria-label") ?? button.textContent.trim()) === name,
    );
  const input = () => host.querySelector("cds-textarea")!;
  return {
    state,
    host,
    named,
    input,
    click(name: string, index = 0) {
      named(name)[index]!.click();
      TestBed.tick();
    },
    type(value: string) {
      input().value = value;
      input().dispatchEvent(new Event("input", { bubbles: true }));
      TestBed.tick();
    },
    press(target: Element, key: string, init: KeyboardEventInit = {}) {
      const event = new KeyboardEvent("keydown", {
        key,
        bubbles: true,
        cancelable: true,
        ...init,
      });
      target.dispatchEvent(event);
      TestBed.tick();
      return event;
    },
    /** Which page takes no focus and no clicks. */
    away: () => ({
      grids: host.querySelector<HTMLElement>(".grids")!.inert,
      entry: host.querySelector<HTMLElement>(".entry")!.inert,
    }),
    tabStops: () =>
      [...host.querySelectorAll<HTMLElement>("[data-slot]")]
        .filter((button) => button.tabIndex === 0)
        .map((button) => button.dataset["slot"]),
  };
}

afterEach(() => {
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
});

describe("openclaw-appearance-picker", () => {
  it("has the class names that plugins lay out", () => {
    const { host } = mount();
    const picker = host.querySelector(".session-menu__appearance .session-menu__icon-picker")!;
    expect(
      host.querySelectorAll(".session-menu__colors > .session-menu__color-choice"),
    ).toHaveLength(9);
    const [emoji, glyphs] = picker.querySelectorAll(".session-menu__icon-grid");
    expect(emoji!.querySelector(".session-menu__icon-choice--glyph")).toBeNull();
    expect(glyphs!.querySelector(".session-menu__icon-choice--glyph")).not.toBeNull();
    expect(host.querySelectorAll(".session-menu__icon-section-label")).toHaveLength(3);
    expect(host.querySelector(".session-menu__icon-remove")).not.toBeNull();
  });

  it("marks what is chosen and reports a choice together with what stays", () => {
    const view = mount();
    const pressed = () =>
      [...view.host.querySelectorAll('[aria-pressed="true"]')].map((button) =>
        button.getAttribute("aria-label"),
      );
    expect(pressed()).toEqual(["Blue", "bot"]);
    view.click("Green");
    view.click("🚀");
    view.click("No color");
    view.click("No icon", 1);
    view.click("Reset to default");
    expect(view.state.changed.mock.calls.map(([change]) => change)).toEqual([
      { icon: "bot", color: "green", changed: "color" },
      { icon: "🚀", color: "blue", changed: "icon" },
      { icon: "bot", color: null, changed: "color" },
      { icon: null, color: "blue", changed: "icon" },
      { icon: null, color: null, changed: "reset" },
    ]);
    // The parent did not store anything.
    expect(pressed()).toEqual(["Blue", "bot"]);
    view.state.icon.set(null);
    view.state.color.set("#123456");
    TestBed.tick();
    expect(pressed()).toEqual(["No icon", "No icon"]);
    expect(view.state.submitted).not.toHaveBeenCalled();
  });

  it("takes a custom emoji with Enter, submits no form and goes back to the grid", () => {
    const view = mount();
    const focus = vi.spyOn(view.input(), "focus");
    view.click("Custom emoji…");
    expect(focus).toHaveBeenCalledOnce();
    expect(view.away()).toEqual({ grids: true, entry: false });
    view.type("🦉");
    for (const composing of [{ isComposing: true }, { keyCode: 229 }]) {
      expect(view.press(view.input(), "Enter", composing).defaultPrevented).toBe(false);
    }
    expect(view.state.changed).not.toHaveBeenCalled();
    expect(view.press(view.input(), "Enter").defaultPrevented).toBe(true);
    expect(view.state.changed).toHaveBeenCalledExactlyOnceWith({
      icon: "🦉",
      color: "blue",
      changed: "icon",
    });
    expect(view.state.submitted).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(view.named("Custom emoji…")[0]);
    expect(view.input().value).toBe("");
    expect(view.away()).toEqual({ grids: false, entry: true });
  });

  it.each([
    ["nothing", "", {}],
    ["a word", "owl", {}],
    ["an SVG", SVG, {}],
    ["an emoji while disabled", "🦉", { disabled: true }],
  ])("refuses %s", (_name, value, { disabled = false }: { disabled?: boolean }) => {
    const view = mount();
    view.click("Custom emoji…");
    view.type(value);
    view.state.disabled.set(disabled);
    TestBed.tick();
    expect(view.host.querySelector("cds-button")!.disabled).toBe(true);
    expect(view.press(view.input(), "Enter").defaultPrevented).toBe(true);
    expect(view.state.changed).not.toHaveBeenCalled();
  });

  it("takes the source of an SVG where the parent allows it", () => {
    const view = mount((state) => state.allowSvg.set(true));
    view.click("Custom icon…");
    view.type(SVG);
    view.host.querySelector("cds-button")!.click();
    expect(view.state.changed.mock.lastCall?.[0].icon).toMatch(/^data:image\/svg\+xml,/u);
  });

  it("is one stop for Tab and moves on with the arrow keys, also between the grids", () => {
    const view = mount();
    expect(view.tabStops()).toEqual(["bot"]);
    const slots = [...view.host.querySelectorAll<HTMLElement>("[data-slot]")];
    // Rows of six, as in the menu.
    slots.forEach((button, index) => {
      const column = index < 13 ? index % 6 : (index - 13) % 6;
      const row = index < 13 ? Math.floor(index / 6) : 3 + Math.floor((index - 13) / 6);
      vi.spyOn(button, "getBoundingClientRect").mockReturnValue(
        new DOMRect(column * 31, row * 31, 28, 28),
      );
    });
    const move = (key: string) => {
      expect(view.press(document.activeElement!, key).defaultPrevented).toBe(true);
      return (document.activeElement as HTMLElement).dataset["slot"];
    };
    slots[0]!.focus();
    expect(move("ArrowLeft")).toBe("coins");
    expect(move("ArrowRight")).toBe("none");
    expect(move("ArrowUp")).toBe("coins");
    expect(move("ArrowDown")).toBe("none");
    expect(move("ArrowRight")).toBe("🦞");
    expect(move("ArrowDown")).toBe("🧪");
    expect(move("ArrowDown")).toBe("custom");
    expect(move("ArrowDown")).toBe("glyph:none");
    expect(view.tabStops()).toEqual(["glyph:none"]);
    view.state.icon.set("🦉");
    TestBed.tick();
    expect(view.tabStops()).toEqual(["custom"]);
    expect(view.press(slots[0]!, "a").defaultPrevented).toBe(false);
  });

  it("names the reason of a disabled part and leaves out what cannot be cleared", () => {
    const view = mount((state) => {
      state.colorDisabled.set("Only the owner can do this");
      state.clearable.set(false);
      state.icon.set(null);
    });
    const blue = view.named("Blue")[0]!;
    expect(blue.disabled).toBe(true);
    expect(blue.title).toBe("Only the owner can do this");
    expect(view.named("🚀")[0]!.disabled).toBe(false);
    expect(view.named("No icon")).toHaveLength(0);
    expect(view.named("No color")).toHaveLength(0);
    expect(view.named("Reset to default")).toHaveLength(0);
    expect(view.tabStops()).toEqual(["🦞"]);
  });

  it("shows everything at once on a page and gives the focus to the first choice", () => {
    const view = mount((state) => {
      state.layout.set("page");
      state.colorDisabled.set(true);
    });
    expect(view.away()).toEqual({ grids: false, entry: false });
    view.state.picker().focusFirst();
    TestBed.tick();
    expect(document.activeElement).toBe(view.named("No icon")[0]);
  });
});

describe("openclaw-appearance-glyph", () => {
  function glyph(inputs: Record<string, unknown>) {
    const fixture = TestBed.createComponent(AppearanceGlyph);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    TestBed.tick();
    const host = fixture.nativeElement as HTMLElement;
    return { host, color: () => host.style.getPropertyValue("--appearance-color") };
  }

  it("draws an icon, a picture, an emoji or the fallback", () => {
    expect(glyph({ icon: " bot " }).host.querySelector("svg")).not.toBeNull();
    const source = `data:image/svg+xml,${encodeURIComponent(SVG)}`;
    const picture = glyph({ icon: source }).host.querySelector("img")!;
    expect(picture.getAttribute("src")).toBe(source);
    expect(picture.alt).toBe("");
    expect(glyph({ icon: "🦉", fallback: "B" }).host.textContent.trim()).toBe("🦉");
    expect(glyph({ icon: " ", fallback: "B" }).host.textContent.trim()).toBe("B");
  });

  it("uses the chosen color, the muted one or that of the text around it", () => {
    expect(glyph({ color: "blue" }).color()).toBe("var(--session-color-blue)");
    expect(glyph({ color: null }).color()).toBe("var(--muted)");
    expect(glyph({}).color()).toBe("");
    expect(appearanceColor(" #C04080 ")).toBe("#C04080");
    expect(appearanceColor("red;background:url(//x)")).toBe("");
  });
});
