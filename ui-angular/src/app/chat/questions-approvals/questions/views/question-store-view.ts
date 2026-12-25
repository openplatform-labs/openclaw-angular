import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  output,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { QuestionStoreView } from "../panel/question-store";

/** Who asks for a value, where it is stored, what it replaces and which hosts may receive it. */
@Component({
  selector: "app-question-store",
  template: `
    @let store = view();
    <div class="chat-question-panel__store">
      <div class="chat-question-panel__store-requester">{{ store.requester }}</div>
      <div class="chat-question-panel__store-entry">{{ store.entry }}</div>
      @if (store.reason) {
        <div class="chat-question-panel__store-reason">{{ store.reason }}</div>
      }
      @if (store.replacement) {
        <div class="chat-question-panel__store-replacement">{{ store.replacement }}</div>
      }
      @if (store.hosts; as hosts) {
        <label class="chat-question-panel__store-hosts">
          <span>{{ hosts.label }}</span>
          <input
            #hostsField
            type="text"
            autocomplete="off"
            class="chat-question-panel__other chat-question-panel__hosts"
            [placeholder]="hosts.placeholder"
            [value]="hosts.value"
            [disabled]="disabled()"
            (input)="hostsInput.emit(hostsField.value)"
          />
        </label>
      }
    </div>
  `,
  styleUrl: "./styles/question-field.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuestionStore {
  readonly view = input.required<QuestionStoreView>();
  readonly disabled = input(false);
  readonly hostsInput = output<string>();

  private readonly hostsRef = viewChild<ElementRef<HTMLInputElement>>("hostsField");
  readonly field = computed(() => this.hostsRef()?.nativeElement);
}
