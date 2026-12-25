import { signal, untracked, type Signal } from "@angular/core";
import {
  composerInputHasFocus,
  focusComposerInput,
  selectComposerInput,
  syncComposerInput,
} from "@ui/lib/composer-input.ts";
import { clearCompositionEnd, recordCompositionEnd } from "@ui/lib/ime.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import {
  adjustTextareaHeight,
  restoreHistoryCaret,
} from "@ui/pages/chat/components/chat-composer-dom.ts";

export interface ComposerElementPort {
  readonly textarea: HTMLTextAreaElement | null;
  /** False when there is no enabled textarea to focus. */
  focus(): boolean;
}

export type ComposerTextSelection = { start: number; end: number; value: string };

/**
 * The composer's textarea, attached by its component. While the user types, its value is ahead of
 * the draft, so read the text through `value` before acting on it.
 */
export class ComposerElement implements ComposerElementPort {
  readonly #current = signal<HTMLTextAreaElement | null>(null);
  readonly #composing = signal(false);

  readonly current: Signal<HTMLTextAreaElement | null> = this.#current.asReadonly();
  /** An input method is composing. The text must not be replaced, committed or sent. */
  readonly composing: Signal<boolean> = this.#composing.asReadonly();

  get textarea(): HTMLTextAreaElement | null {
    return untracked(this.#current);
  }

  get value(): string | undefined {
    return this.textarea?.value;
  }

  get hasFocus(): boolean {
    return composerInputHasFocus(this.textarea);
  }

  /** Attaching another textarea replaces this one; its release then does nothing. */
  attach(textarea: HTMLTextAreaElement): () => void {
    this.#composing.set(false);
    this.#current.set(textarea);
    const isCurrent = () => this.textarea === textarea;
    const stops = [
      listen(textarea, "compositionstart", () => {
        if (isCurrent()) {
          this.#composing.set(true);
        }
      }),
      listen(textarea, "compositionend", (event) => {
        recordCompositionEnd(event);
        if (isCurrent()) {
          this.#composing.set(false);
        }
      }),
      listen(textarea, "blur", (event) => {
        clearCompositionEnd(event);
        if (isCurrent()) {
          this.#composing.set(false);
        }
      }),
    ];
    return () => {
      for (const stop of stops) {
        stop();
      }
      if (isCurrent()) {
        this.#composing.set(false);
        this.#current.set(null);
      }
    };
  }

  focus(): boolean {
    const { textarea } = this;
    focusComposerInput(textarea, { preventScroll: true });
    return composerInputHasFocus(textarea);
  }

  write(value: string): void {
    const { textarea } = this;
    if (textarea && textarea.value !== value) {
      textarea.value = value;
      syncComposerInput(textarea);
      adjustTextareaHeight(textarea);
    }
  }

  /** Falls back to the end of `draft` without a textarea. */
  selection(draft: string): ComposerTextSelection {
    const { textarea } = this;
    return {
      start: textarea?.selectionStart ?? draft.length,
      end: textarea?.selectionEnd ?? draft.length,
      value: textarea?.value ?? draft,
    };
  }

  select(start: number, end: number, direction?: "forward" | "backward" | "none"): void {
    selectComposerInput(this.textarea, start, end, direction);
  }

  /** After a recall: the start of the text going up, its end going down. */
  restoreHistoryCaret(key: "ArrowUp" | "ArrowDown"): void {
    const { textarea } = this;
    if (textarea) {
      restoreHistoryCaret(textarea, key);
    }
  }
}
