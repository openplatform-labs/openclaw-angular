import { BOARD_SIZE_PRESETS } from "@ui/components/board/board-widget-cell-options.ts";

/** The size behind `resize:<name>` in the menu of a widget. */
export const boardSizePreset = (
  name: string,
): (typeof BOARD_SIZE_PRESETS)[keyof typeof BOARD_SIZE_PRESETS] | undefined =>
  Object.entries(BOARD_SIZE_PRESETS).find(([preset]) => preset === name)?.[1];
