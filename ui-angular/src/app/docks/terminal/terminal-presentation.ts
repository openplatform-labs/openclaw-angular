import { computed, inject, runInInjectionContext } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import { normalizeAgentTargetLabel } from "@ui/lib/agents/display.ts";
import { generateUUID } from "@ui/lib/uuid.ts";
import { adapterInjector, type AdapterOptions } from "../../core/adapters/owner-context";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { storeSignal } from "../../core/state/store-signal";
import { createReplayScroll } from "./replay-scroll";
import type { TerminalPanel } from "./terminal-panel";
import {
  terminalActions,
  terminalComposer,
  terminalNotices,
  terminalPanelIds,
  terminalRail,
  terminalSessionRows,
  terminalStripTabs,
  terminalUploadCard,
  terminalViewport,
  type TerminalSessionListView,
} from "./view-model";

/** What the templates of the panel show: the state of the panel with its texts and conditions. */
export function createTerminalPresentation(
  panel: Pick<TerminalPanel, "view">,
  options?: AdapterOptions & { context?: ApplicationContext },
) {
  const injector = adapterInjector(createTerminalPresentation, options);
  return runInInjectionContext(injector, () => {
    const { agents, agentIdentity } = options?.context ?? inject(APPLICATION_CONTEXT);
    const { view } = panel;
    const roster = storeSignal(agents, () => agents.state.agentsList?.agents ?? []);
    const identities = storeSignal(agentIdentity, () => agentIdentity);
    const agentLabel = (id: string) =>
      normalizeAgentTargetLabel(
        roster().find((agent) => agent.id === id) ?? { id },
        identities().get(id),
      );
    const ids = terminalPanelIds(generateUUID());
    const replay = createReplayScroll(() => view().activeTab);

    return {
      ids,
      tabs: computed(() => terminalStripTabs(view(), ids)),
      newTabDisabled: computed(() => !view().connected || view().booting),
      actions: computed(() => terminalActions(view())),
      rail: computed(() => terminalRail(view())),
      notices: computed(() => terminalNotices(view())),
      viewport: computed(() => terminalViewport(view(), ids)),
      composer: computed(() => terminalComposer(view())),
      dropActive: computed(() => view().upload.dragActive()),
      uploadCard: computed(() => terminalUploadCard(view().upload.progress())),
      sessions: computed((): TerminalSessionListView => {
        const { picker, connected, embedded, mobile, fullscreen, dockDisabled } = view();
        return {
          open: picker.open(),
          loading: picker.loading(),
          disabled: !connected,
          closesOnEscape: !embedded || mobile,
          dockBottom: embedded && !mobile && !fullscreen,
          dockDisabled,
          rows: terminalSessionRows(picker.sessions(), picker.currentSessionIds, agentLabel),
        };
      }),
      replay,
    };
  });
}

export type TerminalPresentation = ReturnType<typeof createTerminalPresentation>;
