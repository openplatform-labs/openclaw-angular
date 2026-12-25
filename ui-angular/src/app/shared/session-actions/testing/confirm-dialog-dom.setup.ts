/**
 * Draws the open confirmation of DialogService with the elements that the test helpers of ui/src
 * look for, so that the original tests answer the Angular dialogs. Test support only.
 */
import { effect, EnvironmentInjector } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { CronCompactJob } from "@ui/api/types.ts";
import { beforeEach } from "vitest";
import type { ConfirmDialogRef } from "../../../core/dialogs/dialog-ref";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { provideUiDialogs } from "../../../core/dialogs/ui-dialogs";

beforeEach(() => {
  TestBed.configureTestingModule({ providers: [provideUiDialogs()] });
  const dialogs = TestBed.inject(DialogService);
  let shown: ConfirmDialogRef | undefined;
  effect(
    () => {
      const active = dialogs.active();
      if (active?.kind === "confirm" && active !== shown) {
        shown = active;
        const modal = draw(active);
        active.onSettled(() => modal.remove());
        document.body.append(modal);
      }
    },
    { injector: TestBed.inject(EnvironmentInjector) },
  );
});

function draw(dialog: ConfirmDialogRef): HTMLElement {
  const modal = element("openclaw-modal-dialog");
  modal.append(element("h2", dialog.title), element("p", dialog.message));
  const { details } = dialog;
  if (typeof details === "string") {
    modal.append(element("div", details));
  } else if (details && "component" in details) {
    // bound-automation-cards.spec.ts draws the real cards.
    const jobs = (details.inputs?.["jobs"] ?? []) as readonly CronCompactJob[];
    for (const job of jobs) {
      modal.append(element("li", job.displayName ?? job.name, "bound-automation-cards__row"));
    }
  }
  if (dialog.skipLabel) {
    const label = element("label", dialog.skipLabel(), "exec-approval-skip");
    const skip = document.createElement("input");
    skip.type = "checkbox";
    skip.addEventListener("change", () => dialog.setSkipRequested(skip.checked));
    label.append(skip);
    modal.append(label);
  }
  const actions = element("openclaw-modal-actions");
  const button = (label: string, className: string, answer: () => void) => {
    const created = element("button", label, `btn ${className}`);
    created.addEventListener("click", answer);
    actions.append(created);
    return created;
  };
  button(dialog.cancelLabel(), "", () => dialog.cancel()).setAttribute("autofocus", "");
  if (dialog.alternativeLabel) {
    button(dialog.alternativeLabel, "", () => dialog.chooseAlternative());
  }
  button(dialog.confirmLabel, dialog.danger ? "danger" : "primary", () => dialog.confirm());
  modal.append(actions);
  return modal;
}

function element(name: string, text = "", className = ""): HTMLElement {
  const created = document.createElement(name);
  created.textContent = text;
  created.className = className;
  return created;
}
