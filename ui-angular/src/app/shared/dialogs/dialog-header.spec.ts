import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { DialogHeader } from "./dialog-header";
import { ModalActions } from "./modal-actions";

@Component({
  imports: [DialogHeader, ModalActions],
  template: `
    <openclaw-dialog-header
      title="Rename group"
      [description]="description()"
      [closable]="closable()"
      [closeDisabled]="busy()"
      (closeRequest)="closed()"
    >
      <button dialogAction id="action">Help</button>
    </openclaw-dialog-header>
    <openclaw-dialog-header (closeRequest)="closed()">
      <em dialogTitle>Markup</em>
      <a dialogDescription href="#more">More</a>
    </openclaw-dialog-header>
    <openclaw-modal-actions class="oc-dialog__footer"><button>Save</button></openclaw-modal-actions>
  `,
})
class Page {
  readonly description = signal("");
  readonly closable = signal(true);
  readonly busy = signal(false);
  readonly closed = vi.fn();
}

beforeEach(() => prepareJsdomForCarbon());
afterEach(() => TestBed.resetTestingModule());

function render() {
  const fixture = TestBed.createComponent(Page);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const [first, second] = root.querySelectorAll<HTMLElement>("openclaw-dialog-header");
  const close = () => first!.querySelector<HTMLButtonElement>('button[aria-label="Close"]');
  return { fixture, root, page: fixture.componentInstance, first: first!, second: second!, close };
}

it("has a heading, a named close button and what the caller adds", () => {
  const { page, first, second, close, root } = render();
  expect(first.querySelector("h2")?.textContent?.trim()).toBe("Rename group");
  expect(first.querySelector("#action")).not.toBeNull();
  expect(second.querySelector("h2 em")?.textContent).toBe("Markup");
  expect(second.querySelector(".oc-dialog__description a")).not.toBeNull();
  close()!.click();
  expect(page.closed).toHaveBeenCalledTimes(1);
  expect(root.querySelector("openclaw-modal-actions button")?.textContent).toBe("Save");
});

it("can keep the person in the dialog", () => {
  const { fixture, page, first, close } = render();
  page.description.set("The new name is saved.");
  page.busy.set(true);
  fixture.detectChanges();
  expect(first.textContent).toContain("The new name is saved.");
  close()!.click();
  expect(page.closed).not.toHaveBeenCalled();
  page.closable.set(false);
  fixture.detectChanges();
  expect(close()).toBeNull();
});
