import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  untracked,
} from "@angular/core";
import { i18n } from "@ui/i18n/index.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { fillDocument, type LoadImage, renderDocument } from "./render-document";

export type { LoadImage };

/**
 * Text of a fetched page, which is untrusted: see `fillDocument()`.
 *
 *     <div [appReaderMarkdown]="detail.body" [base]="detail.url" [loadImage]="images.load"></div>
 */
@Component({
  selector: "div[appReaderMarkdown]",
  template: "",
  host: { class: "lr-markdown" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReaderMarkdown {
  readonly body = input.required<string>({ alias: "appReaderMarkdown" });
  /** The address of the document, which the links in it start from. */
  readonly base = input.required<string>();
  readonly loadImage = input<LoadImage>();

  private readonly source = computed(
    () => ({
      body: this.body(),
      html: renderDocument(this.body()),
      base: this.base(),
      loadImage: this.loadImage(),
      image: t("linkReader.image"),
      locale: i18n.getLocale(),
    }),
    {
      equal: (previous, next) =>
        previous.body === next.body &&
        previous.html === next.html &&
        previous.base === next.base &&
        previous.loadImage === next.loadImage &&
        previous.image === next.image &&
        previous.locale === next.locale,
    },
  );

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterRenderEffect({
      write: (onCleanup) => {
        const { html, base, loadImage } = this.source();
        onCleanup(untracked(() => fillDocument(element, { html, base, loadImage })));
      },
    });
  }
}
