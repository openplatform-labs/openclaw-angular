import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { Kbd } from "../../../../shared/ui/kbd";
import { RadioMark } from "../../../../shared/ui/radio-mark";
import type { QuestionOptionsView } from "../panel/question-options";

/** The answers to choose from, each with its number key. The panel around them handles the keys. */
@Component({
  selector: "app-question-options",
  imports: [Kbd, RadioMark],
  template: `
    @let options = view();
    <div
      class="chat-question-panel__options"
      [attr.role]="options.role"
      [attr.aria-label]="options.label"
    >
      @for (option of options.rows; track option.value) {
        <button
          type="button"
          class="chat-question-panel__option"
          [class.chat-question-panel__option--selected]="option.selected"
          [attr.role]="options.optionRole"
          [attr.aria-checked]="option.checked"
          [attr.aria-label]="option.removeLabel"
          [attr.tabindex]="option.tabIndex"
          [attr.data-option-index]="option.index"
          [attr.data-shortcut]="option.shortcut"
          [disabled]="disabled()"
          (click)="choose.emit(option.value)"
        >
          @if (options.optionRole === "radio") {
            <app-radio-mark [checked]="option.selected" [disabled]="disabled()" />
          } @else {
            <span class="chat-question-panel__option-marker" aria-hidden="true">{{
              options.optionRole === "button" ? "−" : option.selected ? "✓" : ""
            }}</span>
          }
          @if (options.thumbnails) {
            <span class="chat-question-panel__thumbnail" aria-hidden="true">
              @if (option.image) {
                <img alt="" loading="lazy" referrerpolicy="no-referrer" [src]="option.image" />
              } @else {
                <span>◇</span>
              }
            </span>
          }
          <span class="chat-question-panel__option-copy">
            <strong class="chat-question-panel__option-label">{{ option.label }}</strong>
            @if (option.description) {
              <small>{{ option.description }}</small>
            }
          </span>
          @if (option.shortcut) {
            <kbd [appKbd]="option.shortcut"></kbd>
          }
        </button>
        @if (option.externalImage; as image) {
          <a
            class="chat-question-panel__external-image"
            target="_blank"
            rel="noreferrer noopener"
            [href]="image.url"
            >{{ image.label }}</a
          >
        }
      }
    </div>
  `,
  styleUrl: "./styles/question-options.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuestionOptions {
  readonly view = input.required<QuestionOptionsView>();
  readonly disabled = input(false);
  readonly choose = output<string>();
}
