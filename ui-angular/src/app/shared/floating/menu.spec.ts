import { Component, signal, viewChild } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Menu, MenuBody, type MenuEntry, type MenuSelectEvent } from "./menu";
import { MenuTrigger } from "./menu-trigger.directive";
import { focused, type Page, point, press, renderPage, wait } from "./testing/fixture";
import { prepareJsdomForPopovers } from "./testing/popover-dom";

prepareJsdomForPopovers();

@Component({
  imports: [Menu, MenuBody, MenuTrigger],
  template: `
    <button id="trigger" [appMenuTrigger]="menu">Open</button>
    <button id="after">After</button>
    <app-menu
      #menu
      label="Session"
      [items]="items"
      [(open)]="open"
      [disabled]="disabled()"
      [direction]="direction()"
      [transient]="transient()"
      [loadError]="loadError()"
      [navigate]="navigate()"
      [tabFocusTarget]="tabTarget()"
      (itemSelect)="selected($event)"
      (beforeShow)="beforeShow($event)"
      (beforeHide)="beforeHide($event)"
      (retry)="retry()"
    >
      @if (body()) {
        <ng-template appMenuBody>
          <input type="search" aria-label="Search" #field (input)="query.set(field.value)" />
          <button type="button" id="inside">Inside</button>
        </ng-template>
      }
    </app-menu>
  `,
})
class Host {
  readonly menu = viewChild.required(Menu);
  readonly entries = signal<readonly MenuEntry[]>([]);
  readonly items = () => this.entries();
  readonly open = signal(false);
  readonly disabled = signal(false);
  readonly direction = signal<"ltr" | "rtl" | undefined>(undefined);
  readonly transient = signal(false);
  readonly loadError = signal<unknown>(undefined);
  readonly navigate = signal<((link: { href: string; id: string }) => void) | undefined>(undefined);
  readonly tabTarget = signal<(() => HTMLElement | undefined) | undefined>(undefined);
  readonly body = signal(false);
  readonly query = signal("");
  readonly selected = vi.fn<(event: MenuSelectEvent) => void>();
  readonly beforeShow = vi.fn<(event: Event) => void>();
  readonly beforeHide = vi.fn<(event: Event) => void>();
  readonly retry = vi.fn();
}

const row = (id: string, more: object = {}): MenuEntry => ({ id, label: id, ...more });
const value = () => focused()?.dataset["value"] ?? focused()?.id;

let page: Page<Host>;
let host: Host;

const show = async (entries: readonly MenuEntry[]) => {
  host.entries.set(entries);
  page.get("#trigger").click();
  await page.settle();
};
const item = (id: string) => page.get(`[data-value="${id}"]`);

beforeEach(async () => {
  page = await renderPage(Host);
  ({ host } = page);
});
afterEach(() => TestBed.resetTestingModule());

describe("Menu", () => {
  it("creates its content at the first opening and keeps it afterwards", async () => {
    host.entries.set([row("one")]);
    await page.settle();
    expect(document.querySelector("[data-value]")).toBeNull();
    await show([row("one")]);
    expect(page.openNames("menu")).toEqual(["Session"]);
    expect(host.open()).toBe(true);
    press("Escape");
    await page.settle();
    expect(host.open()).toBe(false);
    expect(item("one").getAttribute("role")).toBe("menuitem");
  });

  it("drops the content of a transient menu", async () => {
    host.transient.set(true);
    await show([row("one")]);
    host.menu().close();
    await page.settle();
    expect(document.querySelector("[data-value]")).toBeNull();
  });

  it("opens and closes through its model", async () => {
    host.entries.set([row("one")]);
    host.open.set(true);
    await page.settle();
    expect(page.openNames("menu")).toEqual(["Session"]);
    expect(value()).toBe("one");
    host.open.set(false);
    await page.settle();
    expect(page.openNames("menu")).toEqual([]);
  });

  it("lets its owner refuse opening and closing, and returns the model", async () => {
    host.entries.set([row("one")]);
    host.beforeShow.mockImplementationOnce((event) => event.preventDefault());
    host.open.set(true);
    await page.settle();
    expect(host.open()).toBe(false);
    expect(page.openNames("menu")).toEqual([]);

    await show([row("one")]);
    host.beforeHide.mockImplementationOnce((event) => event.preventDefault());
    host.open.set(false);
    await page.settle();
    expect(host.open()).toBe(true);
    expect(page.openNames("menu")).toEqual(["Session"]);
  });

  it("does not open without anything to use, nor when disabled", async () => {
    await show([]);
    expect(page.openNames("menu")).toEqual([]);
    host.disabled.set(true);
    await page.settle();
    await show([row("one")]);
    expect(page.openNames("menu")).toEqual([]);
  });

  it("draws every kind of entry", async () => {
    await show([
      { kind: "heading", id: "heading", label: "Text", trailing: "13 px" },
      row("wrap", { type: "checkbox", checked: true, closeOnSelect: false }),
      row("dense", { type: "radio", checked: false }),
      { kind: "separator", id: "line" },
      { kind: "group", id: "group", label: "More", items: [row("inner")] },
      { kind: "content", id: "note", content: "Only text" },
      row("remove", {
        variant: "danger",
        shortcut: "d",
        details: "now",
        attributes: { "data-x": 1 },
      }),
      row("own", { element: "div" }),
    ]);
    const panel = page.get('[role="menu"]');
    expect(panel.querySelector("app-menu-heading")?.textContent).toContain("13 px");
    expect(item("wrap").getAttribute("role")).toBe("menuitemcheckbox");
    expect(item("wrap").getAttribute("aria-checked")).toBe("true");
    expect(item("dense").getAttribute("role")).toBe("menuitemradio");
    expect(item("dense").getAttribute("aria-checked")).toBe("false");
    expect(panel.querySelectorAll('[role="separator"]')).toHaveLength(1);
    expect(page.get('[role="group"]').getAttribute("aria-label")).toBe("More");
    expect(page.get('[role="group"]').contains(item("inner"))).toBe(true);
    expect(panel.textContent).toContain("Only text");
    expect(item("remove").dataset["variant"]).toBe("danger");
    expect(item("remove").dataset["x"]).toBe("1");
    expect(item("remove").querySelector("kbd")?.textContent).toBe("D");
    expect(item("own").localName).toBe("div");
  });

  it("runs the item first, then the menu, and closes with the focus on the trigger", async () => {
    const order: string[] = [];
    host.selected.mockImplementation((event) => void order.push(`menu ${event.detail.id}`));
    await show([row("one", { onSelect: () => order.push("item") })]);
    item("one").click();
    await page.settle();
    expect(order).toEqual(["item", "menu one"]);
    expect(page.openNames("menu")).toEqual([]);
    expect(value()).toBe("trigger");
  });

  it("stays open for a refused selection and for closeOnSelect: false", async () => {
    host.selected.mockImplementationOnce((event) => event.preventDefault());
    await show([row("one"), row("two", { closeOnSelect: false })]);
    item("one").click();
    item("two").click();
    await page.settle();
    expect(page.openNames("menu")).toEqual(["Session"]);
    expect(host.selected).toHaveBeenCalledTimes(2);
  });

  it("keeps the row and its focus while its values change", async () => {
    await show([row("wrap", { type: "checkbox", checked: false, closeOnSelect: false })]);
    const before = item("wrap");
    host.entries.set([row("new"), row("wrap", { type: "checkbox", checked: true })]);
    await page.settle();
    expect(item("wrap")).toBe(before);
    expect(before.getAttribute("aria-checked")).toBe("true");
    expect(value()).toBe("wrap");
  });

  it("keeps a disabled item with an explanation reachable but without effect", async () => {
    await show([
      row("off", { disabled: true }),
      row("why", { disabled: true, focusableWhenDisabled: true, title: "Ask the owner" }),
      row("on"),
    ]);
    expect((item("off") as HTMLButtonElement).disabled).toBe(true);
    expect(value()).toBe("why");
    expect(item("why").getAttribute("aria-disabled")).toBe("true");
    expect(item("why").title).toBe("Ask the owner");
    press("Enter");
    await page.settle();
    expect(host.selected).not.toHaveBeenCalled();
    expect(page.openNames("menu")).toEqual(["Session"]);
  });

  it("says that content could not be loaded and offers another try", async () => {
    host.loadError.set(new Error("offline"));
    host.body.set(true);
    await show([]);
    const alert = page.get('[role="alert"]');
    expect(alert.textContent).toContain("Couldn");
    expect(alert.querySelector("button")?.textContent?.trim()).toBe("Retry");
    alert.querySelector("button")?.click();
    expect(host.retry).toHaveBeenCalledOnce();
  });

  it("leaves nothing behind when it is destroyed while open", async () => {
    await show([row("one")]);
    page.fixture.destroy();
    expect(page.openNames("menu")).toEqual([]);
    expect(press("Escape")).toBe(false);
  });
});

describe("Menu links", () => {
  const link = (more: object = {}) => row("settings", { href: "/settings", ...more });

  it("routes a plain click through its owner", async () => {
    const navigate = vi.fn();
    host.navigate.set(navigate);
    await show([link()]);
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    item("settings").dispatchEvent(click);
    await page.settle();
    expect(navigate).toHaveBeenCalledWith({ href: "/settings", id: "settings" });
    expect(click.defaultPrevented).toBe(true);
    expect(page.openNames("menu")).toEqual([]);
  });

  it.each([
    ["a modified click", { ctrlKey: true, metaKey: true }, {}],
    ["another target", {}, { target: "_blank" }],
  ])("leaves %s to the browser", async (_name, init, more) => {
    const navigate = vi.fn();
    host.navigate.set(navigate);
    await show([link(more)]);
    const click = new MouseEvent("click", { bubbles: true, cancelable: true, ...init });
    let prevented = true;
    // The listener is the last one, so jsdom does not try to navigate.
    document.addEventListener(
      "click",
      (event) => {
        prevented = event.defaultPrevented;
        event.preventDefault();
      },
      { once: true },
    );
    item("settings").dispatchEvent(click);
    expect(prevented).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });

  it("does not follow a refused or a disabled link", async () => {
    const navigate = vi.fn();
    host.navigate.set(navigate);
    host.selected.mockImplementationOnce((event) => event.preventDefault());
    await show([link(), row("off", { href: "/off", disabled: true })]);
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    item("settings").dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(item("off").hasAttribute("href")).toBe(false);
    item("off").click();
    await page.settle();
    expect(navigate).not.toHaveBeenCalled();
    expect(page.openNames("menu")).toEqual(["Session"]);
  });
});

describe("Menu keyboard", () => {
  const letters = ["Alpha", "Beta", "Bravo", "Gamma"].map((name) => row(name));

  it("moves with the arrows, loops, and jumps with Home and End", async () => {
    await show([row("a"), row("off", { disabled: true }), row("b"), row("c")]);
    expect(value()).toBe("a");
    press("ArrowDown");
    expect(value()).toBe("b");
    press("End");
    expect(value()).toBe("c");
    press("ArrowDown");
    expect(value()).toBe("a");
    press("ArrowUp");
    expect(value()).toBe("c");
    press("Home");
    expect(value()).toBe("a");
  });

  it("finds rows by typing", async () => {
    await show(letters);
    press("b");
    expect(value()).toBe("Beta");
    press("r");
    expect(value()).toBe("Bravo");
    await wait(400);
    press("b");
    expect(value()).toBe("Beta");
    press("b");
    expect(value()).toBe("Bravo");
    await wait(400);
    press("x");
    expect(value()).toBe("Bravo");
  });

  it("opens with the focus on the marked item", async () => {
    await show([row("a"), row("b", { initialFocus: true })]);
    expect(value()).toBe("b");
  });

  it("runs an item by its key", async () => {
    await show([row("a"), row("copy", { shortcut: "k" })]);
    expect(item("copy").getAttribute("aria-keyshortcuts")).toBe("K");
    expect(press("k")).toBe(true);
    await page.settle();
    expect(host.selected.mock.calls[0]?.[0].detail.id).toBe("copy");
  });

  it("runs an item by a key that the row does not show", async () => {
    await show([row("a"), row("copy", { shortcut: "k", shortcutHidden: true })]);
    expect(item("copy").getAttribute("aria-keyshortcuts")).toBe("K");
    expect(item("copy").textContent.trim()).toBe("copy");
    expect(press("k")).toBe(true);
    await page.settle();
    expect(host.selected.mock.calls[0]?.[0].detail.id).toBe("copy");
  });

  it("goes between the search field and the rows", async () => {
    host.body.set(true);
    await show(letters);
    const search = page.get('input[type="search"]') as HTMLInputElement;
    expect(value()).toBe("Alpha");
    press("ArrowUp");
    expect(focused()).toBe(search);
    press("ArrowDown");
    expect(value()).toBe("Alpha");
    // The browser types the letter into the field, so nothing may use the key.
    expect(press("m")).toBe(false);
    expect(focused()).toBe(search);
  });

  it("clears the search with the first Escape and closes with the second", async () => {
    host.body.set(true);
    await show(letters);
    const search = page.get('input[type="search"]') as HTMLInputElement;
    search.focus();
    search.value = "be";
    search.dispatchEvent(new Event("input"));
    press("Escape");
    await page.settle();
    expect(search.value).toBe("");
    expect(host.query()).toBe("");
    expect(page.openNames("menu")).toEqual(["Session"]);
    press("Escape");
    await page.settle();
    expect(page.openNames("menu")).toEqual([]);
  });

  it("keeps the caret keys of a field and Enter on a button", async () => {
    host.body.set(true);
    await show(letters);
    page.get('input[type="search"]').focus();
    expect(press("ArrowLeft")).toBe(false);
    expect(press("Home")).toBe(false);
    page.get("#inside").focus();
    expect(press("Enter")).toBe(false);
    expect(press("ArrowDown")).toBe(true);
    expect(value()).toBe("Alpha");
  });

  it("leaves by Tab, to the element its owner names when there is one", async () => {
    await show(letters);
    expect(press("Tab")).toBe(false);
    await page.settle();
    expect(page.openNames("menu")).toEqual([]);
    expect(value()).toBe("trigger");

    host.tabTarget.set(() => page.get("#after"));
    await show(letters);
    expect(press("Tab")).toBe(true);
    await page.settle();
    expect(value()).toBe("after");
  });

  it("ignores keys while text is being composed", async () => {
    await show(letters);
    expect(press("ArrowDown", { isComposing: true })).toBe(false);
    expect(value()).toBe("Alpha");
  });
});

describe("Submenus", () => {
  const opened = vi.fn();
  const nested = (): MenuEntry[] => [
    row("open"),
    row("move", {
      onOpenChange: opened,
      children: [row("inbox"), row("projects", { children: () => [row("alpha")] })],
    }),
    row("off", { disabled: true, children: [row("never")] }),
    row("close"),
  ];
  beforeEach(() => opened.mockReset());

  it("opens and closes one level at a time", async () => {
    await show(nested());
    press("ArrowDown");
    expect(item("move").getAttribute("aria-haspopup")).toBe("menu");
    expect(item("move").getAttribute("aria-expanded")).toBe("false");
    press("ArrowRight");
    await page.settle();
    expect(value()).toBe("inbox");
    expect(item("move").getAttribute("aria-expanded")).toBe("true");
    expect(opened).toHaveBeenCalledWith(true);
    press("ArrowDown");
    press("Enter");
    await page.settle();
    expect(page.openNames("menu")).toEqual(["Session", "move", "projects"]);
    expect(value()).toBe("alpha");
    press("ArrowLeft");
    await page.settle();
    expect(value()).toBe("projects");
    press("Escape");
    await page.settle();
    expect(value()).toBe("move");
    expect(opened).toHaveBeenLastCalledWith(false);
    expect(page.openNames("menu")).toEqual(["Session"]);
  });

  it("reports a choice to the root and closes everything", async () => {
    await show(nested());
    item("move").click();
    await page.settle();
    item("projects").click();
    await page.settle();
    item("alpha").click();
    await page.settle();
    expect(host.selected.mock.calls.map(([event]) => event.detail.id)).toEqual(["alpha"]);
    expect(page.openNames("menu")).toEqual([]);
    expect(value()).toBe("trigger");
  });

  it("turns the arrow keys around from right to left", async () => {
    host.direction.set("rtl");
    await show(nested());
    expect(page.get('[role="menu"]').getAttribute("dir")).toBe("rtl");
    press("ArrowDown");
    press("ArrowRight");
    await page.settle();
    expect(value()).toBe("move");
    press("ArrowLeft");
    await page.settle();
    expect(value()).toBe("inbox");
    press("ArrowRight");
    await page.settle();
    expect(value()).toBe("move");
  });

  it("opens after the mouse rests on the row, without taking the focus", async () => {
    await show(nested());
    point(item("move"), "pointermove", { clientX: 5, clientY: 5 });
    await wait(100);
    expect(page.openNames("menu")).toEqual(["Session"]);
    await wait(150);
    await page.settle();
    expect(page.openNames("menu")).toEqual(["Session", "move"]);
    expect(value()).toBe("open");
  });

  it("closes for another row, and stays closed for a disabled one", async () => {
    await show(nested());
    item("move").click();
    await page.settle();
    point(item("close"), "pointermove", { clientX: 500, clientY: 900 });
    await wait(150);
    await page.settle();
    expect(page.openNames("menu")).toEqual(["Session"]);
    point(item("off"), "pointermove", { clientX: 501, clientY: 900 });
    await wait(300);
    expect(page.openNames("menu")).toEqual(["Session"]);
  });

  it("does not open for a touch or for rows that scroll under the mouse", async () => {
    await show(nested());
    point(item("move"), "pointermove", { clientX: 5, clientY: 5, pointerType: "touch" });
    point(item("open"), "pointermove", { clientX: 7, clientY: 7 });
    point(item("move"), "pointermove", { clientX: 7, clientY: 7 });
    await wait(300);
    expect(page.openNames("menu")).toEqual(["Session"]);
  });

  it("goes away with the row that owns it", async () => {
    await show(nested());
    item("move").click();
    await page.settle();
    host.entries.set([row("open")]);
    await page.settle();
    expect(page.openNames("menu")).toEqual(["Session"]);
    expect(opened).toHaveBeenLastCalledWith(false);
  });

  it("can be kept closed", async () => {
    await show([
      row("move", {
        children: [row("inbox")],
        onBeforeShow: (event: Event) => event.preventDefault(),
      }),
    ]);
    item("move").click();
    await page.settle();
    expect(page.openNames("menu")).toEqual(["Session"]);
  });
});
