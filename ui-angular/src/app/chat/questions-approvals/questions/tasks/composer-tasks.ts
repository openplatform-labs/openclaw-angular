import { signal, untracked } from "@angular/core";
import type { ComposerTasks as NeutralComposerTasks } from "@ui/lib/chat/composer-tasks.runtime.ts";
import { focusComposerInput, readComposerEditor } from "@ui/lib/composer-input.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";

export type ComposerTaskStep = {
  readonly label: string;
  readonly state: "running" | "done" | "failed";
};

type WorkingCard = {
  readonly kind: "working";
  readonly title: string;
  readonly startedAt: number;
  readonly steps: readonly ComposerTaskStep[];
  readonly summary: string | null;
  readonly actionKey: string | null;
};

export type ComposerTaskCard =
  | WorkingCard
  | { readonly kind: "proposal"; readonly title: string; readonly text: string }
  | {
      readonly kind: "failed";
      readonly title: string;
      readonly message: string;
      readonly retry: (() => void) | null;
    };

/** The cards are untyped in the declarations of ui/src. */
export interface ComposerTasks extends Omit<NeutralComposerTasks, "card" | "accepted"> {
  readonly card: ComposerTaskCard | null;
  readonly accepted: { readonly title: string } | null;
}

type Outcome = "accepted" | "dismissed";
type Proposal = Parameters<ComposerTasks["offer"]>[1];

type Current = {
  readonly id: number;
  readonly cancel: AbortController;
  phase: ComposerTaskCard["kind"];
  resolve: ((outcome: Outcome) => void) | null;
};

function isWritable(textarea: HTMLTextAreaElement): boolean {
  return !textarea.readOnly && !textarea.disabled;
}

function replaceDraft(textarea: HTMLTextAreaElement, text: string): void {
  focusComposerInput(textarea, { preventScroll: true });
  const editor = readComposerEditor(textarea);
  if (editor) {
    editor.replaceAll(text);
    return;
  }
  textarea.setSelectionRange(0, textarea.value.length);
  // The command keeps the undo of the browser, which no other way does.
  if (!textarea.ownerDocument.execCommand?.("insertText", false, text)) {
    textarea.setRangeText(text, 0, textarea.value.length, "end");
    textarea.dispatchEvent(
      new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }),
    );
  }
}

/**
 * Work on the draft that a plugin does, and the text that it proposes. Only one is on screen at a
 * time. Port of ui/src/lib/chat/composer-tasks.runtime.ts, whose store belongs to Solid. Reading
 * `card`, `accepted` or `announcement` tracks them.
 */
export function createComposerTasks(pane: {
  readonly taskPresenters: number;
  readonly composerComposing: boolean;
  readonly composerTextarea: HTMLTextAreaElement | null;
  readonly sendDraft: (() => boolean) | null;
}): ComposerTasks {
  const card = signal<ComposerTaskCard | null>(null);
  const accepted = signal<{ title: string } | null>(null);
  const isPresented = () => pane.taskPresenters > 0;
  let current: Current | null = null;
  let nextId = 0;
  let written = "";

  const settle = (outcome: Outcome = "dismissed") => {
    const ending = current;
    current = null;
    card.set(null);
    ending?.resolve?.(outcome);
    if (ending?.phase === "working") {
      ending.cancel.abort();
    }
  };
  const clearAccepted = () => accepted.set(null);
  const apply = (textarea: HTMLTextAreaElement, text: string, title: string) => {
    settle("accepted");
    replaceDraft(textarea, text);
    written = text;
    accepted.set({ title });
  };

  const start: ComposerTasks["start"] = (options) => {
    options.signal.throwIfAborted();
    if (!isPresented()) {
      throw new Error(untracked(() => t("chat.composer.proposal.unavailable")));
    }
    settle();
    const task: Current = {
      id: ++nextId,
      phase: "working",
      cancel: new AbortController(),
      resolve: null,
    };
    current = task;
    const isLive = () => current === task;
    const abortSignal = AbortSignal.any([options.signal, task.cancel.signal]);
    listen(abortSignal, "abort", () => isLive() && settle(), { once: true });
    card.set({
      kind: "working",
      title: options.title,
      startedAt: options.startedAt ?? Date.now(),
      steps: [],
      summary: null,
      actionKey: options.actionKey ?? null,
    });
    accepted.set(null);
    return {
      signal: abortSignal,
      update({ steps, summary }) {
        const shown = untracked(card);
        if (!isLive() || shown?.kind !== "working") {
          return;
        }
        const next: WorkingCard = {
          ...shown,
          ...(steps && { steps: steps.map(({ label, state }) => ({ label, state })) }),
          ...(summary !== undefined && { summary: summary || null }),
        };
        card.set(next);
      },
      propose(text: string, proposal: Proposal) {
        if (!isLive()) {
          return Promise.resolve("dismissed");
        }
        const { promise, resolve } = Promise.withResolvers<Outcome>();
        task.resolve = resolve;
        task.phase = "proposal";
        const textarea =
          (proposal.insert || proposal.send) && !pane.composerComposing
            ? pane.composerTextarea
            : null;
        if (textarea && isWritable(textarea)) {
          apply(textarea, text, proposal.title);
          if (proposal.send) {
            pane.sendDraft?.();
          }
        } else {
          card.set({ kind: "proposal", title: proposal.title, text });
        }
        return promise;
      },
      fail(message) {
        if (!isLive()) {
          return false;
        }
        task.phase = "failed";
        card.set({ kind: "failed", title: options.title, message, retry: options.retry ?? null });
        return true;
      },
    };
  };

  return {
    get announcement() {
      const shown = card();
      switch (shown?.kind) {
        case "working":
          return t("chat.composer.task.working", { title: shown.title });
        case "proposal":
          return t("chat.composer.proposal.available", { title: shown.title });
        case "failed":
          return t("chat.composer.task.failed", { title: shown.title });
        default:
          return "";
      }
    },
    get card() {
      return card();
    },
    get accepted() {
      return accepted();
    },
    start,
    offer: (text, proposal, abortSignal) =>
      start({ title: proposal.title, signal: abortSignal }).propose(text, proposal),
    accept(textarea) {
      const shown = untracked(card);
      if (!textarea || !isWritable(textarea) || shown?.kind !== "proposal") {
        return false;
      }
      apply(textarea, shown.text, shown.title);
      return true;
    },
    dismiss() {
      settle();
      clearAccepted();
    },
    cancel: () => settle(),
    report(title, message) {
      if (!isPresented() || current || untracked(accepted)) {
        return false;
      }
      card.set({ kind: "failed", title, message, retry: null });
      return true;
    },
    retry() {
      const shown = untracked(card);
      if (shown?.kind === "failed" && shown.retry) {
        const { retry } = shown;
        settle();
        retry();
      }
    },
    undo(textarea) {
      if (!textarea || !isWritable(textarea) || !untracked(accepted)) {
        return;
      }
      clearAccepted();
      focusComposerInput(textarea, { preventScroll: true });
      const editor = readComposerEditor(textarea);
      if (editor) {
        editor.undo();
      } else {
        textarea.ownerDocument.execCommand?.("undo");
      }
    },
    clearAccepted,
    syncDraft(draft) {
      if (untracked(accepted) && draft !== written) {
        clearAccepted();
      }
    },
  };
}
