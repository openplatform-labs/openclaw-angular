import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { TextOverflowDirective } from "../../../shared/ui/scroll-state";
import { useSessionDiffStyles } from "./session-diff-styles";

/** The name of a file. When it does not fit, the start fades out and the extension stays. */
@Component({
  selector: "app-review-filename",
  imports: [TextOverflowDirective],
  template: `<span appTextOverflow class="session-diff__basename"
      ><bdi>{{ parts().stem }}</bdi></span
    >
    @if (parts().extension; as extension) {
      <span class="session-diff__extension">{{ extension }}</span>
    }`,
  host: { class: "session-diff__filename-label" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReviewFilename {
  readonly name = input.required<string>();

  protected readonly parts = computed(() => {
    const name = this.name();
    const compound = /\.(?:d\.ts|tar\.gz)$/i.exec(name);
    const end = compound ? compound.index : Math.max(0, name.lastIndexOf("."));
    return end > 0
      ? { stem: name.slice(0, end), extension: name.slice(end) }
      : { stem: name, extension: "" };
  });

  constructor() {
    useSessionDiffStyles();
  }
}
