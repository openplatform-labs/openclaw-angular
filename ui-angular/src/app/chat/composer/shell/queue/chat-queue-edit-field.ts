import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  input,
  untracked,
  viewChild,
} from "@angular/core";
import { updateHumanMentions, type HumanMentionInput } from "@ui/lib/chat/human-mentions.ts";
import { focusComposerInput, selectComposerInput } from "@ui/lib/composer-input.ts";
import { clearCompositionEnd, recordCompositionEnd } from "@ui/lib/ime.ts";
import type { ChatComposerProps } from "@ui/pages/chat/components/chat-composer-types.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { handleQueueEditKeydown } from "../../editor";

export type QueuedEdit = NonNullable<ChatComposerProps["queuedEdit"]>;

function fit(textarea: HTMLTextAreaElement): void {
  textarea.style.height = "auto";
  const maximum = Number.parseFloat(getComputedStyle(textarea).maxHeight) || 101;
  textarea.style.height = `${Math.min(textarea.scrollHeight, maximum)}px`;
  textarea.style.overflowY = textarea.scrollHeight > maximum ? "auto" : "hidden";
}

/** The field in place of the text of a queued message. It takes the focus when it appears. */
@Component({
  selector: "app-chat-queue-edit-field",
  imports: [TranslatePipe],
  template: `<textarea
    #field
    class="chat-queue__edit-input"
    enterkeyhint="enter"
    rows="1"
    [attr.aria-label]="'chat.queue.editQueuedMessage' | t"
    (beforeinput)="beforeInput($event)"
    (input)="changed()"
    (keydown)="keydown($event)"
    (compositionend)="compositionEnd($event)"
    (keyup)="compositionOver($event)"
    (blur)="compositionOver($event)"
  ></textarea>`,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatQueueEditField {
  readonly edit = input.required<QueuedEdit>();
  /** The queued text, until something was typed. */
  readonly text = input.required<string>();
  readonly sendShortcut = input<ChatComposerProps["sendShortcut"]>();

  private readonly field = viewChild.required<ElementRef<HTMLTextAreaElement>>("field");
  /** How the text is being changed, which says which mention was hit. */
  private pending: HumanMentionInput | undefined;

  protected readonly compositionEnd = recordCompositionEnd;
  protected readonly compositionOver = clearCompositionEnd;

  constructor() {
    effect(() => {
      const value = this.edit().editingText ?? this.text();
      const textarea = this.field().nativeElement;
      // Writing the same text again would move the caret.
      if (textarea.value !== value) {
        textarea.value = value;
        fit(textarea);
      }
    });
    afterNextRender(() => {
      const textarea = this.field().nativeElement;
      fit(textarea);
      focusComposerInput(textarea);
      selectComposerInput(textarea, textarea.value.length, textarea.value.length);
    });
  }

  removeMentions(): void {
    this.edit().onEditChange?.(this.edit().editingText ?? this.text(), []);
    focusComposerInput(this.field().nativeElement, { preventScroll: true });
  }

  protected beforeInput(event: Event): void {
    const { value, selectionStart, selectionEnd } = this.field().nativeElement;
    this.pending = {
      value,
      start: selectionStart,
      end: selectionEnd,
      inputType: event instanceof InputEvent ? event.inputType : "",
    };
  }

  protected changed(): void {
    const textarea = this.field().nativeElement;
    fit(textarea);
    const { editingText, editingMentions, onEditChange } = untracked(this.edit);
    if (editingMentions?.length) {
      onEditChange?.(
        textarea.value,
        updateHumanMentions(
          editingText ?? untracked(this.text),
          textarea.value,
          editingMentions,
          this.pending,
        ),
      );
    } else {
      onEditChange?.(textarea.value);
    }
    this.pending = undefined;
  }

  protected keydown(event: KeyboardEvent): void {
    handleQueueEditKeydown(event, this.edit(), this.sendShortcut());
  }
}
