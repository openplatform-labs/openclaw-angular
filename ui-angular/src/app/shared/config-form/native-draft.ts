import { afterRenderEffect, type ElementRef, type Signal, untracked } from "@angular/core";

export type NativeDraftControl = HTMLInputElement | HTMLTextAreaElement;

export interface NativeDraftState {
  readonly sourceIdentity: unknown;
  readonly pathKey: string;
  readonly presentationIdentity: string;
  readonly renderedValue: string;
  readonly controlIdentity?: unknown;
  readonly revalidate?: (target: NativeDraftControl) => void;
}

interface NativeDraftOptions {
  readonly sourceEquals?: (previous: unknown, next: unknown) => boolean;
  /** Leaves the text alone while someone is typing, and only checks it again. */
  readonly preserveFocusedDraft?: boolean;
  readonly onReconciled?: (target: NativeDraftControl, current: NativeDraftState) => void;
}

/**
 * Leaves unfinished text in the field itself, where the browser keeps its caret, its undo history
 * and what it rejects as a number. The field is written only when its source changes. Create it in
 * an injection context.
 */
export class NativeDraft {
  private current: NativeDraftControl | undefined;
  private previous: NativeDraftState | undefined;

  constructor(
    control: Signal<ElementRef<NativeDraftControl> | undefined>,
    private readonly error: Signal<ElementRef<HTMLElement> | undefined>,
    read: () => NativeDraftState,
    private readonly options: NativeDraftOptions = {},
  ) {
    afterRenderEffect({
      write: () => {
        const target = control()?.nativeElement;
        const next = read();
        if (target) untracked(() => this.reconcile(target, next));
      },
    });
  }

  /** Shows the message, or clears it with "". Returns whether the text is valid. */
  setValidity(target: NativeDraftControl, message: string): boolean {
    target.setCustomValidity(message);
    target.setAttribute("aria-invalid", String(Boolean(message)));
    const error = untracked(this.error)?.nativeElement;
    if (error) {
      error.hidden = !message;
      error.textContent = message;
    }
    return !message;
  }

  private reconcile(target: NativeDraftControl, next: NativeDraftState): void {
    const { preserveFocusedDraft, sourceEquals, onReconciled } = this.options;
    const previous = this.current === target ? this.previous : undefined;
    this.current = target;
    if (
      !previous ||
      (!Object.is(previous.sourceIdentity, next.sourceIdentity) &&
        !sourceEquals?.(previous.sourceIdentity, next.sourceIdentity)) ||
      previous.pathKey !== next.pathKey ||
      previous.presentationIdentity !== next.presentationIdentity ||
      previous.renderedValue !== next.renderedValue
    ) {
      if (
        previous &&
        preserveFocusedDraft &&
        target.matches(":focus") &&
        target.value !== previous.renderedValue
      ) {
        next.revalidate?.(target);
      } else {
        if (target.value !== next.renderedValue) target.value = next.renderedValue;
        this.setValidity(target, "");
      }
    } else if (!Object.is(previous.controlIdentity, next.controlIdentity)) {
      next.revalidate?.(target);
    }
    onReconciled?.(target, next);
    this.previous = next;
  }
}
