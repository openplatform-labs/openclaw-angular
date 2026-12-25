import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { detectTextDirection, RTL_CHAR_REGEX } from "@ui/lib/text-direction.ts";

const graphemes = new Intl.Segmenter();

export type SplitText = { readonly head: string; readonly tail: string };

/** Cuts before the last `segments` parts of a path. */
export function splitTail(value: string, segments = 1): SplitText {
  let cut = value.length - 1;
  for (let index = 0; index < segments && cut > 0; index++) {
    cut = value.lastIndexOf("/", cut - 1);
  }
  return cut > 0
    ? { head: value.slice(0, cut + 1), tail: value.slice(cut + 1) }
    : { head: "", tail: value };
}

/** Cuts before the last characters. Text from right to left is not cut: it loses its end instead. */
export function splitEnd(value: string, length = 12): SplitText {
  const cut = graphemes.segment(value).containing(Math.max(0, value.length - length))?.index ?? 0;
  const tail = value.slice(cut);
  return detectTextDirection(value) === "rtl" || RTL_CHAR_REGEX.test(tail)
    ? { head: value, tail: "" }
    : { head: value.slice(0, cut), tail };
}

/**
 * Gives up the middle of a long text and keeps its end, in CSS alone. The browser hyphenates the
 * text at the edge, and the "hyphen" is the ellipsis with the tail.
 */
@Component({
  selector: "app-middle-truncated",
  template: `
    @if (rtl()) {
      <span class="head" aria-hidden="true">{{ head() }}</span>
      <span class="tail" aria-hidden="true">{{ tail() }}</span>
    } @else {
      <span class="sr-only">{{ text() }}</span>
    }
  `,
  host: {
    "[attr.dir]": 'rtl() ? "auto" : "ltr"',
    "[attr.role]": 'rtl() ? "group" : null',
    "[attr.aria-label]": "rtl() ? text() : null",
    "[attr.title]": "text()",
    "[attr.data-text]": "rtl() ? null : breakable()",
    "[style.hyphenate-character]": "rtl() ? null : hyphen()",
  },
  styles: `
    :host {
      display: flex;
      width: fit-content;
      max-width: 100%;
      height: 1lh;
      overflow: hidden;
      content-visibility: auto;
      white-space: pre;
    }

    :host([data-text])::before {
      content: attr(data-text);
      content: attr(data-text) / "";
      white-space: normal;
    }

    .head {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .tail {
      flex: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MiddleTruncated {
  readonly head = input.required<string>();
  readonly tail = input.required<string>();

  protected readonly text = computed(() => this.head() + this.tail());
  protected readonly rtl = computed(() => RTL_CHAR_REGEX.test(this.text()));
  protected readonly breakable = computed(() =>
    Array.from(
      graphemes.segment(this.text().replace(/\s/gu, "\u00a0")),
      (part) => part.segment,
    ).join("\u00ad"),
  );
  protected readonly hyphen = computed(() => `"${CSS.escape(`…${this.tail()}`)}"`);
}
