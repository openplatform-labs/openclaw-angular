import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { safePreviewImage } from "@ui/components/link-reader-response.ts";
import { takeGraphemes } from "@ui/lib/graphemes.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { ControlUiLinkReaderPreview } from "@openclaw-src/shared/control-ui-link-reader.js";
import { CardImage } from "./card-image";

const MAX_FACES = 3;

@Component({
  selector: "app-link-co-authors",
  imports: [CardImage],
  template: `
    @if (total()) {
      <span
        class="link-reader-hovercard__coauthors"
        role="img"
        [attr.aria-label]="label()"
        [title]="label()"
      >
        @for (face of faces(); track $index) {
          <span class="link-reader-hovercard__coauthor" aria-hidden="true">
            {{ face.initial }}
            <img appCardImage keepFallback [src]="face.imageUrl" />
          </span>
        }
        @if (hidden(); as count) {
          <span class="link-reader-hovercard__coauthors-more">+{{ count }}</span>
        }
      </span>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoAuthors {
  readonly preview = input.required<ControlUiLinkReaderPreview>();

  private readonly authors = computed(() => this.preview().coAuthors ?? []);
  protected readonly total = computed(() =>
    Math.max(this.authors().length, this.preview().coAuthorCount ?? 0),
  );
  protected readonly faces = computed(() =>
    this.authors()
      .flatMap(({ name, imageUrl: given }) => {
        const imageUrl = safePreviewImage(given);
        return imageUrl ? [{ imageUrl, initial: takeGraphemes(name, 1).toUpperCase() }] : [];
      })
      .slice(0, MAX_FACES),
  );
  protected readonly hidden = computed(() => this.total() - this.faces().length);
  protected readonly label = computed(() => {
    const unnamed = this.total() - this.authors().length;
    const names =
      this.authors()
        .map((author) => author.name)
        .join(", ") + (unnamed ? ` +${unnamed}` : "");
    return t("linkReader.coAuthors", { authors: names.trim() });
  });
}
