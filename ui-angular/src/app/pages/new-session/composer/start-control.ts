import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { isMobileBrowserPlatform } from "@ui/lib/browser-platform.ts";
import {
  KEYBOARD_SHORTCUT_COMBOS,
  type KeyboardShortcutCombo,
} from "@ui/lib/keyboard-shortcut-contract.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { NewSessionComposerOptions } from "@ui/pages/new-session/composer-options.ts";

registerEnglishCatalog(registerNewSessionSetupEnglish);

export type StartShortcut = { readonly label: string; readonly combo: KeyboardShortcutCombo };

export type StartControl = {
  readonly label: string;
  readonly icon: "loader" | "squareTerminal" | "arrowUp";
  readonly busy: boolean;
  readonly disabled: boolean;
  /** Empty while `shortcuts` or something else explains the button. */
  readonly tooltip: string;
  readonly shortcuts: readonly StartShortcut[];
};

export function resolveStartControl(
  options: Pick<
    NewSessionComposerOptions,
    | "submitting"
    | "nativeTerminal"
    | "requiresModifier"
    | "onBackgroundSubmit"
    | "canSubmit"
    | "submitDisabledReason"
    | "hideStartTooltip"
    | "attachmentDraft"
  >,
): StartControl {
  const { nativeTerminal, requiresModifier, submitDisabledReason, submitting } = options;
  const { reads } = options.attachmentDraft;
  const busy = submitting || (reads.videoPreparationStatus?.busy ?? reads.pendingReads > 0);
  const label = submitting
    ? t("newSession.starting")
    : t(nativeTerminal ? "newSession.startInTerminal" : "newSession.start");
  const showShortcuts =
    !isMobileBrowserPlatform() && !nativeTerminal && !busy && submitDisabledReason == null;
  const shortcuts: StartShortcut[] = [];
  if (showShortcuts) {
    shortcuts.push({
      label: t("chat.runControls.send"),
      combo: requiresModifier
        ? KEYBOARD_SHORTCUT_COMBOS.modifiedEnter
        : KEYBOARD_SHORTCUT_COMBOS.sendMessage,
    });
    if (options.onBackgroundSubmit) {
      shortcuts.push({
        label: t("newSession.backgroundSend"),
        combo: requiresModifier
          ? { modifiers: ["mod", "shift"], key: "Enter" }
          : KEYBOARD_SHORTCUT_COMBOS.modifiedEnter,
      });
    }
  }
  return {
    label,
    icon: busy ? "loader" : nativeTerminal ? "squareTerminal" : "arrowUp",
    busy,
    disabled: !options.canSubmit,
    tooltip: options.hideStartTooltip || showShortcuts ? "" : (submitDisabledReason ?? label),
    shortcuts,
  };
}
