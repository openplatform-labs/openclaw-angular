import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import { expect, it, vi } from "vitest";
import { renderView } from "../../../questions-approvals/testing/view-page";
import { SendButton } from "../actions/send-button";
import { prepareJsdomForComposer } from "../testing/composer-page";
import { ComposerField } from "./composer-field";
import { ComposerBox, ComposerFrame } from "./composer-frame";

prepareJsdomForComposer();

/** As the pages for a new session and for the custodian use it. */
@Component({
  imports: [ComposerBox, ComposerField, ComposerFrame, SendButton],
  template: `
    <app-composer-frame>
      <app-composer-box
        [inline]="inline()"
        [textarea]="field"
        (dismissInvocations)="dismissed($event)"
      >
        <app-composer-field composerEditor placeholder="What now?">
          <textarea #field rows="1" placeholder="What now?" aria-label="What now?"></textarea>
        </app-composer-field>
        <button composerInlineActions appSendButton label="Send in line" (click)="sent()"></button>
        <button composerActions appSendButton label="Send" (click)="sent()"></button>
      </app-composer-box>
    </app-composer-frame>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class OwnComposer {
  readonly inline = signal(false);
  readonly sent = vi.fn();
  readonly dismissed = vi.fn();
}

it("gives a page the frame around its own field, with or without a footer", async () => {
  const page = await renderView(OwnComposer, {});
  const box = page.get(".agent-chat__composer-shell > .agent-chat__input");
  const field = page.get<HTMLTextAreaElement>("textarea");
  expect(page.all("button").map((button) => button.getAttribute("aria-label"))).toEqual(["Send"]);
  expect(page.get(".agent-chat__composer-placeholder").textContent).toBe("What now?");
  box.click();
  expect(document.activeElement).toBe(field);

  page.view.inline.set(true);
  await page.settle();
  expect(page.query(".agent-chat__composer-footer")).toBeNull();
  expect(box.classList.contains("agent-chat__input--mobile-toolbar")).toBe(false);
  expect(page.get("textarea")).toBe(field);
  await page.click(page.button("Send in line"));
  expect(page.view.sent).toHaveBeenCalledOnce();
});

it("tells the page to close its lists", async () => {
  const page = await renderView(OwnComposer, {});
  const box = page.get(".agent-chat__input");
  for (const detail of ["escape", undefined]) {
    box.dispatchEvent(new CustomEvent("openclaw-composer-dismiss-invocations", { detail }));
  }
  expect(page.view.dismissed.mock.calls).toEqual([["escape"], ["outside"]]);
});
