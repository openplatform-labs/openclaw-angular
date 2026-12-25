import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  input,
  output,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import {
  clearCompositionEnd,
  isComposingKeyboardEvent,
  recordCompositionEnd,
} from "@ui/lib/ime.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";

registerEnglishCatalog(registerChatSessionEnglish);

/**
 * The name of a session while it is edited. Enter and leaving the field save it, Escape does not:
 *
 *     <app-session-rename-input [renameValue]="value()" (renameInput)="value.set($event)"
 *       (commitRename)="save()" (cancelRename)="stop()" />
 *
 * Source: SessionRenameInput in ui/src/pages/chat/components/chat-pane-header-identity.tsx.
 */
@Component({
  selector: "app-session-rename-input",
  imports: [TranslatePipe],
  template: `
    <input
      #field
      class="chat-pane__session-title-input"
      [class]="inputClass()"
      [value]="renameValue()"
      [readOnly]="renameBusy()"
      [attr.aria-busy]="renameBusy() ? 'true' : null"
      [attr.aria-label]="'chat.sessionHeader.renameInputAria' | t"
      [placeholder]="'chat.sessionHeader.renameInputPlaceholder' | t"
      (input)="renameInput.emit(field.value)"
      (compositionend)="composed($event)"
      (keyup)="released($event)"
      (keydown)="keydown($event)"
      (blur)="left($event)"
    />
  `,
  styleUrl: "./styles/session-rename-input.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionRenameInput {
  readonly renameValue = input.required<string>();
  /** Why the name cannot be saved now. */
  readonly renameDisabledReason = input<string>();
  readonly renameBusy = input(false, { transform: booleanAttribute });
  readonly inputClass = input("");
  readonly renameInput = output<string>();
  readonly commitRename = output();
  readonly cancelRename = output();

  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>("field");
  protected readonly composed = recordCompositionEnd;
  protected readonly released = clearCompositionEnd;

  constructor() {
    afterNextRender(() => {
      const field = this.field().nativeElement;
      field.focus();
      field.select();
    });
  }

  protected keydown(event: KeyboardEvent): void {
    if (isComposingKeyboardEvent(event)) {
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      this.commit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      this.cancelRename.emit();
    }
  }

  protected left(event: FocusEvent): void {
    clearCompositionEnd(event);
    this.commit();
  }

  private commit(): void {
    if (!this.renameDisabledReason()) {
      this.commitRename.emit();
    }
  }
}
