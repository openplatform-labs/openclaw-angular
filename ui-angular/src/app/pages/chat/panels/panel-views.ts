import { InjectionToken } from "@angular/core";
import type { PresentationBinding } from "@ui/lib/presentation.ts";
import type { SidebarPanelData } from "@ui/pages/chat/chat-pane-embedded-types.ts";
import type { SidebarSlotId } from "@ui/pages/chat/sidebar-layout-types.ts";
import type { PaneDetailsProps, PaneView } from "../../../chat/contracts";

type PresentedMember = Exclude<
  Extract<keyof SidebarPanelData, `${string}Presented`>,
  "isPluginPanelPresented"
>;

/**
 * What the panels show: SidebarPanelData of ui/src. One object for the life of the pane, whose
 * members are getters that a template or a computed tracks. Call `isPresented()` of the members
 * that end in "Presented"; these need no event to follow a change.
 *
 * Two members hold a function to be taken once: `subagentsShowRequest` and `processesShowRequest`.
 * `createSubagentsPanel` and `createProcessesPanel` do so.
 */
export type PanePanelData = Readonly<
  Omit<SidebarPanelData, PresentedMember | "contextDetails" | "isPluginPanelPresented">
> &
  Readonly<Record<PresentedMember, PresentationBinding>> & {
    readonly contextDetails: PaneDetailsProps | undefined;
    isPluginPanelPresented(slot: SidebarSlotId): PresentationBinding;
  };

export type PanePanelViewSource = {
  /** "plugin" is for the panels of all plugins; `slot` then says which one. */
  readonly slot: SidebarSlotId | "plugin";
  /** Called once per pane and slot. */
  view(data: PanePanelData, slot: SidebarSlotId): PaneView;
};

/**
 * How the screens, the docks for terminal, browser and desktop, and the file viewers hand their
 * views to the side region. Provide it with `multi: true` above the pane. A panel without a view
 * is not available: its definition says so, and it has no shortcut and no toggle.
 */
export const PANE_PANEL_VIEWS = new InjectionToken<readonly PanePanelViewSource[]>(
  "PanePanelViews",
);

/** Panels that need no view of their own: the conversation, and side chats, which are panes. */
const OWN_VIEW: readonly SidebarSlotId[] = ["conversation", "companion"];

export function createPanelViews(
  sources: readonly PanePanelViewSource[],
  data: () => PanePanelData,
) {
  const views = new Map<SidebarSlotId, PaneView>();
  const sourceOf = (slot: SidebarSlotId) =>
    sources.find((source) => source.slot === slot) ??
    (slot.startsWith("plugin:") ? sources.find((source) => source.slot === "plugin") : undefined);

  return {
    /** The pane can show this panel, whether or not it has contents now. */
    supports: (slot: SidebarSlotId) => OWN_VIEW.includes(slot) || sourceOf(slot) !== undefined,
    get(slot: SidebarSlotId): PaneView | undefined {
      let view = views.get(slot);
      if (!view) {
        view = sourceOf(slot)?.view(data(), slot);
        if (view) {
          views.set(slot, view);
        }
      }
      return view;
    },
  };
}

export type PanelViews = ReturnType<typeof createPanelViews>;
