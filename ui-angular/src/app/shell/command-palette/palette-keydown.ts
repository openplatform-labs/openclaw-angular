import type { CommandPaletteItem } from "@ui/components/command-palette-catalog-search.ts";
import { keepPaletteReturnNative } from "@ui/components/command-palette-mode.ts";
import { selectItem } from "@ui/components/command-palette-navigation.ts";
import { isComposingKeyboardEvent } from "@ui/lib/ime.ts";
import {
  KEYBOARD_SHORTCUT_COMBOS,
  matchesShortcutCombo,
} from "@ui/lib/keyboard-shortcut-contract.ts";
import { COMMAND_PALETTE_INPUT_ID } from "./command-palette-input";
import type { PaletteProps } from "./palette-props";
import { paletteActiveIndex } from "./palette-rows";

export type PaletteKeyboard = {
  /** What is true now. It changes while a key is handled. */
  readProps(): PaletteProps;
  readItems(props: PaletteProps): readonly CommandPaletteItem[];
  /** Scrolls to the result that the arrow keys chose. */
  reveal(): void;
};

/** The keys in the text field. Port of handleKeydown in ui/src/components/command-palette-view.tsx. */
export function handlePaletteKeydown(event: KeyboardEvent, palette: PaletteKeyboard): void {
  let props = palette.readProps();
  if (event.defaultPrevented) {
    return;
  }
  if (props.composing || isComposingKeyboardEvent(event)) {
    event.stopPropagation();
    return;
  }
  if (
    !(event.target instanceof HTMLTextAreaElement) ||
    event.target.id !== COMMAND_PALETTE_INPUT_ID ||
    keepPaletteReturnNative(event, props.mode)
  ) {
    return;
  }
  if (event.key === "Enter" && event.repeat) {
    event.preventDefault();
    return;
  }
  const modified = event.shiftKey || event.altKey || event.metaKey || event.ctrlKey;
  if (
    !props.draft.messageLocked &&
    !modified &&
    props.mentionMenu.handleKeydown(event, props.mentionHost)
  ) {
    event.stopPropagation();
    return;
  }
  if (event.key === "Tab" && !modified) {
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) {
      props.onModeChange(props.mode === "search" ? "compose" : "search");
    }
    return;
  }
  if (matchesShortcutCombo(KEYBOARD_SHORTCUT_COMBOS.modifiedEnter, event)) {
    event.preventDefault();
    event.stopPropagation();
    void props.draft.submit();
    return;
  }
  if (modified) {
    return;
  }
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    props.onToggle();
    return;
  }
  if (
    props.draft.submitting ||
    (event.key !== "Enter" && event.key !== "ArrowDown" && event.key !== "ArrowUp")
  ) {
    return;
  }
  if (event.key === "Enter" && props.searchDebouncing) {
    props.onFlushSearch();
    props = palette.readProps();
  }
  const items = props.searchDebouncing ? [] : palette.readItems(props);
  const activeIndex = paletteActiveIndex(items, props.activeId);
  if (event.key === "Enter") {
    event.preventDefault();
    const item = items[activeIndex];
    if (item) {
      selectItem(item, props);
    }
    return;
  }
  if (items.length === 0 || props.query.includes("\n")) {
    return;
  }
  event.preventDefault();
  const direction = event.key === "ArrowDown" ? 1 : -1;
  const next = items[(activeIndex + direction + items.length) % items.length];
  if (next) {
    props.onActiveIdChange(next.id);
    palette.reveal();
  }
}
