import { computed, InjectionToken, type Signal } from "@angular/core";
import type { AgentIdentity } from "@ui/lib/identity-avatar-view.ts";
import type { MobileSheetScrollFades } from "@ui/pages/chat/chat-mobile-scroll-fades.ts";
import { resolveAssistantDisplayAvatar } from "@ui/pages/chat/components/chat-welcome.ts";
import { SIDEBAR_NARROW_BREAKPOINT_PX } from "@ui/pages/chat/sidebar-layout.ts";
import type { PanePanelsCore } from "../../../chat/contracts";
import type { BackgroundPanels, PanelRequest } from "./background-panels";
import type { PanelLayout } from "./panel-layout";
import type { PanelScope } from "./panel-scope";

/**
 * What the view of the side region needs besides `layout`, `definitions`, `callbacks` and
 * `mobileHost` of PanePanels. Source: the renderSidebarRegion call of chat-pane-layout-render.ts.
 */
export interface PaneSideRegion {
  /** One column: the open panel covers the conversation. */
  readonly narrow: Signal<boolean>;
  readonly availableWidth: Signal<number>;
  /** Undefined for a dock and for the subagent reader. */
  readonly presentation: Signal<"desktop" | "mobile" | undefined>;
  /** Prefix of the element ids that tabs and panels refer to each other by. */
  readonly panelIdPrefix: Signal<string>;
  /** The layout on screen is not the stored one, so a tab must not take the focus. */
  readonly sideFocusLocked: Signal<boolean>;
  /** Call it once, when a narrow pane shows the panel: who gets the focus back. */
  readonly sideFocusOrigin: Signal<PanelRequest<HTMLElement | null> | undefined>;
  readonly conversationTab: Signal<{ readonly label: string; readonly avatar: AgentIdentity }>;
  readonly scrollFades: MobileSheetScrollFades;
  /** Call it when a panel is mounted: events that waited for it are delivered. */
  panelReady(): void;
}

export const PANE_SIDE_REGION = new InjectionToken<PaneSideRegion>("PaneSideRegion");

type AssistantPresentation = { readonly assistantName: string } & Parameters<
  typeof resolveAssistantDisplayAvatar
>[0];

export function createSideRegion(
  core: PanePanelsCore,
  scope: PanelScope,
  parts: {
    layout: PanelLayout;
    background: BackgroundPanels;
    scrollFades: MobileSheetScrollFades;
    panelReady: () => void;
  },
): PaneSideRegion {
  const { inputs } = scope;
  const { saved, shown } = parts.layout;
  return {
    narrow: computed(() => core.paneWidth() < SIDEBAR_NARROW_BREAKPOINT_PX),
    availableWidth: core.paneWidth,
    presentation: computed(() =>
      inputs.compact() || inputs.subagentReader() ? undefined : scope.sessionPresentation(),
    ),
    panelIdPrefix: computed(() => `chat-panel-${encodeURIComponent(inputs.presentationId())}`),
    sideFocusLocked: computed(() => !scope.usesMobileHost() && shown() !== saved()),
    sideFocusOrigin: parts.background.focusOrigin,
    conversationTab: computed(
      () => {
        const chat: AssistantPresentation = core.chatProps();
        return { label: chat.assistantName, avatar: resolveAssistantDisplayAvatar(chat) };
      },
      {
        equal: (left, right) => JSON.stringify(left) === JSON.stringify(right),
      },
    ),
    scrollFades: parts.scrollFades,
    panelReady: parts.panelReady,
  };
}
