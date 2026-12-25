import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { ProviderIcon } from "../../../shared/model/provider-icon";
import { noticeChangeParts, type NoticeChange } from "./notice-model";

/** "Model changed from … to …" with the icon and the name of both models. */
@Component({
  selector: "app-model-change-label",
  imports: [ProviderIcon],
  template: `
    <ng-container>{{ parts().start }}</ng-container>
    @for (part of parts().models; track $index) {
      <span class="chat-divider__model" [attr.title]="part.model.value">
        @if (part.prefix) {
          <span class="chat-divider__model-affix">{{ part.prefix }}</span>
        }
        @if (part.model.provider) {
          <app-provider-icon
            class="chat-divider__icon"
            [provider]="part.model.provider"
            [presentation]="part.model.entry"
            [family]="part.model.family"
            [size]="13"
          />
        }
        <bdi>{{ part.model.name }}</bdi>
        @if (part.suffix) {
          <span class="chat-divider__model-affix">{{ part.suffix }}</span>
        }
      </span>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ModelChangeLabel {
  readonly change = input.required<NoticeChange>();
  protected readonly parts = computed(() => noticeChangeParts(this.change()));
}
