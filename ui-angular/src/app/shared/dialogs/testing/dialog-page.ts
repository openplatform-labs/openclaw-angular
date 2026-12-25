import { Component } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { vi } from "vitest";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { SecretRevealService } from "../../../core/dialogs/secret-reveal.service";
import { DialogHost, SecretRevealHost } from "../dialog-host";
import type { installDialogDom } from "./dialog-dom";

@Component({
  imports: [DialogHost, SecretRevealHost],
  template: `
    <button id="trigger">Open</button>
    <openclaw-dialog-host />
    <openclaw-secret-reveal-host />
  `,
})
class DialogPage {}

/** A page with a focused button and the dialog hosts, as in the app. */
export async function renderDialogPage(dom: ReturnType<typeof installDialogDom>) {
  const fixture = TestBed.createComponent(DialogPage);
  document.body.append(fixture.nativeElement);
  const settle = async () => {
    // Once for a view that loads, and once for the Carbon elements in it.
    for (let round = 0; round < 2; round += 1) {
      await fixture.whenStable();
      await vi.dynamicImportSettled();
      await fixture.whenStable();
      await dom.completeFrames();
    }
  };
  await settle();
  const trigger = document.getElementById("trigger")!;
  trigger.focus();
  return {
    trigger,
    settle,
    dialogs: TestBed.inject(DialogService),
    secrets: TestBed.inject(SecretRevealService),
  };
}
