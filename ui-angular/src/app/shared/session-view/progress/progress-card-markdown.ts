import {
  afterNextRender,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  signal,
} from "@angular/core";
import { truncateUtf16Safe } from "@openclaw/normalization-core/utf16-slice";
import { toSanitizedMarkdownHtml } from "@ui/components/markdown.ts";
import { removeProgressBars } from "@ui/components/session-progress-card.ts";
import { cancelLayout, scheduleLayout } from "@ui/lib/layout-frame.ts";
import { markdownContentHtml } from "@ui/lib/markdown-content.ts";
import { observeFontLoading } from "@ui/lib/reactive/font-loading.ts";
import { i18nRevision } from "@ui/lib/reactive/i18n.ts";
import { observeResize } from "@ui/lib/reactive/observers.ts";
import { createMarkdownRef } from "../../content/markdown-dom-ref";

/**
 * The note of a progress card. Leave the element out without text. Its styles come with
 * `<app-markdown-styles />` and `<app-session-progress-styles />` in the view around it.
 */
@Component({
  selector: "app-progress-card-markdown",
  template: "",
  host: {
    class: "session-progress-card__markdown sidebar-markdown",
    "[style.display]": "'block'",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgressCardMarkdown {
  readonly markdown = input.required<string>();
  readonly omitProgress = input(false, { transform: booleanAttribute });
  /** Cuts the text, with "…" at its end, where it would need more lines. */
  readonly previewLines = input<number>();

  constructor() {
    const container = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const layout = signal(0);
    const measure = () => layout.update((revision) => revision + 1);

    const content = computed(() => {
      i18nRevision();
      const html = toSanitizedMarkdownHtml(this.markdown(), {
        progressBars: true,
        ...(this.previewLines() ? { codeBlockChrome: "none" as const } : {}),
      });
      return this.omitProgress() ? removeProgressBars(html) : html;
    });
    createMarkdownRef(() => {
      layout();
      const lines = this.previewLines();
      return {
        content: content(),
        prepareContent: lines
          ? (value) =>
              container.clientWidth
                ? fitMarkdownPreview(markdownContentHtml(value), container, lines)
                : ""
          : undefined,
      };
    })(container);

    effect((onCleanup) => {
      if (!this.previewLines()) {
        return;
      }
      const key = {};
      const schedule = () => scheduleLayout(key, () => measure);
      const stopResize = observeResize([container], schedule);
      const stopFonts = observeFontLoading(document.fonts, schedule);
      onCleanup(() => {
        stopResize();
        stopFonts();
        cancelLayout(key);
      });
    });
    // The first pass has no width yet.
    afterNextRender(() => {
      if (this.previewLines()) {
        measure();
      }
    });
  }
}

function fitMarkdownPreview(html: string, container: HTMLElement, lines: number): string {
  const source = document.createElement("template");
  source.innerHTML = html;
  const probe = document.createElement("div");
  probe.className = container.className;
  probe.inert = true;
  Object.assign(probe.style, {
    position: "absolute",
    visibility: "hidden",
    width: `${container.getBoundingClientRect().width}px`,
  });
  container.after(probe);
  try {
    const limit = Number.parseFloat(getComputedStyle(container).lineHeight) * lines;
    const fits = () =>
      probe.getBoundingClientRect().height <= limit &&
      [probe, ...probe.getElementsByTagName("*")].every(
        (element) =>
          element.scrollWidth <= element.clientWidth &&
          element.scrollHeight <= element.clientHeight,
      );
    probe.append(source.content.cloneNode(true));
    if (fits()) {
      return html;
    }
    const texts: Text[] = [];
    const walker = document.createTreeWalker(source.content, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node instanceof Text) {
        texts.push(node);
      }
    }
    const range = document.createRange();
    range.setStart(source.content, 0);
    const prefix = (length: number) => {
      range.setEnd(source.content, 0);
      let remaining = length;
      if (remaining > 0) {
        for (const text of texts) {
          if (remaining <= text.length) {
            range.setEnd(text, truncateUtf16Safe(text.data, remaining).length);
            break;
          }
          remaining -= text.length;
        }
      }
      const fragment = range.cloneContents();
      let tail: Node = fragment;
      while (tail.lastChild) {
        tail = tail.lastChild;
      }
      if (tail instanceof Text) {
        tail.data = `${tail.data.trimEnd()}…`;
      } else {
        fragment.append("…");
      }
      probe.replaceChildren(fragment);
    };
    let low = 0;
    let high = texts.reduce((total, text) => total + text.length, 0);
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      prefix(middle);
      if (fits()) {
        low = middle;
      } else {
        high = middle - 1;
      }
    }
    prefix(low);
    return probe.innerHTML;
  } finally {
    probe.remove();
  }
}
