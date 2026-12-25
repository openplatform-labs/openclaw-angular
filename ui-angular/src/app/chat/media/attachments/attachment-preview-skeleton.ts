import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from "@angular/core";
import { I18nService } from "../../../core/i18n/i18n.service";

/** Three lines while a preview loads. They appear after a moment, so that a quick one shows none. */
@Component({
  selector: "app-attachment-preview-skeleton",
  template: `
    <div class="skeleton skeleton-line" aria-hidden="true"></div>
    <div class="skeleton skeleton-line skeleton-line--long" aria-hidden="true"></div>
    <div class="skeleton skeleton-line skeleton-line--medium" aria-hidden="true"></div>
  `,
  host: {
    class: "sidebar-attachment-preview__loading",
    role: "status",
    "[attr.aria-label]": "label()",
  },
  styleUrl: "./styles/attachment-preview-skeleton.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AttachmentPreviewSkeleton {
  private readonly i18n = inject(I18nService);
  protected readonly label = computed(() => this.i18n.t("common.loading"));
}
