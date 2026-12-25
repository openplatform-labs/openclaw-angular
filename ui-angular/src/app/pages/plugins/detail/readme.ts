import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { MarkdownView } from "../../../shared/content-views/markdown-view";

/** The page has the one `h1`, so a title in the text becomes an `h2`. */
function lowerTitles(root: Element): void {
  for (const title of root.querySelectorAll("h1")) {
    const heading = document.createElement("h2");
    for (const { name, value } of title.attributes) {
      heading.setAttribute(name, value);
    }
    heading.append(...title.childNodes);
    title.replaceWith(heading);
  }
}

/** The README of a package. */
@Component({
  selector: "app-plugin-readme",
  imports: [MarkdownView],
  template: `<app-markdown-view variant="document" [source]="source()" />`,
  styleUrl: "./styles/readme.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "plugin-catalog-detail__readme", role: "article" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginReadme {
  readonly source = input.required<string>();

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    // The highlighter replaces the text once more when it arrives.
    const observer = new MutationObserver(() => lowerTitles(element));
    afterNextRender(() => {
      lowerTitles(element);
      observer.observe(element, { childList: true, subtree: true });
    });
    inject(DestroyRef).onDestroy(() => observer.disconnect());
  }
}
