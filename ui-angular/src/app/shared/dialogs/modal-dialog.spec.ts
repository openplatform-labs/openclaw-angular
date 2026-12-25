import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { subscribeNativeOverlayOcclusion } from "@ui/lib/native-overlay-occlusion.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ModalDialog } from "./modal-dialog";
import type { ModalDialogElement } from "./modal-dialog.element";
import { installDialogDom, nativeDialog, openModals, press } from "./testing/dialog-dom";

@Component({
  imports: [ModalDialog],
  template: `
    <button id="trigger">Open</button>
    @if (mounted()) {
      <openclaw-modal-dialog
        id="outer"
        label="Outer"
        [description]="description()"
        [(open)]="outer"
        [returnFocusTarget]="returnTarget()"
        [returnFocusFallback]="fallback()"
        (openChange)="changes.push($event)"
        (modalCancel)="cancelled('outer', $event)"
      >
        <button data-modal-primary-focus id="first">First</button>
        <textarea id="notes"></textarea>
        @if (inner()) {
          <openclaw-modal-dialog
            id="inner"
            label="Inner"
            [open]="true"
            (openChange)="inner.set($event)"
            (modalCancel)="cancelled('inner', $event)"
          >
            <textarea data-modal-primary-focus id="inner-notes"></textarea>
          </openclaw-modal-dialog>
        }
      </openclaw-modal-dialog>
    }
    @if (sibling()) {
      <openclaw-modal-dialog
        id="sibling"
        label="Sibling"
        (openChange)="sibling.set($event)"
        (modalCancel)="cancelled('sibling', $event)"
      >
        <button data-modal-primary-focus id="sibling-button">Sibling</button>
      </openclaw-modal-dialog>
    }
  `,
})
class Page {
  readonly mounted = signal(true);
  readonly outer = signal(false);
  readonly inner = signal(false);
  readonly sibling = signal(false);
  readonly description = signal("Review the operation");
  readonly returnTarget = signal<HTMLElement | null | undefined>(undefined);
  readonly fallback = signal<HTMLElement | null>(null);
  readonly changes: boolean[] = [];
  readonly asked: string[] = [];
  readonly refused = new Set<string>();

  cancelled(name: string, event: Event): void {
    this.asked.push(name);
    if (this.refused.has(name)) {
      event.preventDefault();
    }
  }
}

let dom: ReturnType<typeof installDialogDom>;
let page: Page;
let settle: () => Promise<void>;
const native: boolean[] = [];

const element = <T extends HTMLElement = ModalDialogElement>(id: string) =>
  document.getElementById(id) as T;
const recordNativeState = (event: Event) =>
  native.push((event as CustomEvent<{ open: boolean }>).detail.open);

async function open(): Promise<ModalDialogElement> {
  element<HTMLButtonElement>("trigger").focus();
  page.outer.set(true);
  await settle();
  return element("outer");
}

beforeEach(async () => {
  dom = installDialogDom();
  vi.stubGlobal("webkit", { messageHandlers: { openclawBrowser: { postMessage: vi.fn() } } });
  native.length = 0;
  window.addEventListener("openclaw:native-modal-state", recordNativeState);
  const fixture = TestBed.createComponent(Page);
  page = fixture.componentInstance;
  document.body.append(fixture.nativeElement);
  settle = async () => {
    await fixture.whenStable();
    await dom.completeFrames();
  };
  await settle();
});
afterEach(() => {
  dom.restore();
  window.removeEventListener("openclaw:native-modal-state", recordNativeState);
});

describe("ModalDialog", () => {
  it("opens a labelled dialog and keeps its content while it is closed", async () => {
    const host = await open();
    const dialog = nativeDialog(host);
    const notes = element("notes");
    expect(dialog.open).toBe(true);
    expect(dialog.getAttribute("role")).toBe("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-label")).toBe("Outer");
    expect(dialog.getAttribute("aria-description")).toBe("Review the operation");
    expect(openModals()).toEqual([host]);
    page.description.set("");
    page.outer.set(false);
    await settle();
    expect(dialog.hasAttribute("aria-description")).toBe(false);
    expect(dialog.open).toBe(false);
    expect(openModals()).toEqual([]);
    page.outer.set(true);
    await settle();
    expect(dialog.open).toBe(true);
    expect(element("notes")).toBe(notes);
  });

  it("reports every phase from its element, with focus where it belongs", async () => {
    element<HTMLButtonElement>("trigger").focus();
    const host = element("outer");
    const phases = ["overlay-show", "overlay-after-show", "overlay-hide", "overlay-after-hide"];
    const seen: [string, EventTarget | null, boolean, string | undefined][] = [];
    for (const phase of phases) {
      document.body.addEventListener(phase, (event) =>
        seen.push([event.type, event.target, event.cancelable, document.activeElement?.id]),
      );
    }
    host.show();
    await settle();
    host.hide();
    await settle();
    expect(seen).toEqual([
      ["overlay-show", host, true, "trigger"],
      ["overlay-after-show", host, false, "first"],
      ["overlay-hide", host, true, "first"],
      ["overlay-after-hide", host, false, "trigger"],
    ]);
  });

  it.each(["overlay-show", "overlay-hide"])("goes back when %s is refused", async (type) => {
    const opening = type === "overlay-show";
    page.outer.set(!opening);
    await settle();
    page.changes.length = 0;
    const veto = (event: Event) => event.preventDefault();
    element("outer").addEventListener(type, veto);
    page.outer.set(opening);
    await settle();
    expect(page.outer()).toBe(!opening);
    expect(nativeDialog(element("outer")).open).toBe(!opening);
    expect(page.changes).toEqual([!opening]);
    element("outer").removeEventListener(type, veto);
    page.outer.set(opening);
    await settle();
    expect(nativeDialog(element("outer")).open).toBe(opening);
  });

  it.each(["escape", "back", "backdrop"])("asks before %s closes it", async (source) => {
    const host = await open();
    const dialog = nativeDialog(host);
    const dismiss = () => {
      if (source === "escape") {
        press("Escape");
      } else if (source === "back") {
        dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
      } else {
        dialog.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, detail: 1 }));
      }
    };
    page.refused.add("outer");
    dismiss();
    dismiss();
    await settle();
    expect(page.asked).toEqual(["outer", "outer"]);
    expect(dialog.open).toBe(true);
    expect(dialog.inert).toBe(false);
    expect(document.activeElement).toBe(element("first"));
    page.refused.clear();
    dismiss();
    await settle();
    expect(dialog.open).toBe(false);
    expect(page.outer()).toBe(false);
    expect(document.activeElement).toBe(element("trigger"));
  });

  it("leaves Escape to an input method and to content that used it", async () => {
    await open();
    const notes = element("notes");
    notes.focus();
    notes.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, isComposing: true }),
    );
    const used = (event: Event) => event.preventDefault();
    notes.addEventListener("keydown", used, { once: true });
    press("Escape");
    expect(page.asked).toEqual([]);
    press("Escape");
    expect(page.asked).toEqual(["outer"]);
  });

  it("closes the open list of a Carbon element before the dialog", async () => {
    await open();
    const list = document.createElement("cds-dropdown");
    list.tabIndex = 0;
    list.setAttribute("open", "");
    nativeDialog(element("outer")).append(list);
    list.focus();
    expect(press("Escape").defaultPrevented).toBe(true);
    expect(page.asked).toEqual([]);
    list.removeAttribute("open");
    press("Escape");
    expect(page.asked).toEqual(["outer"]);
  });

  it("closes stacked dialogs one by one, from the top", async () => {
    const outer = await open();
    page.sibling.set(true);
    await settle();
    page.inner.set(true);
    await settle();
    // The last one opened is on top, also when it is inside the first one.
    expect(openModals().map(({ id }) => id)).toEqual(["outer", "sibling", "inner"]);
    expect(document.activeElement).toBe(element("inner-notes"));
    press("Escape");
    await settle();
    expect(page.asked).toEqual(["inner"]);
    expect(openModals().map(({ id }) => id)).toEqual(["outer", "sibling"]);
    expect(document.activeElement).toBe(element("sibling-button"));
    press("Escape");
    await settle();
    expect(page.asked).toEqual(["inner", "sibling"]);
    expect(openModals()).toEqual([outer]);
    expect(document.activeElement).toBe(element("first"));
    press("Escape");
    await settle();
    expect(openModals()).toEqual([]);
    expect(document.activeElement).toBe(element("trigger"));
    expect(native).toEqual([true, false]);
  });

  it("closes nested dialogs with their parent and locks the page until the last one", async () => {
    const occlusion: string[] = [];
    const stop = subscribeNativeOverlayOcclusion(
      (value) => occlusion.push(value),
      () => null,
    );
    const { classList } = document.documentElement;
    const outer = await open();
    page.inner.set(true);
    await settle();
    expect(classList.contains("oc-modal-scroll-lock")).toBe(true);
    const inner = element("inner");
    outer.hide();
    expect(nativeDialog(outer).open).toBe(false);
    expect(nativeDialog(inner).open).toBe(false);
    expect(openModals()).toEqual([]);
    await settle();
    expect(document.activeElement).toBe(element("trigger"));
    expect(classList.contains("oc-modal-scroll-lock")).toBe(false);
    expect(native).toEqual([true, false]);
    expect(occlusion).toEqual(["live", "hidden", "live"]);
    stop();
  });

  it("keeps the page locked while one of two dialogs is open", async () => {
    await open();
    page.sibling.set(true);
    await settle();
    page.mounted.set(false);
    await settle();
    expect(openModals().map(({ id }) => id)).toEqual(["sibling"]);
    expect(document.documentElement.classList.contains("oc-modal-scroll-lock")).toBe(true);
    page.sibling.set(false);
    await settle();
    expect(document.documentElement.classList.contains("oc-modal-scroll-lock")).toBe(false);
  });

  it("retires when it leaves the document and opens again when it comes back", async () => {
    const host = await open();
    const parent = host.parentNode!;
    page.changes.length = 0;
    host.remove();
    expect(nativeDialog(host).open).toBe(false);
    expect(openModals()).toEqual([]);
    expect(host.open).toBe(true);
    parent.appendChild(host);
    expect(nativeDialog(host).open).toBe(true);
    expect(openModals()).toEqual([host]);
    expect(page.asked).toEqual([]);
    expect(page.changes).toEqual([]);
  });

  it("cleans up when its owner removes it while it opens", async () => {
    const shown = vi.fn();
    page.outer.set(true);
    TestBed.tick();
    const host = element("outer");
    const dialog = nativeDialog(host);
    host.addEventListener("overlay-after-show", shown);
    page.mounted.set(false);
    await settle();
    expect(shown).not.toHaveBeenCalled();
    expect(dialog.open).toBe(false);
    expect(openModals()).toEqual([]);
    expect(host.getOverlayContainer()).toBeNull();
    expect(document.documentElement.classList.contains("oc-modal-scroll-lock")).toBe(false);
  });

  it("does not report a close that a new opening replaced", async () => {
    const host = await open();
    const hidden = vi.fn();
    host.addEventListener("overlay-after-hide", hidden);
    host.hide();
    host.show();
    await settle();
    expect(hidden).not.toHaveBeenCalled();
    expect(host.open).toBe(true);
    expect(nativeDialog(host).dataset["phase"]).toBe("open");
  });
});

describe("focus on closing", () => {
  it("goes to the target that the owner names", async () => {
    const other = document.createElement("button");
    document.body.append(other);
    page.returnTarget.set(other);
    const host = await open();
    host.hide();
    expect(document.activeElement).toBe(other);
  });

  it.each(["hide", "removal"])("stays away with null, after %s", async (way) => {
    page.returnTarget.set(null);
    const host = await open();
    if (way === "hide") {
      host.hide();
    } else {
      page.mounted.set(false);
    }
    await settle();
    // Closing a native dialog also blurs what is inside it, which jsdom does not.
    expect(document.activeElement).not.toBe(element("trigger"));
  });

  it("waits for a trigger that is still disabled", async () => {
    const trigger = element<HTMLButtonElement>("trigger");
    const restored = vi.fn();
    trigger.addEventListener("openclaw:restore-focus", restored);
    const host = await open();
    // A browser blurs a disabled button, jsdom does not.
    trigger.disabled = true;
    host.hide();
    expect(restored).not.toHaveBeenCalled();
    trigger.disabled = false;
    await settle();
    expect(document.activeElement).toBe(trigger);
    expect(restored).toHaveBeenCalledTimes(1);
  });

  it("goes to the button of the menu whose row opened the dialog", async () => {
    const menu = document.createElement("div");
    menu.innerHTML = `
      <div role="menu" id="outer-menu"><button aria-controls="inner-menu">More</button></div>
      <div role="menu" id="inner-menu"><button id="row">Delete</button></div>`;
    document.body.append(menu);
    const trigger = element<HTMLButtonElement>("trigger");
    trigger.setAttribute("aria-controls", "outer-menu");
    trigger.blur();
    page.fallback.set(element("row"));
    page.outer.set(true);
    await settle();
    element("outer").hide();
    await settle();
    expect(document.activeElement).toBe(trigger);
    menu.remove();
  });

  it.each(["hide", "removal"])("waits for a trigger enabled long after the %s", async (way) => {
    const trigger = element<HTMLButtonElement>("trigger");
    const host = await open();
    trigger.disabled = true;
    if (way === "hide") {
      host.hide();
    } else {
      page.mounted.set(false);
    }
    await settle();
    trigger.blur();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(document.activeElement).toBe(document.body);
    trigger.disabled = false;
    await settle();
    expect(document.activeElement).toBe(trigger);
  });

  it("does not come back to a late trigger once it is elsewhere", async () => {
    const trigger = element<HTMLButtonElement>("trigger");
    const other = document.createElement("button");
    document.body.append(other);
    const host = await open();
    trigger.disabled = true;
    host.hide();
    await settle();
    other.focus();
    trigger.disabled = false;
    await settle();
    expect(document.activeElement).toBe(other);
  });

  it("stays where the person has put it", async () => {
    const other = document.createElement("button");
    document.body.append(other);
    const host = await open();
    other.focus();
    host.hide();
    await settle();
    expect(document.activeElement).toBe(other);
  });
});

describe("focus inside", () => {
  it("returns to the last field when the dialog itself is clicked", async () => {
    const host = await open();
    element("notes").focus();
    nativeDialog(host).focus();
    expect(document.activeElement).toBe(element("notes"));
  });

  it("wraps at both ends", async () => {
    const host = await open();
    const guard = (edge: string) =>
      nativeDialog(host).querySelector<HTMLElement>(`[data-modal-focus-edge="${edge}"]`)!;
    guard("end").focus();
    expect(document.activeElement).toBe(element("first"));
    guard("start").focus();
    expect(document.activeElement).toBe(element("notes"));
  });
});
