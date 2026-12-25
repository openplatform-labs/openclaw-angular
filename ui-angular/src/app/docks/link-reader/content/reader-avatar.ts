import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { safePreviewImage } from "@ui/components/link-reader-response.ts";
import { takeGraphemes } from "@ui/lib/graphemes.ts";

/** The first letter of a name, below the picture as long as that can be shown. */
@Component({
  selector: "span[appReaderAvatar]",
  template: `
    <span>{{ initial() }}</span>
    @if (source(); as src) {
      <img
        #picture
        alt=""
        decoding="async"
        crossorigin="anonymous"
        referrerpolicy="no-referrer"
        [src]="src"
        (error)="picture.remove()"
      />
    }
  `,
  host: { class: "lr-avatar", "aria-hidden": "true" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReaderAvatar {
  readonly name = input.required<string>({ alias: "appReaderAvatar" });
  readonly imageUrl = input<string>();

  protected readonly initial = computed(() => takeGraphemes(this.name(), 1).toUpperCase());
  protected readonly source = computed(() => safePreviewImage(this.imageUrl()));
}
