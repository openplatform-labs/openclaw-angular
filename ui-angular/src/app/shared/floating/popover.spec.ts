import { Component, signal, viewChild } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Popover, PopoverBody, PopoverTrigger } from "./popover";
import { clickOn, focused, type Page, press, renderPage } from "./testing/fixture";
import { prepareJsdomForPopovers } from "./testing/popover-dom";

prepareJsdomForPopovers();

@Component({
  imports: [Popover, PopoverBody, PopoverTrigger],
  template: `
    <button id="trigger" [appPopoverTrigger]="popover">Open</button>
    <button id="other" [appPopoverTrigger]="popover">Other</button>
    <button id="outside">Outside</button>
    <app-popover
      #popover
      label="Rename"
      [(open)]="open"
      [disabled]="disabled()"
      [transient]="transient()"
      [dismissOutsidePointer]="dismiss()"
      [dismissOutsideFocus]="dismiss()"
      [panelId]="panelId()"
      (beforeShow)="beforeShow($event)"
      (beforeHide)="beforeHide($event)"
      (afterShow)="log.push('shown')"
      (afterHide)="log.push('hidden')"
    >
      <ng-template appPopoverBody>
        <input id="name" value="Untitled" [attr.autofocus]="autofocus() ? '' : null" />
        <button id="use" (click)="popover.close()">Use</button>
      </ng-template>
    </app-popover>
  `,
})
class Host {
  readonly popover = viewChild.required(Popover);
  readonly open = signal(false);
  readonly disabled = signal(false);
  readonly transient = signal(false);
  readonly dismiss = signal(true);
  readonly autofocus = signal(false);
  readonly panelId = signal("");
  readonly beforeShow = vi.fn<(event: Event) => void>();
  readonly beforeHide = vi.fn<(event: Event) => void>();
  readonly log: string[] = [];
}

let page: Page<Host>;
beforeEach(async () => (page = await renderPage(Host)));
afterEach(() => TestBed.resetTestingModule());

const click = async (selector: string) => {
  page.get(selector).focus();
  page.get(selector).click();
  await page.settle();
};
const names = () => page.openNames("dialog");

describe("Popover", () => {
  it("takes an id that other code looks up", async () => {
    const own = page.get('[role="dialog"]').id;
    expect(own).toMatch(/^app-popover-\d+$/u);
    page.host.panelId.set("rename-popover");
    await page.settle();
    expect(page.get('[role="dialog"]').id).toBe("rename-popover");
    expect(page.get("#trigger").getAttribute("aria-controls")).toBe("rename-popover");
  });

  it("is a named dialog that its trigger opens and closes", async () => {
    const trigger = page.get("#trigger");
    expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
    expect(trigger.getAttribute("aria-controls")).toBe(page.host.popover().panelId);
    expect(document.querySelector("#name")).toBeNull();
    await click("#trigger");
    expect(names()).toEqual(["Rename"]);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(page.get("#other").getAttribute("aria-expanded")).toBe("false");
    expect(focused()).toBe(trigger);
    await click("#trigger");
    expect(names()).toEqual([]);
    expect(page.host.log).toEqual(["shown", "hidden"]);
  });

  it("gives the focus to a field with autofocus and back to the trigger", async () => {
    page.host.autofocus.set(true);
    await click("#trigger");
    expect(focused()?.id).toBe("name");
    press("Escape");
    await page.settle();
    expect(names()).toEqual([]);
    expect(focused()?.id).toBe("trigger");
  });

  it("closes from its content", async () => {
    await click("#trigger");
    await click("#use");
    expect(names()).toEqual([]);
    expect(focused()?.id).toBe("trigger");
  });

  it("lets a control inside use Escape first", async () => {
    await click("#trigger");
    const field = page.get("#name");
    field.focus();
    field.addEventListener("keydown", (event) => event.preventDefault(), { once: true });
    press("Escape");
    await page.settle();
    expect(names()).toEqual(["Rename"]);
    press("Escape");
    await page.settle();
    expect(names()).toEqual([]);
  });

  it("closes for a press or the focus outside", async () => {
    await click("#trigger");
    clickOn(page.get("#outside"));
    await page.settle();
    expect(names()).toEqual([]);
    await click("#trigger");
    page.get("#outside").focus();
    await page.settle();
    expect(names()).toEqual([]);
    expect(focused()?.id).toBe("outside");
  });

  it("can stay until it is closed on purpose", async () => {
    page.host.dismiss.set(false);
    await page.settle();
    await click("#trigger");
    clickOn(page.get("#outside"));
    await page.settle();
    expect(names()).toEqual(["Rename"]);
    press("Escape");
    await page.settle();
    expect(names()).toEqual([]);
  });

  it("keeps what was typed, unless it is transient", async () => {
    await click("#trigger");
    (page.get("#name") as HTMLInputElement).value = "Draft";
    page.host.popover().close();
    await page.settle();
    expect((page.get("#name") as HTMLInputElement).value).toBe("Draft");
    page.host.transient.set(true);
    await page.settle();
    await click("#trigger");
    page.host.popover().close();
    await page.settle();
    expect(document.querySelector("#name")).toBeNull();
  });

  it("follows its model and returns it when something refuses", async () => {
    page.host.open.set(true);
    await page.settle();
    expect(names()).toEqual(["Rename"]);
    page.host.beforeHide.mockImplementationOnce((event) => event.preventDefault());
    page.host.open.set(false);
    await page.settle();
    expect(page.host.open()).toBe(true);
    page.host.open.set(false);
    await page.settle();
    expect(names()).toEqual([]);
    page.host.beforeShow.mockImplementationOnce((event) => event.preventDefault());
    page.host.open.set(true);
    await page.settle();
    expect(page.host.open()).toBe(false);
  });

  it("moves to another trigger", async () => {
    await click("#trigger");
    await click("#other");
    expect(names()).toEqual(["Rename"]);
    expect(page.get("#other").getAttribute("aria-expanded")).toBe("true");
    expect(page.get("#trigger").getAttribute("aria-expanded")).toBe("false");
  });

  it("does not open while disabled and closes when it becomes disabled", async () => {
    await click("#trigger");
    page.host.disabled.set(true);
    await page.settle();
    expect(names()).toEqual([]);
    await click("#trigger");
    expect(names()).toEqual([]);
  });
});
