import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { formatTimeMs } from "@ui/lib/format.ts";
import { i18nRevision } from "@ui/lib/reactive/i18n.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { NoticeBody } from "./notice-body";
import type { NoticeItem } from "./notice-types";

/** A notice whose text opens on request. */
@Component({
  selector: "app-inline-notice",
  imports: [IconDirective, NoticeBody],
  template: `
    @let notice = item();
    <details
      class="chat-notice-inline"
      [attr.data-chat-row-key]="notice.key"
      [attr.data-ts]="notice.timestamp"
    >
      <summary>
        <span class="chat-notice-inline__icon" aria-hidden="true"
          ><svg [appIcon]="icon()"></svg
        ></span>
        <span class="chat-notice-inline__label">{{ notice.label }}</span>
        @if (time()) {
          <span class="chat-notice-inline__time">{{ time() }}</span>
        }
        <span class="chat-notice-inline__chevron" aria-hidden="true"
          ><svg [appIcon]="chevron"></svg
        ></span>
      </summary>
      <app-notice-body [text]="notice.text" />
    </details>
  `,
  styleUrl: "./styles/notice.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InlineNotice {
  readonly item = input.required<NoticeItem>();

  protected readonly chevron = iconFor("chevronRight");
  protected readonly icon = computed(() => iconFor(this.item().icon ?? "cpu"));
  protected readonly time = computed(() => {
    i18nRevision();
    const item = this.item();
    return item.showTimestamp ? formatTimeMs(item.timestamp) : undefined;
  });
}
