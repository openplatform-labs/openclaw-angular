import { routeIdFromPath } from "@ui/app-route-paths.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { cancelLayout, scheduleLayout } from "@ui/lib/layout-frame.ts";
import { listen } from "@ui/lib/reactive/listener.ts";

/*
 * Replaces ui/src/pages/activity/chat-return.ts, which expects the entry of the chat in the history
 * as soon as navigate() returns. The router writes it later.
 */

type ChatReturn = {
  /** The row that opened the chat. */
  readonly row: string;
  /** Key of the entry that it was opened from. */
  readonly entry: string;
  readonly top: number;
  readonly scope: number;
};
type PendingReturn = ChatReturn & { readonly cancel: () => void };

const pending = new WeakMap<ApplicationContext, PendingReturn>();
let stopOpening = () => {};

/** What scrolls: the list on a large screen, the page on a small one. */
function reader(element: Element): Element | null {
  const feed = element.closest(".activity-feed__main");
  return feed && getComputedStyle(feed).overflowY === "auto"
    ? feed
    : element.closest("main.content");
}

/** Opens the chat of a row, and remembers the row for the way back from it. */
export function openActivityChat(
  context: ApplicationContext,
  row: string,
  origin: Element,
  options: Parameters<ApplicationContext["navigate"]>[1],
): void {
  const { navigation } = globalThis;
  const activity = navigation?.currentEntry;
  const top = reader(origin)?.scrollTop;
  stopOpening();
  if (activity && top !== undefined) {
    const scope = gatewayPresentationScope(context.gateway).key;
    stopOpening = listen(navigation, "currententrychange", () => {
      const chat = navigation.currentEntry;
      if (chat?.key === activity.key) {
        return;
      }
      stopOpening();
      if (chat && chat.index === activity.index + 1 && isChat(context, chat)) {
        awaitReturn(context, chat.key, { row, entry: activity.key, top, scope });
      }
    });
  }
  context.navigate("chat", options);
}

function isChat({ basePath }: ApplicationContext, { url }: NavigationHistoryEntry): boolean {
  return url !== null && routeIdFromPath(new URL(url).pathname, basePath) === "chat";
}

/** Counts only as a return when it goes from the chat straight to the entry before it. */
function awaitReturn(context: ApplicationContext, chat: string, position: ChatReturn): void {
  const { navigation } = globalThis;
  const stop = listen(navigation, "currententrychange", () => {
    const current = navigation.currentEntry?.key;
    if (current === chat) {
      return;
    }
    stop();
    if (current !== position.entry) {
      return;
    }
    // Whatever the user does before the rows are there comes first.
    const passive = { capture: true, passive: true };
    const stops = [
      listen(navigation, "currententrychange", () => {
        if (navigation.currentEntry?.key !== position.entry) {
          cancel();
        }
      }),
      listen(window, "wheel", () => cancel(), passive),
      listen(window, "pointerdown", () => cancel(), passive),
      listen(window, "keydown", () => cancel(), { capture: true }),
    ];
    const cancel = () => {
      pending.delete(context);
      stops.forEach((stopListening) => stopListening());
    };
    pending.set(context, { ...position, cancel });
  });
}

/** After a navigation the shell gives the focus to the main region, unless something has it. */
function focusIsFree(link: HTMLElement): boolean {
  const { activeElement, body } = document;
  return activeElement === body || activeElement === link.closest("main");
}

/** Call it when the link of a row is there: after a return it gets its place and the focus again. */
export function presentActivityLink(
  context: ApplicationContext,
  row: string,
  link: HTMLElement,
): (() => void) | undefined {
  const position = pending.get(context);
  if (position?.row !== row || !(link instanceof HTMLAnchorElement)) {
    return undefined;
  }
  scheduleLayout(link, () => {
    const pane = reader(link);
    if (!pane || !link.isConnected || pending.get(context) !== position) {
      return undefined;
    }
    position.cancel();
    if (
      globalThis.navigation?.currentEntry?.key !== position.entry ||
      gatewayPresentationScope(context.gateway).key !== position.scope ||
      !focusIsFree(link)
    ) {
      return undefined;
    }
    return () => {
      pane.scrollTop = position.top;
      link.focus({ preventScroll: true });
    };
  });
  return () => cancelLayout(link);
}
