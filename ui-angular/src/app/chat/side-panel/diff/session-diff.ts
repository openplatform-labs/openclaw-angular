import {
  computed,
  DestroyRef,
  inject,
  Injector,
  linkedSignal,
  signal,
  untracked,
} from "@angular/core";
import { nativeGatewaysCapability } from "@ui/app/native-gateways.runtime.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import {
  createDiffPairingBudget,
  pairSessionDiffLines,
  type SessionSplitDiffRow,
} from "@ui/lib/chat/session-diff-split.ts";
import { openEditor } from "@ui/lib/editor-links.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  loadSessionDiffPreferences,
  saveSessionDiffPreferences,
  type SessionDiffMode,
} from "@ui/pages/chat/components/session-diff-preferences.ts";
import { sameScope } from "../../../core/adapters/owner-context";
import type { DiffPresentation } from "../../tools/cards/diff-presentation";
import { afterRender } from "../viewers/after-render";
import { createSessionDiffGaps } from "./session-diff-gaps";
import type {
  SessionDiffMenuAction,
  SessionDiffMenuData,
  SessionDiffMenuDraft,
} from "./session-diff-menu-types";
import {
  isSameDiffScope,
  type SessionDiffEntry,
  type SessionDiffInputs,
  type SessionDiffScope,
  type SessionDiffSyncData,
  type SessionDiffValue,
} from "./session-diff-model";
import { createSessionDiffRead } from "./session-diff-read";
import { SessionDiffSyncPage } from "./session-diff-sync-mobile";

registerEnglishCatalog(registerChatSessionOptionalEnglish);

const shellArgument = (value: string): string =>
  /^[A-Za-z0-9_./:@+-]+$/.test(value) ? value : `'${value.replaceAll("'", `'\\''`)}'`;

/** What the panel needs from a file that is on the page. */
export type SessionDiffFileHandle = {
  readonly element: HTMLElement;
  readonly toggle: () => HTMLElement;
  readonly presentation: DiffPresentation;
};

const pathsOf = (views: readonly SessionDiffEntry[]): string[] =>
  views.map(({ file }) => file.path);

/** The state of the review of a session. Call it in the injection context of its panel. */
export function createSessionDiff(inputs: SessionDiffInputs) {
  const injector = inject(Injector);
  const desktop = computed(() => inputs.mobile() === false);
  const mobile = computed(() => inputs.mobile() === true);
  const active = computed(() => inputs.active() !== false);

  const requestedScope = computed(
    () => ({ request: inputs.scopeRequest(), owner: inputs.owner() }),
    { equal: sameScope },
  );
  const scope = linkedSignal<ReturnType<typeof requestedScope>, SessionDiffScope>({
    source: requestedScope,
    computation: ({ request, owner }, previous) =>
      request && request.owner === owner ? request.scope : (previous?.value ?? { scope: "all" }),
  });

  // Desktop files are closed each time that the panel comes on screen.
  const entry = computed(() => ({ desktop: desktop(), active: desktop() && active() }), {
    equal: sameScope,
  });
  const collapsedFiles = linkedSignal<ReturnType<typeof entry>, ReadonlySet<string>>({
    source: entry,
    computation: (current, previous) => {
      if (current.desktop && !current.active) {
        return previous?.value ?? new Set();
      }
      const shown = current.desktop ? untracked(() => read.value()?.views) : undefined;
      return new Set(pathsOf(shown ?? []));
    },
  });
  const selectedPath = signal<string | null>(null);

  function showValue({ views }: SessionDiffValue, known: readonly SessionDiffEntry[]): void {
    const paths = new Set(pathsOf(views));
    const knownPaths = new Set(pathsOf(known));
    collapsedFiles.update(
      (collapsed) =>
        new Set([
          ...[...collapsed].filter((path) => paths.has(path)),
          ...(desktop() ? [...paths].filter((path) => !knownPaths.has(path)) : []),
        ]),
    );
    if (!paths.has(selectedPath() ?? "")) {
      selectedPath.set(null);
    }
  }

  const read = createSessionDiffRead(inputs, scope, showValue);
  const gaps = createSessionDiffGaps(inputs, read, { scope, desktop });

  const preferences = loadSessionDiffPreferences();
  const split = signal(preferences.split);
  const wrap = signal(preferences.wrap);
  /** A phone wraps lines until the reader turns that off. It is not remembered. */
  const mobileWrap = signal(true);
  const mode = signal<SessionDiffMode>(preferences.mode ?? "auto");
  const wordDiffs = signal(preferences.wordDiffs !== false);
  const wide = signal(false);
  const savePreferences = () =>
    saveSessionDiffPreferences({
      split: split(),
      wrap: wrap(),
      mode: mode(),
      wordDiffs: wordDiffs(),
    });

  const treeOpen = signal(false);
  const treeSearchOpen = signal(false);
  const treeQuery = signal("");
  /** The last use was with the keyboard, or it jumps to a place: then nothing moves slowly. */
  const motionInstant = signal(false);
  const menu = signal<SessionDiffMenuData | null>(null);
  const files = new Map<string, SessionDiffFileHandle>();

  // Another gateway of the app can have its files on another computer.
  const stopGateways = nativeGatewaysCapability()?.subscribe(() => menu.set(null));
  inject(DestroyRef).onDestroy(() => stopGateways?.());

  const pairedRows = computed(() => {
    const budget = createDiffPairingBudget();
    return new Map<SessionDiffEntry, SessionSplitDiffRow[]>(
      (read.value()?.views ?? [])
        .filter(({ file }) => !collapsedFiles().has(file.path))
        .map((view) => [view, pairSessionDiffLines(view.source.lines(), budget)]),
    );
  });
  const syncData = computed((): SessionDiffSyncData | null => {
    const current = read.value();
    const { root, branch } = current?.owner === inputs.owner() && current ? current.result : {};
    return root && branch
      ? {
          root,
          branch,
          // A full ref after `--`: neither value can be read as an option of git.
          command: `git fetch -- ${shellArgument(root)} ${shellArgument(`refs/heads/${branch}`)} && git checkout FETCH_HEAD`,
        }
      : null;
  });

  const isCollapsed = (path: string) => collapsedFiles().has(path);
  const setCollapsed = (path: string, collapsed: boolean) =>
    collapsedFiles.update((paths) => {
      const next = new Set(paths);
      if (collapsed) {
        next.add(path);
      } else {
        next.delete(path);
      }
      return next;
    });
  const collapseAll = () => collapsedFiles.set(new Set(pathsOf(read.value()?.views ?? [])));

  function toggleFile(path: string): void {
    const isCollapsing = !isCollapsed(path);
    const element = files.get(path)?.element;
    const top = element?.parentElement?.getBoundingClientRect().top ?? 0;
    const isReadAbove =
      isCollapsing && element !== undefined && element.getBoundingClientRect().top < top;
    setCollapsed(path, isCollapsing);
    if (isReadAbove) {
      void afterRender(injector).then(() => element.scrollIntoView({ block: "start" }));
    }
  }

  function jumpToFile(path: string): void {
    motionInstant.set(true);
    selectedPath.set(path);
    setCollapsed(path, false);
    void afterRender(injector).then(() => {
      const file = files.get(path);
      file?.element.scrollIntoView({ block: "start" });
      file?.toggle().focus({ preventScroll: true });
    });
  }

  function openSync(data: SessionDiffSyncData, trigger: HTMLElement): void {
    if (!mobile()) {
      menu.set({ kind: "sync", ...data, trigger });
      return;
    }
    if (syncData()) {
      inputs.onOpenMobilePage()?.(
        {
          key: "session-diff-sync",
          title: t("chat.sessionDiff.syncLocally"),
          render: () => ({ component: SessionDiffSyncPage, inputs: { source: syncData } }),
        },
        trigger,
      );
    }
  }

  function run(action: SessionDiffMenuAction): void {
    switch (action.kind) {
      case "toggle-file":
        toggleFile(action.path);
        return;
      case "collapse-code":
      case "collapse-functions":
        files.get(action.path)?.presentation.collapse(action.kind === "collapse-functions");
        return;
      case "expand-code":
        files.get(action.path)?.presentation.expand();
        return;
      case "collapse-all":
        collapseAll();
        return;
      case "expand-all":
        collapsedFiles.set(new Set());
        return;
      case "toggle-wrap":
        if (mobile()) {
          mobileWrap.update((value) => !value);
          return;
        }
        wrap.update((value) => !value);
        savePreferences();
        return;
      case "toggle-split":
        split.update((value) => !value);
        savePreferences();
        return;
      case "mode":
        mode.set(action.value);
        savePreferences();
        return;
      case "toggle-word-diffs":
        wordDiffs.update((value) => !value);
        savePreferences();
        return;
      case "jump":
        jumpToFile(action.path);
        return;
      case "open-file-view":
        inputs.openFileView()?.(action.path, action.view);
        return;
      case "sync":
        openSync(action.data, action.trigger);
        return;
      case "scope":
        if (!isSameDiffScope(action.value, scope())) {
          scope.set(action.value);
        }
        return;
      case "open-file":
        void inputs.openFile()?.(action.path);
        return;
      case "reveal-file":
        inputs.revealFile()?.(action.path);
        return;
      case "open-editor":
        openEditor(action.editor, action.path);
    }
  }

  return {
    inputs,
    desktop,
    mobile,
    active,
    scope: scope.asReadonly(),
    value: read.value,
    isLoading: read.isLoading,
    /** Nothing of the wanted session and scope is there yet. */
    isAwaitingDestination: read.isAwaitingDestination,
    failure: read.failure,
    reload: () => read.reload(),
    /** For the desktop: reads again and closes the files. */
    refreshCollapsed: () => {
      collapseAll();
      read.reload();
    },
    syncData,
    openSync,

    isCollapsed,
    isAllExpanded: computed(
      () => (read.value()?.result.files.length ?? 0) > 0 && collapsedFiles().size === 0,
    ),
    selectedPath: selectedPath.asReadonly(),
    pairedRows,
    toggleFile,
    jumpToFile,
    registerFile(path: string, file: SessionDiffFileHandle): () => void {
      files.set(path, file);
      return () => {
        if (files.get(path) === file) {
          files.delete(path);
        }
      };
    },
    canExpandGaps: gaps.canExpand,
    expandGap: gaps.expand,
    collapseGap: gaps.collapse,

    split: split.asReadonly(),
    mode: mode.asReadonly(),
    wordDiffs: wordDiffs.asReadonly(),
    wrap: computed(() => (mobile() ? mobileWrap() : wrap())),
    isSplit: computed(() =>
      desktop() ? mode() === "split" || (mode() === "auto" && wide()) : split(),
    ),
    setWide: (value: boolean) => wide.set(value),
    motionInstant: computed(() => desktop() && motionInstant()),
    setMotionInstant: (value: boolean) => {
      if (desktop()) {
        motionInstant.set(value);
      }
    },

    treeOpen: treeOpen.asReadonly(),
    treeSearchOpen: treeSearchOpen.asReadonly(),
    treeQuery: treeQuery.asReadonly(),
    setTreeQuery: (query: string) => treeQuery.set(query),
    toggleTree(): void {
      treeOpen.update((open) => !open);
      if (!treeOpen()) {
        treeSearchOpen.set(false);
        treeQuery.set("");
      }
    },
    openTreeSearch(): void {
      treeOpen.set(true);
      treeSearchOpen.set(true);
    },
    closeTreeSearch(): void {
      treeQuery.set("");
      treeSearchOpen.set(false);
    },

    scopeTitle: computed(() => {
      const current = scope();
      if (current.scope === "uncommitted") {
        return t("chat.sessionDiff.uncommitted");
      }
      if (current.scope === "commit") {
        const commit = read.value()?.result.commits?.find(({ sha }) => sha === current.commit);
        return commit ? `${commit.sha} ${commit.subject}` : current.commit;
      }
      return t("chat.sessionDiff.allChanges");
    }),

    menu: menu.asReadonly(),
    openMenu(event: Event, draft: SessionDiffMenuDraft): void {
      event.stopPropagation();
      const trigger = event.currentTarget;
      if (trigger instanceof HTMLElement) {
        menu.set({ ...draft, trigger });
      }
    },
    closeMenu(closed: SessionDiffMenuData): void {
      menu.update((current) => (current === closed ? null : current));
    },
    run,
  };
}

export type SessionDiff = ReturnType<typeof createSessionDiff>;
