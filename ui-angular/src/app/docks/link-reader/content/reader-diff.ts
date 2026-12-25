import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { ReaderScrollPort } from "../scroll-ports";

type DiffRow = {
  readonly kind: "add" | "delete" | "hunk" | "context";
  readonly text: string;
  readonly line?: number;
};

export function diffRows(patch: string): DiffRow[] {
  let oldLine: number | undefined;
  let newLine: number | undefined;
  const lines = patch.split("\n");
  if (lines.at(-1) === "") {
    lines.pop();
  }
  return lines.map((text) => {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/u.exec(text);
    if (hunk) {
      oldLine = Number(hunk[1]);
      newLine = Number(hunk[2]);
      return { kind: "hunk", text };
    }
    if (text.startsWith("+")) {
      return { kind: "add", text, line: newLine === undefined ? undefined : newLine++ };
    }
    if (text.startsWith("-")) {
      return { kind: "delete", text, line: oldLine === undefined ? undefined : oldLine++ };
    }
    if (text.startsWith("\\") || newLine === undefined || oldLine === undefined) {
      return { kind: "context", text };
    }
    oldLine++;
    return { kind: "context", text, line: newLine++ };
  });
}

/** `<pre [appReaderDiff]="patch" [filename]="path"></pre>` */
@Component({
  selector: "pre[appReaderDiff]",
  template: `<code>
    @for (row of rows(); track $index) {
      <span [class]="'lr-diff-line lr-diff-line--' + row.kind" [attr.data-line]="row.line">{{
        row.text
      }}</span>
    }
  </code>`,
  hostDirectives: [ReaderScrollPort],
  host: {
    class: "lr-diff",
    role: "group",
    tabindex: "0",
    "[attr.aria-label]": "label()",
    "[style.--lr-diff-gutter]": "gutter()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReaderDiff {
  readonly patch = input.required<string>({ alias: "appReaderDiff" });
  readonly filename = input.required<string>();

  protected readonly rows = computed(() => diffRows(this.patch()));
  protected readonly gutter = computed(() => {
    const last = this.rows().reduce((line, row) => Math.max(line, row.line ?? 0), 0);
    return `${String(last).length}ch`;
  });
  protected readonly label = computed(() =>
    t("linkReader.diffLabel", { filename: this.filename() }),
  );
}
