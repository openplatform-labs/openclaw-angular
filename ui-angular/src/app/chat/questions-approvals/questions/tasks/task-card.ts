import {
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { createInterval } from "../../../../core/adapters/timers";
import type { ComposerElement } from "../../../../pages/chat/composer-state";
import { createComposerTasks, type ComposerTasks } from "./composer-tasks";

registerEnglishCatalog(registerChatComposerEnglish);

export interface TaskCardStep {
  readonly glyph: string;
  readonly label: string;
  readonly state: "running" | "done" | "failed";
}

export type TaskCardView =
  | {
      readonly kind: "working";
      readonly title: string;
      /** "1m 05s" */
      readonly elapsed: string;
      readonly summary: string;
      /** The latest first. */
      readonly steps: readonly TaskCardStep[];
      readonly cancelLabel: string;
    }
  | {
      readonly kind: "proposal";
      readonly title: string;
      readonly text: string;
      /** That it replaces the draft, or that nothing was sent. */
      readonly hint: string;
      readonly dismiss: { readonly label: string; readonly key: string | undefined };
      readonly use: {
        readonly label: string;
        readonly key: string | undefined;
        readonly disabled: boolean;
      };
    }
  | {
      readonly kind: "failed";
      readonly title: string;
      readonly hint: string;
      readonly message: string;
      readonly dismissLabel: string;
      readonly retryLabel: string | undefined;
    }
  | {
      readonly kind: "accepted";
      readonly title: string;
      readonly hint: string;
      readonly undo: { readonly label: string; readonly disabled: boolean };
    };

export interface ComposerTaskSlot {
  /** For plugins: `loadTasks` of the composer in ui/src. */
  readonly tasks: ComposerTasks;
  /** Null while no task is on screen. */
  readonly view: Signal<TaskCardView | null>;
  /** For a polite live region. */
  readonly announcement: Signal<string>;
  accept(): void;
  dismiss(): void;
  cancel(): void;
  retry(): void;
  undo(): void;
}

const GLYPHS = { running: "•", done: "✓", failed: "✗" } as const;

export function formatTaskElapsed(startedAt: number, now: number): string {
  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  return seconds < 60
    ? `${seconds}s`
    : `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s`;
}

/**
 * Work on the draft by plugins, above the composer. Create it in the injection context of the
 * composer: what waits is dismissed when the composer goes away. Port of
 * ui/src/pages/chat/components/chat-composer-task-card.tsx and chat-composer-task-slot.tsx.
 */
export function createComposerTaskSlot(options: {
  composer: { readonly draft: Signal<string>; readonly element: ComposerElement };
  canCompose: Signal<boolean>;
  /** The editor is locked, by a dictation for example. */
  locked: Signal<boolean>;
  /** Shows the keys that accept and dismiss. False on a phone. */
  keyHints: Signal<boolean>;
  /** Sends the draft. For a proposal that sends itself. */
  send: () => boolean;
  /** Whose draft it is: the session, for example. Another one dismisses the task. */
  draftKey: Signal<unknown>;
}): ComposerTaskSlot {
  const { composer, canCompose, locked, keyHints } = options;
  const { element } = composer;
  let presenters = 1;
  const tasks = createComposerTasks({
    get taskPresenters() {
      return presenters;
    },
    get composerComposing() {
      return untracked(element.composing);
    },
    get composerTextarea() {
      return element.textarea;
    },
    sendDraft: options.send,
  });
  inject(DestroyRef).onDestroy(() => {
    presenters = 0;
    tasks.dismiss();
  });

  const now = signal(Date.now());
  createInterval(
    () => now.set(Date.now()),
    () => (tasks.card?.kind === "working" ? 1_000 : undefined),
  );
  let shownKey = untracked(options.draftKey);
  effect(() => {
    const key = options.draftKey();
    if (key !== shownKey) {
      shownKey = key;
      untracked(() => tasks.dismiss());
    }
  });
  // The undo belongs to the text that was put in, not to what the user writes afterwards.
  effect(() => {
    const draft = composer.draft();
    untracked(() => tasks.syncDraft(draft));
  });

  return {
    tasks,
    view: computed((): TaskCardView | null => {
      const { card, accepted } = tasks;
      const notSent = t("chat.composer.proposal.notSent");
      switch (card?.kind) {
        case "working":
          return {
            kind: "working",
            title: card.title,
            elapsed: formatTaskElapsed(card.startedAt, now()),
            summary: card.summary ?? t("chat.composer.task.starting"),
            steps: card.steps
              .toReversed()
              .map(({ label, state }) => ({ label, state, glyph: GLYPHS[state] })),
            cancelLabel: t("chat.composer.task.cancel"),
          };
        case "proposal": {
          const keys = keyHints();
          return {
            kind: "proposal",
            title: card.title,
            text: card.text,
            hint: composer.draft().trim() ? t("chat.composer.proposal.replacesDraft") : notSent,
            dismiss: {
              label: t("chat.composer.proposal.dismiss"),
              key: keys ? t("chat.composer.proposal.dismissKey") : undefined,
            },
            use: {
              label: t("chat.composer.proposal.use"),
              key: keys ? t("chat.composer.proposal.useKey") : undefined,
              disabled: !canCompose() || locked(),
            },
          };
        }
        case "failed":
          return {
            kind: "failed",
            title: t("chat.composer.task.failedTitle"),
            hint: `${card.title} · ${t("chat.composer.task.draftUnchanged")}`,
            message: card.message,
            dismissLabel: t("chat.composer.proposal.dismiss"),
            retryLabel: card.retry ? t("chat.composer.task.retry") : undefined,
          };
        default:
          return accepted
            ? {
                kind: "accepted",
                title: t("chat.composer.proposal.accepted"),
                hint: `${accepted.title} · ${notSent}`,
                undo: { label: t("chat.composer.proposal.undo"), disabled: locked() },
              }
            : null;
      }
    }),
    announcement: computed(() => tasks.announcement),
    accept() {
      if (untracked(canCompose)) {
        tasks.accept(element.textarea);
      }
    },
    dismiss: () => tasks.dismiss(),
    cancel: () => tasks.cancel(),
    retry: () => tasks.retry(),
    undo: () => tasks.undo(element.textarea),
  };
}
