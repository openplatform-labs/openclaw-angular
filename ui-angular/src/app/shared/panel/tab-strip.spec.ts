import { Component, signal, viewChild } from "@angular/core";
import { type ComponentFixture, TestBed } from "@angular/core/testing";
import { createFrameClock } from "@ui/test-helpers/animation-frame-clock.ts";
import { createDataTransferStub } from "@ui/test-helpers/drag-data.ts";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import {
  PanelNewControl,
  type PanelTab,
  PanelTabFocus,
  PanelTabIcon,
  type PanelTabMove,
  type PanelTabSelection,
  PanelTabStrip,
} from "./tab-strip";

prepareJsdomForCarbon();

const tab = (id: string, more: Partial<PanelTab> = {}): PanelTab => ({
  id,
  domId: `dom-${id}`,
  label: `Tab ${id}`,
  closeLabel: `Close ${id}`,
  ...more,
});

@Component({
  imports: [PanelNewControl, PanelTabIcon, PanelTabStrip],
  template: `
    @if (shown()) {
      <app-panel-tab-strip
        [tabs]="tabs()"
        [activeId]="activeId()"
        [controls]="controls()"
        [newLabel]="newLabel()"
        [newDisabled]="newDisabled()"
        [newTabAction]="newTabAction()"
        [separateTabs]="separateTabs()"
        [reorderable]="reorderable()"
        [focusOwner]="focusOwner"
        (tabSelect)="select($event)"
        (tabClose)="closed.push($event)"
        (tabMove)="moved.push($event)"
        (newTab)="opened = opened + 1"
      >
        @if (customIcon()) {
          <ng-template [panelTabIcon]="tabs()" let-tab>
            <i class="custom">{{ tab.label }}</i>
          </ng-template>
        }
        @if (customNew()) {
          <ng-template panelNewControl
            ><button class="files" type="button">Files</button></ng-template
          >
        }
      </app-panel-tab-strip>
    }
    <button class="outside" type="button"></button>
  `,
})
class Host {
  readonly shown = signal(true);
  readonly tabs = signal<PanelTab[]>([tab("a"), tab("b"), tab("c")]);
  readonly activeId = signal<string | null>("a");
  readonly controls = signal<string | ((tab: PanelTab) => string)>("panel");
  readonly newLabel = signal<string | undefined>("New tab");
  readonly newDisabled = signal(false);
  readonly newTabAction = signal(false);
  readonly separateTabs = signal(false);
  readonly reorderable = signal(false);
  readonly customIcon = signal(false);
  readonly customNew = signal(false);
  readonly focusOwner = new PanelTabFocus();
  readonly strip = viewChild(PanelTabStrip);
  readonly selected: PanelTabSelection[] = [];
  readonly closed: string[] = [];
  readonly moved: PanelTabMove[] = [];
  opened = 0;
  follow = true;

  select(selection: PanelTabSelection): void {
    this.selected.push(selection);
    if (this.follow) {
      this.activeId.set(selection.id);
    }
  }
}

let fixture: ComponentFixture<Host>;
let host: Host;
let clock: ReturnType<typeof createFrameClock>;
const root = () => fixture.nativeElement as HTMLElement;
const query = (selector: string) => root().querySelector<HTMLElement>(selector);
const button = (id: string) => query(`[id="dom-${id}"]`) as HTMLButtonElement;
const strip = () => query(".tabstrip")!;
const ids = (selector: string) => [...root().querySelectorAll(selector)].map(({ id }) => id);
const settle = () => fixture.whenStable();

async function update(change: () => void): Promise<void> {
  change();
  await settle();
}

function press(target: HTMLElement, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}

beforeEach(async () => {
  clock = createFrameClock();
  vi.stubGlobal("requestAnimationFrame", clock.request);
  vi.stubGlobal("cancelAnimationFrame", clock.cancel);
  fixture = TestBed.createComponent(Host);
  host = fixture.componentInstance;
  document.body.append(root());
  fixture.autoDetectChanges();
  await settle();
});

afterEach(() => {
  fixture.destroy();
  document.documentElement.removeAttribute("dir");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("panel tab strip", () => {
  it("describes the tabs, and keeps the other buttons out of the list for screen readers", async () => {
    host.controls.set((entry) => `panel-${entry.id}`);
    await update(() =>
      host.tabs.set([
        tab("a", { audio: { muted: true, label: "Unmute", toggle: async () => undefined } }),
        tab("b", { closable: false, badge: "Agent", statusLabel: "Exited", title: "In /tmp" }),
      ]),
    );
    expect(strip().getAttribute("role")).toBe("tablist");
    expect(strip().getAttribute("aria-orientation")).toBe("horizontal");
    expect(button("a").getAttribute("aria-selected")).toBe("true");
    expect(button("a").getAttribute("aria-controls")).toBe("panel-a");
    expect(button("b").getAttribute("aria-selected")).toBe("false");
    expect(button("a").title).toBe("Tab a");
    expect(button("b").title).toBe("In /tmp");
    expect(button("b").textContent.replace(/\s+/gu, " ").trim()).toBe("Tab b Agent Exited");
    expect(button("a-close").getAttribute("aria-label")).toBe("Close a");
    expect(button("a-audio").getAttribute("aria-label")).toBe("Unmute: Tab a");
    expect(button("b-close")).toBeNull();
    expect(query("[role=group]")!.getAttribute("aria-owns")).toBe(
      "dom-a-audio dom-a-close dom-a-new",
    );
  });

  it("lets the Tab key reach the active tab and its close button only", async () => {
    const reachable = () =>
      [...strip().querySelectorAll<HTMLElement>("[role=tab], .tabstrip-tab__close")]
        .filter(({ tabIndex }) => tabIndex === 0)
        .map(({ id }) => id);
    expect(reachable()).toEqual(["dom-a", "dom-a-close"]);
    await update(() => host.activeId.set("c"));
    expect(reachable()).toEqual(["dom-c", "dom-c-close"]);
    // No tab is active: the first one can still be reached.
    await update(() => host.activeId.set(null));
    expect(reachable()).toEqual(["dom-a"]);
  });

  it("selects by click, and only when the tab is not active yet", async () => {
    button("b").click();
    await settle();
    button("b").click();
    expect(host.selected).toEqual([{ id: "b", event: expect.any(MouseEvent) }]);
  });

  it.each(["ltr", "rtl"])("moves and selects with the arrow keys (%s)", async (dir) => {
    document.documentElement.dir = dir;
    strip().style.direction = dir;
    const next = dir === "rtl" ? "ArrowLeft" : "ArrowRight";
    const previous = dir === "rtl" ? "ArrowRight" : "ArrowLeft";
    button("a").focus();
    for (const [key, id] of [
      [next, "b"],
      ["End", "c"],
      [next, "a"],
      [previous, "c"],
      ["Home", "a"],
    ] as const) {
      const event = press(document.activeElement as HTMLElement, key);
      await settle();
      expect(event.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(button(id));
      expect(host.activeId()).toBe(id);
    }
    expect(press(button("a"), next, { altKey: true }).defaultPrevented).toBe(false);
    expect(press(button("a"), "x").defaultPrevented).toBe(false);
    expect(host.activeId()).toBe("a");
  });

  it("answers a click, Enter and Space with onActivate, the arrow keys with a selection", async () => {
    const onActivate = vi.fn();
    host.follow = false;
    await update(() => host.tabs.set([tab("a"), tab("b", { onActivate })]));
    button("b").click();
    for (const key of ["Enter", " "]) {
      expect(press(button("b"), key).defaultPrevented).toBe(true);
      press(button("b"), key, { repeat: true });
    }
    expect(onActivate).toHaveBeenCalledTimes(3);
    expect(host.selected).toEqual([]);
    press(button("a"), "ArrowRight");
    expect(host.selected).toEqual([{ id: "b", event: expect.any(KeyboardEvent) }]);
    expect(onActivate).toHaveBeenCalledTimes(3);
  });

  it("closes with the button and the middle mouse button, unless the tab must stay", async () => {
    const middle = (id: string) =>
      button(id).dispatchEvent(new MouseEvent("auxclick", { button: 1, bubbles: true }));
    button("a-close").click();
    middle("b");
    button("c").dispatchEvent(new MouseEvent("auxclick", { button: 2, bubbles: true }));
    expect(host.closed).toEqual(["a", "b"]);
    await update(() =>
      host.tabs.set([tab("a", { closable: false }), tab("b", { closeDisabled: true })]),
    );
    expect(button("b-close").disabled).toBe(true);
    button("b-close").click();
    middle("a");
    middle("b");
    expect(host.closed).toEqual(["a", "b"]);
    expect(host.selected).toEqual([]);
  });

  it("calls the audio action of a tab without selecting it", async () => {
    const toggle = vi.fn(async () => undefined);
    await update(() =>
      host.tabs.set([tab("a"), tab("b", { audio: { muted: false, label: "Mute", toggle } })]),
    );
    expect(button("b-audio").classList.contains("is-visible")).toBe(false);
    button("b-audio").click();
    expect(toggle).toHaveBeenCalledOnce();
    expect(host.selected).toEqual([]);
    await update(() =>
      host.tabs.set([
        tab("a"),
        tab("b", { audio: { muted: false, audible: true, label: "Mute", toggle } }),
      ]),
    );
    expect(button("b-audio").classList.contains("is-visible")).toBe(true);
  });

  it("shows only the new tab button when there are no tabs, and keeps the button", async () => {
    const open = button("a-new");
    await update(() => host.newTabAction.set(true));
    expect(open.getAttribute("aria-label")).toBe("New tab");
    expect(open.hasAttribute("data-new-tab-action")).toBe(true);
    open.focus();
    await update(() => host.tabs.set([]));
    expect(strip().hasAttribute("role")).toBe(false);
    expect(query("[role=group]")).toBeNull();
    expect(query(".tabstrip-new")).toBe(open);
    expect(document.activeElement).toBe(open);
    open.click();
    expect(host.opened).toBe(1);
    await update(() => host.newDisabled.set(true));
    open.click();
    expect(host.opened).toBe(1);
    await update(() => host.newLabel.set(undefined));
    expect(query(".tabstrip-new")).toBeNull();
  });

  it("draws the icons and the new control of the owner", async () => {
    await update(() => {
      host.customIcon.set(true);
      host.customNew.set(true);
    });
    expect(button("b").querySelector(".tabstrip-tab__icon .custom")!.textContent).toBe("Tab b");
    expect(query(".tabstrip-new")).toBeNull();
    const control = query(".files");
    expect(control!.closest("[id]")!.id).toBe("dom-a-new");
    await update(() => host.tabs.set([tab("a", { label: "Renamed" })]));
    expect(query(".files")).toBe(control);
    expect(button("a").querySelector(".custom")!.textContent).toBe("Renamed");
  });

  it.each([
    { groups: [undefined, undefined, undefined], before: ["dom-b", "dom-c"] },
    { groups: ["files", "browser", "browser"], before: ["dom-b"] },
    { groups: ["browser", "browser", "browser"], before: [] },
  ])("separates tabs of other groups ($groups)", async ({ groups, before }) => {
    await update(() => {
      host.separateTabs.set(true);
      host.tabs.set(["a", "b", "c"].map((id, index) => tab(id, { group: groups[index] })));
    });
    expect(ids(".tabstrip-separator + .tabstrip-tab")).toEqual(before);
  });
});

describe("moving a tab", () => {
  function drag(target: HTMLElement, type: string, dataTransfer: object, clientX = 0): Event {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX });
    Object.defineProperty(event, "dataTransfer", { value: dataTransfer });
    target.dispatchEvent(event);
    return event;
  }

  it.each(["ltr", "rtl"])("drops on the side that it shows (%s)", async (dir) => {
    await update(() => host.reorderable.set(true));
    const target = button("b");
    vi.spyOn(target, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 0, 80, 0));
    target.style.direction = dir;
    const data = createDataTransferStub();
    drag(button("a"), "dragstart", data);
    await settle();
    expect(data.types).toEqual(["application/x-openclaw-panel-tab"]);
    expect(strip().classList.contains("is-dragging")).toBe(true);
    expect(drag(button("a"), "dragover", data).defaultPrevented).toBe(false);
    for (const [clientX, side] of [
      [110, dir === "rtl" ? "after" : "before"],
      [170, dir === "rtl" ? "before" : "after"],
    ] as const) {
      expect(drag(target, "dragover", data, clientX).defaultPrevented).toBe(true);
      await settle();
      expect(target.classList.contains(`is-drop-${side}`)).toBe(true);
    }
    drag(target, "dragleave", data);
    await settle();
    expect(target.className).not.toContain("is-drop");
    drag(target, "drop", data, 110);
    expect(host.moved).toEqual([
      { sourceId: "a", targetId: "b", placement: dir === "rtl" ? "after" : "before" },
    ]);
    await settle();
    expect(strip().classList.contains("is-dragging")).toBe(false);
    expect(drag(target, "dragover", data, 110).defaultPrevented).toBe(false);
  });

  it("moves a group by its own id, and leaves fixed tabs and other strips alone", async () => {
    await update(() => {
      host.reorderable.set(true);
      host.tabs.set([
        tab("a", { draggable: false, reorderId: "browser" }),
        tab("b", { reorderId: "files" }),
        tab("c"),
      ]);
    });
    expect(["a", "b", "c"].map((id) => button(id).getAttribute("draggable"))).toEqual([
      null,
      "true",
      "true",
    ]);
    const data = createDataTransferStub();
    drag(button("a"), "dragstart", data);
    expect(data.types).toEqual([]);
    drag(button("b"), "dragstart", data);
    drag(button("a"), "drop", data, 10);
    expect(host.moved).toEqual([{ sourceId: "files", targetId: "browser", placement: "after" }]);
    drag(button("b"), "dragstart", data);
    drag(button("b"), "dragend", data);
    drag(button("a"), "drop", data, 10);
    await update(() => host.reorderable.set(false));
    drag(button("b"), "dragstart", data);
    drag(button("a"), "drop", data, 10);
    expect(host.moved).toHaveLength(1);
    expect(button("b").hasAttribute("draggable")).toBe(false);
  });
});

describe("focus", () => {
  it("goes to the active tab when the closed one had it", async () => {
    button("a-close").focus();
    button("a-close").click();
    await update(() => {
      host.tabs.set([tab("b"), tab("c")]);
      host.activeId.set("b");
    });
    expect(document.activeElement).toBe(button("b"));
  });

  it("goes there too when the button was disabled first and the strip is drawn again", async () => {
    button("a-close").focus();
    button("a-close").click();
    await update(() => host.tabs.set([tab("a", { closeDisabled: true }), tab("b")]));
    button("a-close").blur();
    await update(() => host.shown.set(false));
    await update(() => {
      host.tabs.set([tab("b")]);
      host.activeId.set("b");
      host.shown.set(true);
    });
    expect(document.activeElement).toBe(button("b"));
    // Only once.
    button("b").blur();
    await update(() => host.tabs.set([tab("b"), tab("c")]));
    expect(document.activeElement).toBe(document.body);
  });

  it("goes there too when the owner names the next tab only later", async () => {
    button("a-close").focus();
    button("a-close").click();
    await update(() => {
      host.tabs.set([tab("b"), tab("c")]);
      host.activeId.set(null);
    });
    expect(document.activeElement).toBe(document.body);
    await update(() => host.activeId.set("c"));
    expect(document.activeElement).toBe(button("c"));
  });

  it("does not come back to a strip that lost its last tab, or once somebody went on", async () => {
    button("a-close").focus();
    button("a-close").click();
    await update(() => {
      host.tabs.set([]);
      host.activeId.set(null);
    });
    await update(() => {
      host.tabs.set([tab("a"), tab("b")]);
      host.activeId.set("a");
    });
    expect(document.activeElement).toBe(document.body);
    button("a-close").focus();
    button("a-close").click();
    query(".outside")!.focus();
    await update(() => {
      host.tabs.set([tab("b")]);
      host.activeId.set(null);
    });
    query(".outside")!.blur();
    await update(() => host.activeId.set("b"));
    expect(document.activeElement).toBe(document.body);
  });

  it("is never taken away from another place", async () => {
    button("a-close").focus();
    button("a-close").click();
    query(".outside")!.focus();
    await update(() => {
      host.tabs.set([tab("b")]);
      host.activeId.set("b");
    });
    expect(document.activeElement).toBe(query(".outside"));
  });

  it("stays on the active tab while tabs move and get another name", async () => {
    await update(() => host.activeId.set("b"));
    const active = button("b");
    active.focus();
    for (const order of ["cba", "cdba", "bacd", "dcab"]) {
      await update(() => host.tabs.set([...order].map((id) => tab(id, { label: order }))));
      expect(document.activeElement).toBe(active);
      expect(active.textContent).toContain(order);
    }
  });

  it("can be set by the owner", () => {
    host.focusOwner.focusActive();
    expect(document.activeElement).toBe(button("a"));
    host.strip()!.focusActive();
    expect(document.activeElement).toBe(button("a"));
  });
});

describe("overflow", () => {
  const place = (element: Element, left: number, right: number) =>
    vi
      .spyOn(element, "getBoundingClientRect")
      .mockReturnValue(new DOMRect(left, 0, right - left, 28));

  it("scrolls only the strip to show the active tab", async () => {
    const scrolled = async (id: string) => {
      strip().scrollLeft = 500;
      await update(() => host.activeId.set(id));
      return strip().scrollLeft - 500;
    };
    place(strip(), 0, 200);
    place(button("a"), -50, 41);
    place(button("b"), 60, 170);
    place(button("c"), 180, 300);
    expect(await scrolled("b")).toBe(0);
    // Not only inside of the strip, but clear of the 30px that fade.
    expect(await scrolled("c")).toBe(130);
    expect(await scrolled("a")).toBe(-80);
    // Too narrow for both margins: in the middle.
    place(strip(), 0, 140);
    expect(await scrolled("c")).toBe(170);
  });

  it("marks long labels and the ends that go on", async () => {
    const label = button("a").querySelector<HTMLElement>(".tabstrip-tab__label")!;
    Object.defineProperties(label, {
      clientWidth: { configurable: true, value: 100 },
      scrollWidth: { configurable: true, value: 200 },
    });
    place(strip(), 0, 200);
    place(button("a"), -20, 100);
    place(button("c"), 180, 300);
    strip().dispatchEvent(new Event("scroll"));
    expect(clock.frames.size).toBe(1);
    clock.flush(0);
    expect(label.classList.contains("is-overflowing")).toBe(true);
    expect(label.hasAttribute("data-tooltip-overflow")).toBe(true);
    expect(strip().className).toContain("has-scroll-left has-scroll-right");
    place(button("a"), -4, 100);
    place(button("c"), 180, 204);
    Object.defineProperty(label, "scrollWidth", { configurable: true, value: 100 });
    await update(() => host.tabs.set([tab("a"), tab("b"), tab("c")]));
    clock.flush(0);
    expect(label.classList.contains("is-overflowing")).toBe(false);
    expect(strip().className).not.toContain("has-scroll");
  });

  it("stops with the strip", async () => {
    const element = strip();
    element.dispatchEvent(new Event("scroll"));
    await update(() => host.shown.set(false));
    expect(clock.frames.size).toBe(0);
    element.dispatchEvent(new Event("scroll"));
    expect(clock.frames.size).toBe(0);
  });
});
