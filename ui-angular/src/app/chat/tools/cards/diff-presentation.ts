import {
  computed,
  effect,
  inject,
  InjectionToken,
  linkedSignal,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import {
  projectDiffCodeFolds,
  type DiffCodeFold,
  type DiffSyntaxFold,
} from "@ui/lib/chat/session-diff-folds.ts";
import {
  diffLineChangeRanges,
  pairSessionDiffLines,
  type SessionSplitDiffRow,
} from "@ui/lib/chat/session-diff-split.ts";
import type { DiffFilePaths, DiffLine } from "@ui/lib/chat/tool-call-diff.ts";

export type DiffHighlightToken = { text: string; classes: string };

export type DiffSyntaxRuntime = {
  analyzeDiffSyntax(
    lines: readonly DiffLine[],
    path: string,
    oldPath?: string,
  ): Promise<{ highlighted: ReadonlyMap<DiffLine, DiffHighlightToken[]>; folds: DiffSyntaxFold[] }>;
};

/** Loads the syntax colours and the foldable regions of a diff, with the parsers of CodeMirror. */
export const DIFF_SYNTAX_RUNTIME = new InjectionToken<() => Promise<DiffSyntaxRuntime>>(
  "diff syntax runtime",
  {
    providedIn: "root",
    factory: () => () => import("@ui/pages/chat/components/chat-diff-highlight.runtime.ts"),
  },
);

/** Give getters that read signals. */
export type DiffPresentationSource = {
  /** False for a diff that is folded away: it is not analyzed. */
  readonly active?: boolean;
  readonly lines: readonly DiffLine[];
  readonly file: DiffFilePaths;
  readonly rows?: readonly SessionSplitDiffRow[];
  readonly wordDiffs?: boolean;
};

export type DiffVisibility = {
  readonly lines: readonly DiffLine[];
  readonly rows: readonly SessionSplitDiffRow[];
  readonly starts: ReadonlyMap<DiffLine, DiffCodeFold>;
  readonly placeholders: ReadonlyMap<DiffLine, DiffCodeFold>;
  readonly rowPlaceholders: ReadonlyMap<SessionSplitDiffRow, DiffCodeFold>;
};

export type DiffPresentation = {
  readonly visibility: Signal<DiffVisibility>;
  readonly closed: Signal<ReadonlySet<DiffLine>>;
  toggle(fold: DiffCodeFold): void;
  collapse(functionsOnly: boolean): void;
  expand(): void;
  /** The coloured parts of a line. Undefined for a line that is drawn as it is. */
  tokens(line: DiffLine): readonly DiffHighlightToken[] | undefined;
};

type SyntaxSource = {
  readonly lines: readonly DiffLine[];
  readonly path: string;
  readonly oldPath: string;
};

/** Folding, changed words and syntax colours of one file. Call it in an injection context. */
export function createDiffPresentation(props: DiffPresentationSource): DiffPresentation {
  const loadSyntax = inject(DIFF_SYNTAX_RUNTIME);
  const sourceLines = computed(() => props.lines);
  const closed = linkedSignal<readonly DiffLine[], ReadonlySet<DiffLine>>({
    source: sourceLines,
    computation: (lines, previous) => {
      const present = new Set(lines);
      return new Set([...(previous?.value ?? [])].filter((line) => present.has(line)));
    },
  });
  const rows = computed(() => props.rows ?? pairSessionDiffLines(props.lines));
  const changes = computed(() => (props.wordDiffs === false ? null : diffLineChangeRanges(rows())));
  const syntaxSource = computed<SyntaxSource>(
    () => ({
      lines: sourceLines(),
      path: props.file.path,
      oldPath: props.file.oldPath ?? props.file.path,
    }),
    {
      equal: (previous, next) =>
        previous.lines === next.lines &&
        previous.path === next.path &&
        previous.oldPath === next.oldPath,
    },
  );
  const syntax = signal<{
    source: SyntaxSource;
    highlighted: ReadonlyMap<DiffLine, DiffHighlightToken[]>;
    folds: readonly DiffSyntaxFold[];
  } | null>(null);
  effect((onCleanup) => {
    const source = props.active === false ? null : syntaxSource();
    if (!source || untracked(syntax)?.source === source) {
      return;
    }
    let active = true;
    onCleanup(() => (active = false));
    loadSyntax()
      .then(async ({ analyzeDiffSyntax }) => {
        if (!active) {
          return;
        }
        const result = await analyzeDiffSyntax(source.lines, source.path, source.oldPath);
        if (active) {
          syntax.set({ source, ...result });
        }
      })
      // The lines and the changed words are shown without the colours.
      .catch(() => undefined);
  });
  const prepared = computed(() => {
    const result = syntax();
    return result?.source === syntaxSource() ? result : null;
  });
  const highlighted = computed(
    () => prepared()?.highlighted ?? new Map<DiffLine, DiffHighlightToken[]>(),
  );
  const rendered = computed(() => {
    const result = new Map(highlighted());
    for (const [line, ranges] of changes() ?? []) {
      const parts: DiffHighlightToken[] = [];
      let offset = 0;
      let rangeIndex = 0;
      for (const token of highlighted().get(line) ?? [{ text: line.text, classes: "" }]) {
        const end = offset + token.text.length;
        let start = offset;
        while (start < end) {
          const range = ranges[rangeIndex];
          if (range && range.to <= start) {
            rangeIndex++;
            continue;
          }
          const changed = range && range.from <= start;
          const next = Math.min(end, range ? (changed ? range.to : range.from) : end);
          parts.push({
            text: token.text.slice(start - offset, next - offset),
            classes: [token.classes, changed ? "chat-diff__change--" + line.kind : ""]
              .filter(Boolean)
              .join(" "),
          });
          start = next;
        }
        offset = end;
      }
      result.set(line, parts);
    }
    return result;
  });
  const folds = computed(() => projectDiffCodeFolds(rows(), prepared()?.folds ?? []));
  const visibility = computed<DiffVisibility>(() => {
    const hidden = new Set<DiffLine>();
    const starts = new Map<DiffLine, DiffCodeFold>();
    const placeholders = new Map<DiffLine, DiffCodeFold>();
    const rowPlaceholders = new Map<SessionSplitDiffRow, DiffCodeFold>();
    const visibleRows: SessionSplitDiffRow[] = [];
    const lines = sourceLines();
    const indices = new Map(lines.map((line, index) => [line, index]));
    const position = (line: DiffLine) => indices.get(line) ?? -1;
    let end = -1;
    let cursor = 0;
    for (const [index, row] of rows().entries()) {
      const rowLines =
        row.kind === "span"
          ? [row.line]
          : [row.left, row.right].filter((line): line is DiffLine => Boolean(line));
      while ((folds()[cursor]?.from ?? Infinity) < index) {
        cursor++;
      }
      const next = folds()[cursor];
      const fold = next?.from === index ? next : undefined;
      if (index <= end) {
        rowLines.forEach((line) => hidden.add(line));
        continue;
      }
      visibleRows.push(row);
      if (!fold) {
        continue;
      }
      rowLines.forEach((line) => starts.set(line, fold));
      if (closed().has(fold.key)) {
        end = fold.to;
        placeholders.set(
          rowLines.reduce((left, right) => (position(left) > position(right) ? left : right)),
          fold,
        );
        rowPlaceholders.set(row, fold);
      }
    }
    return {
      lines: lines.filter((line) => !hidden.has(line)),
      rows: visibleRows,
      starts,
      placeholders,
      rowPlaceholders,
    };
  });
  return {
    visibility,
    closed: closed.asReadonly(),
    toggle: (fold) =>
      closed.update((previous) => {
        const next = new Set(previous);
        if (!next.delete(fold.key)) {
          next.add(fold.key);
        }
        return next;
      }),
    collapse: (functionsOnly) =>
      closed.set(
        new Set(
          folds()
            .filter((fold) => !functionsOnly || fold.function)
            .map((fold) => fold.key),
        ),
      ),
    expand: () => closed.set(new Set()),
    tokens: (line) => rendered().get(line),
  };
}
