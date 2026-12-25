import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { VisitMemory } from "../../../shared/history/visit-memory";

/*
 * Replaces ui/src/pages/debug/debug-pane-history.ts, which looks an entry of the history up by its
 * object. The router puts another object in its place on each Back.
 */

type Scope = { client: GatewayBrowserClient | null; agent: string | null };
type Panes = Record<"lanes" | "models", Element | null>;
type Snapshot = Scope & { page: number; lanes: number; models: number };

export type PaneHistory = {
  /** Call it when the data is on the page: the positions of the last visit come back. */
  present(): void;
  cancel(): void;
  stop(): void;
};

const positions = new VisitMemory<Snapshot>();

function scrollingPane(element: Element | null): HTMLElement | undefined {
  return element instanceof HTMLElement &&
    element.isConnected &&
    element.scrollHeight > element.clientHeight &&
    getComputedStyle(element).overflowY === "auto"
    ? element
    : undefined;
}

/** Keeps where the page and its two panes were scrolled to, for Back and Forward. */
export function bindDebugPaneHistory(options: {
  host: HTMLElement;
  panes: () => Panes;
  scope: () => Scope;
  ready: () => boolean;
}): PaneHistory | undefined {
  const { host, panes, scope, ready } = options;
  const navigation = globalThis.navigation as Navigation | undefined;
  const entry = navigation?.currentEntry;
  const page = host.closest("main.content");
  if (!navigation || !entry || !page) return undefined;
  let pending = positions.get(entry);
  positions.delete(entry);
  let frame: number | undefined;

  const cancel = (): void => {
    pending = undefined;
    if (frame !== undefined) {
      cancelAnimationFrame(frame);
      frame = undefined;
    }
  };
  const save = (): void => {
    if (pending) {
      positions.set(entry, pending);
      return;
    }
    if (!ready()) return;
    const { lanes, models } = panes();
    const snapshot = {
      page: page.scrollTop,
      lanes: scrollingPane(lanes)?.scrollTop ?? 0,
      models: scrollingPane(models)?.scrollTop ?? 0,
    };
    if (Object.values(snapshot).some((top) => top > 0)) {
      positions.set(entry, { ...scope(), ...snapshot });
    }
  };
  const restore = (): void => {
    const snapshot = pending;
    cancel();
    const { client, agent } = scope();
    if (
      !snapshot ||
      navigation.currentEntry?.key !== entry.key ||
      !ready() ||
      window.location.hash ||
      snapshot.client !== client ||
      snapshot.agent !== agent
    ) {
      return;
    }
    const { lanes, models } = panes();
    page.scrollTop = snapshot.page;
    const lanesPane = scrollingPane(lanes);
    const modelsPane = scrollingPane(models);
    if (lanesPane) lanesPane.scrollTop = snapshot.lanes;
    if (modelsPane) modelsPane.scrollTop = snapshot.models;
  };

  const stopNavigation = listen(navigation, "currententrychange", () => {
    if (navigation.currentEntry?.key === entry.key) return;
    save();
    stopNavigation();
    cancel();
  });
  // Whatever the user does before the data is there comes first.
  const passive = { capture: true, passive: true };
  const stopInput = pending
    ? [
        listen(page, "wheel", cancel, passive),
        listen(page, "pointerdown", cancel, passive),
        listen(window, "keydown", cancel, { capture: true }),
      ]
    : [];
  return {
    present() {
      if (pending && frame === undefined) frame = requestAnimationFrame(restore);
    },
    cancel,
    stop() {
      cancel();
      stopNavigation();
      stopInput.forEach((stop) => stop());
    },
  };
}
