import { DestroyRef, inject } from "@angular/core";
import { listen } from "@ui/lib/reactive/listener.ts";

export type TerminalRestoreInput = ReturnType<typeof observeTerminalRestoreInput>;

/**
 * Angular version of ui/src/components/terminal/terminal-restore-input.ts. Remembers whether the
 * person used the page while a terminal was opening: the terminal then does not take the focus.
 */
export function observeTerminalRestoreInput(document: Document, signal?: AbortSignal) {
  const input = { interacted: false, stop };
  const onInteraction = () => {
    input.interacted = true;
    stop();
  };
  function stop() {
    stopPointer();
    stopKeyboard();
    stopAbort?.();
  }
  const stopPointer = listen(document, "pointerdown", onInteraction, true);
  const stopKeyboard = listen(document, "keydown", onInteraction, true);
  const stopAbort = signal && listen(signal, "abort", stop, { once: true });
  return input;
}

/** For the part that shows the panel while its code loads. Needs an injection context. */
export function createTerminalOpeningInput(): TerminalRestoreInput {
  const destroyRef = inject(DestroyRef);
  const input = observeTerminalRestoreInput(document);
  destroyRef.onDestroy(input.stop);
  return input;
}
