import { computed, effect, signal, untracked, type Signal } from "@angular/core";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";

registerEnglishCatalog(registerNewSessionSetupEnglish);

const START_DELAY_MS = 180;
const CHARACTER_MS = 26;

/**
 * The placeholder writes itself out once, when an empty draft opens. Text, a restored draft or
 * reduced motion ends that for good. Call it in an injection context.
 */
export function createComposerPlaceholder(
  options: () => {
    readonly nativeTerminal?: boolean;
    readonly message: string;
    readonly dictationActive?: boolean;
  },
  getTextarea: () => HTMLTextAreaElement | null,
): Signal<string> {
  const target = computed(() =>
    t(
      options().nativeTerminal
        ? "newSession.nativeTerminalPrompt"
        : "newSession.messagePlaceholder",
    ),
  );
  const hasMessage = computed(() => options().message.length > 0);
  const still =
    !globalThis.requestAnimationFrame ||
    (globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  const written = signal({ target: "", text: "" });
  const entered = signal(still);

  effect((onCleanup) => {
    const text = target();
    if (hasMessage()) {
      entered.set(true);
    }
    if (entered()) {
      return;
    }
    let startedAt: number | undefined;
    let length = 0;
    let pending = 0;
    const step = (timestamp: number) => {
      if (!getTextarea()?.isConnected) {
        return;
      }
      startedAt ??= timestamp;
      const next = Math.min(
        text.length,
        Math.floor(Math.max(0, timestamp - startedAt - START_DELAY_MS) / CHARACTER_MS),
      );
      if (next !== length) {
        length = next;
        written.set({ target: text, text: text.slice(0, length) });
      }
      if (length < text.length) {
        pending = requestAnimationFrame(step);
      } else {
        entered.set(true);
      }
    };
    pending = untracked(() => requestAnimationFrame(step));
    onCleanup(() => cancelAnimationFrame(pending));
  });

  return computed(() => {
    if (options().dictationActive) {
      return "";
    }
    if (entered() || hasMessage()) {
      return target();
    }
    const { target: owner, text } = written();
    return owner === target() ? text : "";
  });
}
