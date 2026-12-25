export type SidebarAttentionPanelPosition = { left: number } & (
  { anchor: "top"; top: number } | { anchor: "bottom"; bottom: number }
);

const PANEL_WIDTH = 390;
const MARGIN = 8;

/** Places the inbox beside its button: next to the rail, else above or below, inside the window. */
export function sidebarAttentionPanelPosition(trigger: HTMLElement): SidebarAttentionPanelPosition {
  const { innerHeight, innerWidth } = globalThis;
  const rect = trigger.getBoundingClientRect();
  const rail = trigger.closest(".shell--mobile-nav") ? null : trigger.closest(".sidebar-rail");
  const width = Math.min(PANEL_WIDTH, innerWidth - 2 * MARGIN);
  const preferredLeft = rail
    ? rail.getBoundingClientRect().right + MARGIN
    : rect.left + rect.width / 2 - width / 2;
  const left = Math.max(MARGIN, Math.min(preferredLeft, innerWidth - width - MARGIN));
  return rect.top < innerHeight / 2
    ? { left, anchor: "top", top: Math.max(MARGIN, rail ? rect.top : rect.bottom + MARGIN) }
    : {
        left,
        anchor: "bottom",
        bottom: Math.max(
          MARGIN,
          rail ? innerHeight - rect.bottom + 4 : innerHeight - rect.top + MARGIN,
        ),
      };
}
