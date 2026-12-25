import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  output,
  viewChild,
} from "@angular/core";
import close from "@carbon/icons/es/close/16.js";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { flag } from "../../shared/carbon/carbon-element";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { IconButton } from "../../shared/ui/icon-button";
import { iconFor } from "../../shared/ui/icons";
import type { TerminalComposerView } from "./view-model";

/** The input field below an embedded terminal, with the files that go along with the next line. */
@Component({
  selector: "app-terminal-composer",
  imports: [IconButton, IconDirective, TranslatePipe],
  template: `
    @if (composer().attachments.length > 0) {
      <div class="tp-attachments">
        @for (attachment of composer().attachments; track $index) {
          <span class="tp-attachment">
            <svg [appIcon]="icons.attach"></svg>
            <span [title]="attachment.name">{{ attachment.name }}</span>
            <button
              appIconButton
              class="tp-attachment__remove"
              [icon]="icons.remove"
              [size]="mobile() ? 36 : 28"
              [label]="attachment.removeLabel"
              [tooltip]="false"
              (click)="remove($index)"
            ></button>
          </span>
        }
      </div>
    }
    <form class="tp-composer" (submit)="submit($event)">
      <span class="tp-composer__prompt" aria-hidden="true">›</span>
      <input
        #field
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        [attr.aria-label]="'terminal.inputLabel' | t"
        (input)="draft.emit(field.value)"
        (keydown)="sendOnEnter($event)"
        (paste)="pasteFiles.emit($event)"
      />
      @if (composer().attach) {
        <button
          appIconButton
          class="tp-composer__attach tp-upload"
          [icon]="icons.attach"
          [size]="28"
          [label]="'terminal.addFiles' | t"
          [tooltip]="'terminal.addFilesLabel' | t"
          [disabled]="composer().attachDisabled"
          (click)="attach.emit()"
        ></button>
      }
      <button
        appIconButton
        type="submit"
        class="tp-composer__submit"
        [icon]="icons.send"
        [size]="36"
        [label]="'terminal.sendInput' | t"
        [disabled]="composer().sendDisabled"
      ></button>
    </form>
  `,
  styles: `
    :host {
      display: block;
      flex: none;
      min-width: 0;
    }

    .tp-composer {
      display: flex;
      gap: 8px;
      align-items: center;
      min-height: 44px;
      margin: 8px 14px 14px;
      padding-inline: 8px 4px;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: var(--bg-elevated);

      &:focus-within {
        border-color: var(--cds-focus);
      }
    }

    .tp-composer__prompt {
      color: var(--muted);
      font-size: 20px;
      line-height: 1;
    }

    input {
      flex: 1;
      min-width: 0;
      height: 42px;
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--text);
      font: 14px var(--mono);

      /* The frame of the whole field shows the focus. */
      &:focus-visible {
        outline: none;
      }
    }

    .tp-composer:has(input:focus-visible) {
      outline: 1px solid var(--cds-focus);
    }

    button {
      --icon-button-glyph: 18px;
    }

    .tp-composer__submit {
      --icon-button-color: var(--text);
      --icon-button-radius: var(--radius-md);
    }

    .tp-attachments {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      max-height: 110px;
      padding: 8px 14px 0;
      overflow: auto;
    }

    .tp-attachment {
      display: flex;
      gap: 6px;
      align-items: center;
      max-width: 100%;
      padding-inline-start: 8px;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      color: var(--text);
      font-size: var(--control-ui-text-sm);

      > svg {
        flex: none;
        width: 14px;
        height: 14px;
      }

      > span {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
    }

    .tp-attachment__remove {
      --icon-button-glyph: 14px;
    }

    /* A smaller text makes iOS zoom into the page. */
    :host(.is-mobile) input {
      font-size: 16px;
    }

    @media (forced-colors: active) {
      .tp-composer:has(input:focus-visible) {
        outline: 2px solid Highlight;
      }
    }
  `,
  host: { "[class.is-mobile]": "mobile()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TerminalComposer {
  readonly composer = input.required<TerminalComposerView>();
  readonly mobile = input(false, { transform: flag });

  readonly draft = output<string>();
  readonly send = output();
  /** Asks for the file dialog. */
  readonly attach = output();
  readonly removeAttachment = output<number>();
  /** The owner looks for files in it. */
  readonly pasteFiles = output<ClipboardEvent>();

  protected readonly icons = {
    attach: iconFor("paperclip"),
    remove: close,
    send: iconFor("arrowUp"),
  };
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>("field");

  constructor() {
    // Compared with the field itself: a line can be typed and sent between two renderings.
    afterRenderEffect(() => {
      const { draft } = this.composer();
      const field = this.field().nativeElement;
      if (field.value !== draft) {
        field.value = draft;
      }
    });
  }

  protected remove(index: number): void {
    // The next file takes the place of the removed one, and its button keeps the focus.
    if (index === this.composer().attachments.length - 1) {
      this.field().nativeElement.focus();
    }
    this.removeAttachment.emit(index);
  }

  /** The browser submits nothing while the button is off, and it goes on with the next rendering. */
  protected sendOnEnter(event: KeyboardEvent): void {
    if (event.key === "Enter" && !event.isComposing && event.keyCode !== 229) {
      this.submit(event);
    }
  }

  protected submit(event: Event): void {
    event.preventDefault();
    this.send.emit();
  }
}
