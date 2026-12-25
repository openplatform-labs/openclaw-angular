import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { onTestFinished, vi } from "vitest";
import { DialogService } from "../../../../core/dialogs/dialog.service";
import { prepareJsdomForCarbon } from "../../../carbon/testing/jsdom";
import { DialogHost } from "../../../dialogs/dialog-host";
import { openModals } from "../../../dialogs/testing/dialog-dom";
import { renderPage } from "../../../floating/testing/fixture";
import { prepareJsdomForPopovers } from "../../../floating/testing/popover-dom";
import { SessionDialogs } from "../session-dialogs";

/** Test support only. */

prepareJsdomForPopovers();
prepareJsdomForCarbon();

@Component({
  imports: [DialogHost],
  template: `<button id="trigger">Open</button><openclaw-dialog-host />`,
})
class DialogPage {}

/** The app's dialog host with the dialogs of session actions, whose menus and popovers open. */
export async function renderSessionDialogs() {
  const restore = installDialogPolyfill();
  TestBed.inject(SessionDialogs);
  const page = await renderPage(DialogPage);
  onTestFinished(() => {
    TestBed.resetTestingModule();
    page.root.remove();
    restore();
  });
  const settle = async () => {
    await page.settle();
    await vi.dynamicImportSettled();
    await page.settle();
  };
  const trigger = page.get("#trigger");
  trigger.focus();
  const modal = () => {
    const open = openModals().at(-1);
    if (!open) {
      throw new Error("No dialog is open.");
    }
    return open;
  };
  const find = (selector: string) => modal().querySelector<HTMLElement>(selector);
  const get = (selector: string) => {
    const element = find(selector);
    if (!element) {
      throw new Error(`Nothing matches ${selector} in the dialog.`);
    }
    return element;
  };
  return {
    page,
    dialogs: TestBed.inject(DialogService),
    trigger,
    settle,
    isOpen: () => openModals().length > 0,
    find,
    get,
    /** A Carbon or native button of the dialog, by its text. */
    button(text: string) {
      const found = [...modal().querySelectorAll<HTMLElement>("cds-button, button")].find(
        (candidate) => candidate.textContent?.trim() === text,
      );
      if (!found) {
        throw new Error(`There is no button "${text}".`);
      }
      return found as HTMLElement & { disabled: boolean };
    },
    async click(target: string | HTMLElement) {
      (typeof target === "string" ? get(target) : target).click();
      await settle();
    },
  };
}
