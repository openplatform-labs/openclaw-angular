import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { linkReaderAuthorHref, safePreviewImage } from "@ui/components/link-reader-response.ts";
import { buildExternalLinkRel, EXTERNAL_LINK_TARGET } from "@ui/lib/external-link.ts";
import { formatRelativeTimestamp } from "@ui/lib/reactive/format.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CardImage } from "./card-image";
import { CoAuthors } from "./co-authors";
import type { LinkPreview } from "./item-card";

@Component({
  selector: "app-link-item-card-preview",
  imports: [CardImage, CoAuthors, NgTemplateOutlet, TranslatePipe],
  templateUrl: "./item-card-preview.html",
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ItemCardPreview {
  readonly preview = input.required<LinkPreview>();
  readonly cached = input(false);
  readonly error = input<string>();

  protected readonly linkTarget = EXTERNAL_LINK_TARGET;
  protected readonly linkRel = buildExternalLinkRel();
  protected readonly timestamp = computed(
    () => this.preview().badge?.timestamp ?? this.preview().createdAt,
  );
  protected readonly imageUrl = computed(() => safePreviewImage(this.preview().imageUrl));
  protected readonly authorHref = computed(() =>
    linkReaderAuthorHref(this.preview().authorUrl, this.preview().href),
  );

  protected relative(timestamp: string): string {
    return formatRelativeTimestamp(Date.parse(timestamp));
  }
}
