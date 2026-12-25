import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { createIntersectionObserver } from "../../../core/adapters/observers";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";

export type SectionState = "idle" | "loading" | "error";

/**
 * The files or the comments of a document, which may arrive after the rest. Files are only asked
 * for when the user comes near them.
 *
 *     <section appReaderSection="files" [count]="…" [state]="…" (load)="…">…</section>
 */
@Component({
  selector: "section[appReaderSection]",
  imports: [Button, InlineAlert, TranslatePipe],
  templateUrl: "./reader-section.html",
  host: {
    tabindex: "-1",
    "[class]": "kind() === 'files' ? 'lr-files' : 'lr-comments'",
    "[attr.id]": "kind() === 'files' ? 'files' : null",
    "[attr.data-reader-section]": "kind()",
    "[attr.aria-label]": "label()",
    "[attr.aria-busy]": "!loaded() && state() === 'loading'",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReaderSection {
  readonly kind = input.required<"files" | "comments">({ alias: "appReaderSection" });
  /** How many are here. Undefined before the section has arrived. */
  readonly count = input<number>();
  readonly total = input<number>();
  readonly truncated = input(false);
  /** Undefined when nothing is to be loaded. */
  readonly state = input<SectionState>();
  readonly load = output();

  protected readonly loaded = computed(() => this.count() !== undefined);
  protected readonly label = computed(() =>
    t(this.kind() === "files" ? "linkReader.files" : "linkReader.discussion"),
  );
  protected readonly counted = computed(() => {
    const count = this.count();
    const total = this.total();
    return count !== undefined && total !== undefined && total !== count
      ? `${count} / ${total}`
      : (count ?? total);
  });
  protected readonly placeholders = computed(() =>
    Array.from({
      length: this.kind() === "files" ? Math.min(this.total() || 3, 30) : 2,
    }),
  );

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    createIntersectionObserver(
      () => (this.kind() === "files" && !this.loaded() && this.state() === "idle" ? [element] : []),
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          this.load.emit();
        }
      },
      { rootMargin: "120px" },
    );
  }
}
