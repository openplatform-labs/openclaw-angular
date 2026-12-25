import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { ControlUiLinkReaderDocument } from "@openclaw-src/shared/control-ui-link-reader.js";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { documentUrl, ReaderLink } from "./document-url";
import { ReaderAvatar } from "./reader-avatar";
import { ReaderDate } from "./reader-date";
import { ReaderDiff } from "./reader-diff";
import { type LoadImage, ReaderMarkdown } from "./reader-markdown";

export type ReaderCommentData = NonNullable<ControlUiLinkReaderDocument["comments"]>[number];

/** `<article [appReaderComment]="comment" [base]="detail.url"></article>` */
@Component({
  selector: "article[appReaderComment]",
  imports: [
    IconDirective,
    InlineAlert,
    ReaderAvatar,
    ReaderDate,
    ReaderDiff,
    ReaderLink,
    ReaderMarkdown,
    TranslatePipe,
  ],
  templateUrl: "./reader-comment.html",
  host: { class: "lr-comment", "[id]": "comment().id" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReaderComment {
  readonly comment = input.required<ReaderCommentData>({ alias: "appReaderComment" });
  /** The address of the document, which the links in it start from. */
  readonly base = input.required<string>();
  readonly loadImage = input<LoadImage>();

  protected readonly chevron = iconFor("chevronRight");
  protected readonly location = computed(() => {
    const { context } = this.comment();
    return [context?.path, context?.lineLabel].filter(Boolean).join(":");
  });
  protected readonly permalink = computed(
    () => documentUrl(this.comment().url, this.base())?.href ?? null,
  );
  protected readonly reply = computed(() => {
    const value = this.comment().context?.replyUrl;
    return value ? documentUrl(value, this.base())?.href : undefined;
  });
}
