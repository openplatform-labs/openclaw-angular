import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { ControlUiLinkReaderDocument } from "@openclaw-src/shared/control-ui-link-reader.js";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { ReaderDiff } from "./reader-diff";

export type ReaderFileData = NonNullable<ControlUiLinkReaderDocument["files"]>[number];

/** A changed file: `<details [appReaderFile]="file" [expanded]="…"></details>`. */
@Component({
  selector: "details[appReaderFile]",
  imports: [IconDirective, ReaderDiff, TranslatePipe],
  template: `
    @let shown = file();
    <summary>
      <span class="lr-file-chevron" aria-hidden="true"><svg [appIcon]="chevron"></svg></span>
      <span class="lr-filename" [title]="shown.path">
        <span class="lr-file-name">{{ name() }}</span>
        @if (directory()) {
          <span class="lr-file-directory">{{ directory() }}</span>
        }
      </span>
      @if (shown.status && shown.status !== "modified") {
        <span [class]="'lr-file-status lr-file-status--' + shown.status">{{ shown.status }}</span>
      }
      <span class="lr-stats">
        <span class="lr-add">+{{ shown.additions }}</span>
        <span class="lr-delete">−{{ shown.deletions }}</span>
      </span>
    </summary>
    @if (shown.previousPath; as filename) {
      <p class="lr-file-note">{{ "linkReader.renamedFrom" | t: { filename } }}</p>
    }
    @if (shown.patch; as patch) {
      <pre [appReaderDiff]="patch" [filename]="shown.path"></pre>
      @if (shown.patchTruncated) {
        <p class="lr-file-note">{{ "linkReader.patchTruncated" | t }}</p>
      }
    } @else {
      <p class="lr-file-note">{{ "linkReader.patchUnavailable" | t }}</p>
    }
  `,
  host: { class: "lr-file", "[open]": "expanded()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReaderFile {
  readonly file = input.required<ReaderFileData>({ alias: "appReaderFile" });
  /** From the start. Later the user decides. */
  readonly expanded = input(false);

  protected readonly chevron = iconFor("chevronRight");
  protected readonly name = computed(() => {
    const { path } = this.file();
    return path.slice(path.lastIndexOf("/") + 1);
  });
  protected readonly directory = computed(() =>
    this.file().path.slice(0, -this.name().length).replace(/\/$/u, ""),
  );
}
