import { computed, signal, untracked, type Signal } from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { CompactionStatus } from "@ui/pages/chat/tool-stream-contract.ts";

registerEnglishCatalog(registerChatComposerEnglish);

/** Port of ContextCompactProps in ui/src. */
export interface ContextCompactOptions {
  /** Left out where the session cannot be compacted. */
  readonly onCompact?: () => void | Promise<unknown>;
  readonly compactionStatus?: CompactionStatus | null;
  readonly runActive?: boolean;
  readonly connected: boolean;
  readonly busy?: boolean;
  /** The context is nearly full. */
  readonly warning?: boolean;
}

export interface ContextCompact {
  /** Null without the action. */
  readonly view: Signal<{
    readonly label: string;
    readonly title: string;
    readonly compacting: boolean;
    readonly disabled: boolean;
    readonly warning: boolean;
  } | null>;
  run(): Promise<void>;
}

/** Port of ui/src/pages/chat/components/chat-context-compact.tsx. */
export function createContextCompact(options: Signal<ContextCompactOptions>): ContextCompact {
  const requesting = signal(false);
  const view = computed(() => {
    const { onCompact, compactionStatus, runActive, connected, busy, warning } = options();
    if (!onCompact) {
      return null;
    }
    const phase = compactionStatus?.phase;
    const compacting = requesting() || phase === "active" || phase === "retrying";
    return {
      label: t(
        compacting ? "chat.composer.contextUsage.compacting" : "chat.composer.contextUsage.compact",
      ),
      title: t(
        runActive && !compacting
          ? "chat.composer.contextUsage.compactAfterRun"
          : "chat.composer.contextUsage.compactDescription",
      ),
      compacting,
      disabled: !connected || busy === true || runActive === true || compacting,
      warning: warning === true,
    };
  });
  return {
    view,
    run: async () => {
      const { onCompact } = untracked(options);
      if (!onCompact || untracked(view)?.disabled !== false) {
        return;
      }
      requesting.set(true);
      try {
        await onCompact();
      } finally {
        requesting.set(false);
      }
    },
  };
}
