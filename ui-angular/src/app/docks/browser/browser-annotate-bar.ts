import { ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import close from "@carbon/icons/es/close/16.js";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { Button } from "../../shared/ui/button";
import { IconButton } from "../../shared/ui/icon-button";

/** While the person draws on the page: undo, clear, stop, and send it to the chat. */
@Component({
  selector: "app-browser-annotate-bar",
  imports: [Button, IconButton, TranslatePipe],
  template: `
    <span class="bp-annotatebar__hint">{{ "browser.annotateHint" | t }}</span>
    <div>
      <button appButton type="button" kind="ghost" [disabled]="empty()" (click)="undo.emit()">
        {{ "browser.annotateUndo" | t }}
      </button>
      <button appButton type="button" kind="ghost" [disabled]="empty()" (click)="cleared.emit()">
        {{ "browser.annotateClear" | t }}
      </button>
      <button
        appIconButton
        [icon]="closeIcon"
        [label]="'browser.annotateDone' | t"
        (click)="done.emit()"
      ></button>
      <button appButton type="button" [disabled]="empty()" (click)="send.emit()">
        {{ "browser.annotateSend" | t }}
      </button>
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex: none;
      flex-wrap: wrap;
      gap: 4px 8px;
      align-items: center;
      justify-content: flex-end;
      padding: 5px 10px;
      border-bottom: 1px solid var(--border);
      background: color-mix(in srgb, var(--accent) 7%, transparent);
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
    }

    /* On its own line where the buttons leave no room for it. */
    .bp-annotatebar__hint {
      flex: 1 1 auto;
      min-width: 0;
    }

    div {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 8px;
      align-items: center;
      justify-content: flex-end;
    }
  `,
  host: { class: "bp-annotatebar" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrowserAnnotateBar {
  /** Nothing is drawn yet. */
  readonly empty = input.required<boolean>();
  readonly undo = output();
  readonly cleared = output();
  readonly done = output();
  readonly send = output();
  protected readonly closeIcon = close;
}
