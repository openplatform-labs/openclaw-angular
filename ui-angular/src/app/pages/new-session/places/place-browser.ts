import { afterNextRender, computed, inject, Injector, untracked, type Signal } from "@angular/core";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { isComposingKeyboardEvent } from "@ui/lib/ime.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { PlaceBrowserState } from "@ui/pages/new-session/place-browser-state.ts";
import { createReadState } from "./read-state";

registerEnglishCatalog(registerNewSessionSetupEnglish);

export type PlaceBrowserOptions = {
  /** Changes in place: `read` has to track the owner that publishes its changes. */
  readonly browser: PlaceBrowserState;
  /** Prefix of the element ids. */
  readonly id: string;
  readonly label: string;
  /** The folder can be saved as a project. */
  readonly registerProjectPath: string | null;
  readonly registeringProject: boolean;
  readonly onBack: () => void;
  readonly onRegisterProject: (path: string) => void;
  readonly onClose: () => void;
  readonly onApplyFolder: (path: string) => void;
};

export type PlaceBrowserEntry = {
  readonly id: string;
  readonly name: string;
  readonly path: string;
  readonly hidden: boolean;
  readonly active: boolean;
};

export type PlaceBrowserView = {
  readonly draft: string;
  readonly listId: string;
  readonly activeId: string | null;
  readonly entries: readonly PlaceBrowserEntry[];
  /** Why the list is empty. */
  readonly empty: string | null;
  /** The entries stay while the folder is read again. */
  readonly loading: boolean;
  readonly error: string | null;
  readonly canUse: boolean;
  readonly canRegister: boolean;
};

export type PlaceBrowser = {
  readonly view: Signal<PlaceBrowserView>;
  /** Connects an entry, so that the arrow keys scroll it into view. */
  attachEntry(path: string, element: HTMLElement): () => void;
  setDraft(draft: string): void;
  /** On the element around everything: Escape goes back instead of closing the picker. */
  escape(event: KeyboardEvent): void;
  /** In the path field. */
  keydown(event: KeyboardEvent): void;
  up(): void;
  openEntry(path: string): void;
  register(): void;
  use(): void;
  close(): void;
};

/** The folder browser of the project picker without its markup. Call it in an injection context. */
export function createPlaceBrowser(read: () => PlaceBrowserOptions): PlaceBrowser {
  const injector = inject(Injector);
  const options = computed(read, { equal: () => false });
  const listing = createReadState(() => options().browser.readCompletion);
  const entries = new Map<string, HTMLElement>();
  const current = () => untracked(options);

  const view = computed<PlaceBrowserView>(() => {
    const { browser, id, registerProjectPath, registeringProject } = options();
    const { empty, entries: rows } = browser.view();
    const completion = listing();
    const readError =
      completion.kind === "failed"
        ? formatUiError(completion.error)
        : completion.kind === "done"
          ? completion.value
          : null;
    return {
      draft: browser.draft,
      listId: `${id}-list`,
      activeId: browser.highlightedEntry() ? `${id}-option-${browser.activeIndex}` : null,
      entries: rows.map((entry, index) => ({
        id: `${id}-option-${index}`,
        name: entry.name,
        path: entry.path,
        hidden: entry.hidden === true,
        active: index === browser.activeIndex,
      })),
      empty:
        empty === "none"
          ? null
          : t(empty === "no-matches" ? "newSession.browserNoMatches" : "newSession.browserEmpty"),
      loading: completion.kind === "pending",
      error: browser.error ?? readError ?? null,
      canUse: !registeringProject && browser.usablePath() !== null,
      canRegister: !registeringProject && registerProjectPath !== null,
    };
  });

  return {
    view,
    attachEntry(path, element) {
      entries.set(path, element);
      return () => {
        if (entries.get(path) === element) {
          entries.delete(path);
        }
      };
    },
    setDraft: (draft) => current().browser.setDraft(draft),
    escape(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        current().onBack();
      }
    },
    keydown(event) {
      if (isComposingKeyboardEvent(event)) {
        return;
      }
      const { browser } = current();
      switch (event.key) {
        case "ArrowDown":
        case "ArrowUp":
          event.preventDefault();
          browser.moveHighlight(event.key === "ArrowDown" ? 1 : -1);
          afterNextRender(
            () => {
              const path = browser.highlightedEntry()?.path;
              if (path) {
                entries.get(path)?.scrollIntoView({ block: "nearest" });
              }
            },
            { injector },
          );
          break;
        case "Enter":
          event.preventDefault();
          void browser.activate();
          break;
        case "Tab":
          if (!event.shiftKey && browser.completeHighlighted()) {
            event.preventDefault();
          }
          break;
      }
    },
    up() {
      const { browser, onBack } = current();
      const parent = browser.listing?.parent;
      if (parent) {
        void browser.navigate(parent);
      } else {
        onBack();
      }
    },
    openEntry: (path) => void current().browser.navigate(path),
    register() {
      const { registerProjectPath, onRegisterProject } = current();
      if (registerProjectPath) {
        onRegisterProject(registerProjectPath);
      }
    },
    use() {
      const { browser, onApplyFolder, onClose } = current();
      const path = browser.usablePath();
      if (path !== null) {
        onApplyFolder(path);
        onClose();
      }
    },
    close: () => current().onClose(),
  };
}
