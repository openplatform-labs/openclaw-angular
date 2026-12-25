import { DestroyRef, effect, inject, type Signal, untracked } from "@angular/core";
import type { SessionsDiffResult } from "@openclaw/gateway-protocol";
import {
  expandSessionDiffGap,
  splitSessionDiffFileText,
  type SessionDiffGapDirection,
} from "@ui/lib/chat/session-diff-gaps.ts";
import type { DiffLine } from "@ui/lib/chat/tool-call-diff.ts";
import type {
  SessionDiffEntry,
  SessionDiffInputs,
  SessionDiffScope,
  SessionDiffSource,
} from "./session-diff-model";
import { formatDiffGap, type SessionDiffRead } from "./session-diff-read";

/** Brings the unchanged lines between two changes in from the file. */
export function createSessionDiffGaps(
  inputs: SessionDiffInputs,
  read: SessionDiffRead,
  state: { readonly scope: Signal<SessionDiffScope>; readonly desktop: Signal<boolean> },
) {
  const texts = new WeakMap<SessionDiffSource, Promise<string[] | null>>();
  const expanding = new WeakSet<DiffLine>();
  let destroyed = false;
  inject(DestroyRef).onDestroy(() => (destroyed = true));

  // Only the desktop can close a gap again. Elsewhere its lines become part of the changes.
  effect(() => {
    if (state.desktop()) {
      return;
    }
    untracked(() => {
      for (const { source } of read.value()?.views ?? []) {
        const gaps = source.expandedGaps();
        if (gaps.size > 0) {
          source.lines.update((lines) => lines.filter((line) => !gaps.has(line)));
          source.expandedGaps.set(new Map());
        }
      }
    });
  });

  const canExpand = ({ file, source }: SessionDiffEntry): boolean =>
    state.scope().scope !== "commit" &&
    Boolean(inputs.loadFileText()) &&
    file.binary !== true &&
    source.parsed !== null &&
    !source.parsed.truncated &&
    source.hasFileText();

  function loadLines({ file, source }: SessionDiffEntry): Promise<string[] | null> {
    let lines = texts.get(source);
    if (!lines) {
      const load = inputs.loadFileText();
      lines = load
        ? load(file.path)
            .then((text) => (text === null ? null : splitSessionDiffFileText(text)))
            .catch(() => null)
        : Promise.resolve(null);
      texts.set(source, lines);
    }
    return lines;
  }

  async function expandCurrent(
    view: SessionDiffEntry,
    line: DiffLine,
    direction: SessionDiffGapDirection,
    loader: NonNullable<ReturnType<SessionDiffInputs["loader"]>>,
  ): Promise<void> {
    const { file, source } = view;
    const request = untracked(read.request);
    const isCurrent = () =>
      !destroyed &&
      untracked(read.request) === request &&
      Boolean(untracked(read.value)?.views.includes(view));
    let fresh: SessionsDiffResult;
    try {
      // The file may have changed since. Its text only fits to its current changes.
      fresh = await loader(untracked(state.scope), { refresh: true });
    } catch {
      return;
    }
    if (!isCurrent()) {
      return;
    }
    if (fresh.computing) {
      read.reload();
      return;
    }
    if (fresh.files.find(({ path }) => path === file.path)?.patch !== file.patch) {
      texts.delete(source);
      read.reload(fresh);
      return;
    }
    const text = await loadLines(view);
    const lines = untracked(source.lines);
    if (!isCurrent() || !line.gap || !lines.includes(line) || source.expandedGaps().has(line)) {
      return;
    }
    const expanded = text && expandSessionDiffGap(lines, line.gap, text, direction, formatDiffGap);
    if (!expanded) {
      source.hasFileText.set(false);
      return;
    }
    if (!untracked(state.desktop)) {
      source.lines.set(expanded);
      return;
    }
    const before = new Set(lines);
    const inserted = new Set(expanded.filter((entry) => !before.has(entry)));
    const index = lines.indexOf(line);
    source.expandedGaps.update((gaps) => new Map(gaps).set(line, inserted));
    source.lines.set([...expanded.slice(0, index), line, ...expanded.slice(index)]);
  }

  return {
    canExpand,
    async expand(
      view: SessionDiffEntry,
      line: DiffLine,
      direction: SessionDiffGapDirection,
    ): Promise<void> {
      const loader = inputs.loader();
      if (!loader || !line.gap || expanding.has(line) || !canExpand(view)) {
        return;
      }
      expanding.add(line);
      try {
        await expandCurrent(view, line, direction, loader);
      } finally {
        expanding.delete(line);
      }
    },
    collapse({ source }: SessionDiffEntry, line: DiffLine): void {
      const inserted = source.expandedGaps().get(line);
      if (!inserted) {
        return;
      }
      source.lines.update((lines) => lines.filter((entry) => !inserted.has(entry)));
      source.expandedGaps.update((gaps) => {
        const next = new Map(gaps);
        next.delete(line);
        return next;
      });
    },
  };
}
