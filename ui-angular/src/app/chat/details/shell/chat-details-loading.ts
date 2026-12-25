import { ChangeDetectionStrategy, Component } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { PanelLoadingSkeleton } from "../../../shared/panel/loading-skeleton";
import { useDetailsStyles } from "./details-styles";

@Component({
  selector: "app-chat-details-loading",
  imports: [PanelLoadingSkeleton, TranslatePipe],
  template: `
    <app-panel-loading-skeleton compact variant="file-list" [label]="'common.loading' | t" />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetailsLoading {}

/** One line in place of the first sections, which nobody knows yet. */
@Component({
  selector: "app-chat-details-desktop-loading",
  template: `
    <span class="skeleton" aria-hidden="true"></span>
    <span class="skeleton" aria-hidden="true"></span>
  `,
  host: {
    class: "chat-details-desktop-loading",
    role: "status",
    "aria-busy": "true",
    "[attr.aria-label]": "label()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetailsDesktopLoading {
  protected readonly label = () => t("common.loading");

  constructor() {
    useDetailsStyles();
  }
}
