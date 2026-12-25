import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { Button } from "../../../../shared/ui/button";
import { ChatImportBoundary } from "../../../tools/cards/chat-import-boundary";
import type { QuestionResource, QuestionResourceView } from "../panel/question-resource";
import { QUESTION_RESOURCE_VIEW } from "./question-resource-preview";

/** Files, folders and views of a plugin as the answer to a question. */
@Component({
  selector: "openclaw-chat-question-resource",
  imports: [Button, ChatImportBoundary, TranslatePipe],
  template: `
    @let state = view();
    <div class="chat-question-panel__resource-actions">
      @for (preview of state.previews; track preview.index) {
        <button
          appButton
          type="button"
          kind="tertiary"
          [disabled]="state.disabled"
          (click)="resource().showPreview(preview.index)"
        >
          {{ preview.label }}
        </button>
      }
      @if (state.upload; as upload) {
        <label class="chat-native-field">
          <span>{{ upload.label }}</span>
          <input
            #files
            type="file"
            [attr.aria-label]="upload.label"
            [multiple]="upload.multiple"
            [attr.accept]="upload.accept"
            [attr.webkitdirectory]="upload.directory ? '' : null"
            [disabled]="state.disabled"
            (change)="chosen(files)"
          />
        </label>
      }
      @for (entry of state.uploaded; track entry.uri) {
        <div class="chat-question-panel__selected-resource">
          <span [title]="entry.name">{{ entry.name }}</span>
          <button
            appButton
            type="button"
            kind="ghost"
            [attr.aria-label]="'common.multiSelect.remove' | t: { value: entry.name }"
            [disabled]="state.disabled"
            (click)="resource().remove(entry.uri)"
          >
            {{ state.removeLabel }}
          </button>
        </div>
      }
      @if (state.status) {
        <div role="status">{{ state.status }}</div>
      }
      @if (state.error) {
        <div class="chat-question-panel__resource-error" role="alert">{{ state.error }}</div>
      }
      @if (state.preview; as preview) {
        @if (preview.kind === "contents") {
          @for (image of preview.images; track $index) {
            <img
              class="chat-question-panel__resource-image"
              [src]="image"
              [alt]="state.previewLabel"
            />
          }
          @if (preview.text) {
            <pre class="chat-question-panel__resource-preview" tabindex="0">{{ preview.text }}</pre>
          }
        } @else if (resourceView) {
          @for (id of [preview.viewId]; track id) {
            <app-chat-import-boundary
              inline
              [source]="resourceView"
              [subtitle]="state.previewLabel"
              [inputs]="{ sessionKey: preview.sessionKey, viewId: id }"
            />
          }
        } @else {
          <div class="chat-question-panel__resource-error" role="alert">
            {{ "lazyView.errorTitle" | t }}: {{ state.previewLabel }}
          </div>
        }
      }
    </div>
  `,
  styleUrls: ["./styles/native-field.css", "./styles/question-resource.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatQuestionResource {
  readonly view = input.required<QuestionResourceView>();
  readonly resource = input.required<QuestionResource>();
  protected readonly resourceView = inject(QUESTION_RESOURCE_VIEW);

  protected chosen(field: HTMLInputElement): void {
    const files = [...(field.files ?? [])];
    // So that the same file can be chosen again.
    field.value = "";
    void this.resource().upload(files);
  }
}
