import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { iconFor } from "../../../../shared/ui/icons";
import { Kbd } from "../../../../shared/ui/kbd";
import { RadioMark } from "../../../../shared/ui/radio-mark";
import type { QuestionFreeTextView } from "../panel/question-options";

let instances = 0;

/**
 * The field for an answer in own words. `createQuestionPanel` writes its value through `field`: a
 * secret must not reach an input, a signal or a binding.
 */
@Component({
  selector: "app-question-free-text",
  imports: [IconDirective, Kbd, NgTemplateOutlet, RadioMark],
  template: `
    @let text = view();
    @if (text.kind === "field") {
      <div class="chat-native-field">
        <label [for]="fieldId">{{ text.label }}</label>
        <ng-container [ngTemplateOutlet]="control" />
      </div>
    } @else {
      <div
        class="chat-question-panel__option chat-question-panel__option--other"
        [class.chat-question-panel__option--selected]="text.selected"
        [attr.data-shortcut]="text.shortcut"
      >
        @if (text.marker === "checkbox") {
          <span class="chat-question-panel__option-marker" aria-hidden="true">{{
            text.selected ? "✓" : ""
          }}</span>
        } @else {
          <app-radio-mark [checked]="text.selected" [disabled]="disabled()" />
        }
        <ng-container [ngTemplateOutlet]="control" />
        @if (text.key) {
          <kbd [appKbd]="text.key"></kbd>
        }
      </div>
    }

    <ng-template #control>
      @if (text.secret; as secret) {
        <span class="chat-question-panel__secret">
          <input
            #answer
            autocomplete="off"
            spellcheck="false"
            [id]="fieldId"
            [class.chat-native-input]="text.kind === 'field'"
            [class.chat-question-panel__other]="text.kind === 'other'"
            [type]="secret.type"
            [placeholder]="text.placeholder"
            [attr.aria-label]="text.kind === 'other' ? text.label : null"
            [disabled]="disabled()"
            (input)="answerInput.emit(answer.value)"
          />
          <button
            type="button"
            class="chat-question-panel__secret-toggle"
            [attr.aria-label]="secret.toggleLabel"
            [attr.aria-pressed]="secret.revealed"
            [disabled]="disabled()"
            (click)="toggleSecret.emit()"
          >
            <svg [appIcon]="secret.revealed ? eyeOff : eye"></svg>
          </button>
        </span>
      } @else {
        <textarea
          #answer
          rows="1"
          class="chat-question-panel__textarea"
          [id]="fieldId"
          [class.chat-native-input]="text.kind === 'field'"
          [class.chat-question-panel__other]="text.kind === 'other'"
          [placeholder]="text.placeholder"
          [attr.aria-label]="text.kind === 'other' ? text.label : null"
          [attr.aria-description]="text.hint"
          [disabled]="disabled()"
          (input)="answerInput.emit(answer.value)"
        ></textarea>
      }
    </ng-template>
  `,
  styleUrls: [
    "./styles/native-field.css",
    "./styles/question-options.css",
    "./styles/question-field.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuestionFreeText {
  readonly view = input.required<QuestionFreeTextView>();
  readonly disabled = input(false);
  readonly answerInput = output<string>();
  readonly toggleSecret = output();

  private readonly answer = viewChild<unknown, ElementRef<HTMLInputElement | HTMLTextAreaElement>>(
    "answer",
    { read: ElementRef },
  );
  readonly field = computed(() => this.answer()?.nativeElement);
  protected readonly fieldId = `question-answer-${(instances += 1)}`;
  protected readonly eye = iconFor("eye");
  protected readonly eyeOff = iconFor("eyeOff");
}
