import { DestroyRef, type Injector, signal, untracked } from "@angular/core";
import { NearViewportObserver } from "@ui/components/near-viewport-observer.ts";
import type { BoardWidget } from "@ui/lib/board/types.ts";
import type { BoardWidgetAppViewState } from "@ui/lib/board/view-types.ts";
import { sameScope } from "../../../core/adapters/owner-context";

const REFRESH_LEAD_MS = 5_000;
const NEAR_VIEWPORT_PX = 600;
type AppViewMode = "cached" | "refresh" | "expired";
type ReadyAppView = Extract<BoardWidgetAppViewState, { status: "ready" }>;

export type AppViewCallbacks = {
  appViewGeneration(): number;
  widgetAppView(name: string, revision: number): Promise<BoardWidgetAppViewState>;
  refreshWidgetAppView(name: string, revision: number): Promise<BoardWidgetAppViewState>;
};

/** An app that was started for this widget is of no use for a widget with another key. */
const appViewKey = (sessionKey: string, widget: BoardWidget) =>
  [
    sessionKey,
    widget.name,
    widget.revision,
    widget.instanceId ?? "",
    widget.grantState,
  ].join("\0");

/**
 * Asks the gateway to start the app of a widget as soon as the widget is near the visible part of
 * the page, and to extend it before its time is over. While a new one is on its way the old one
 * stays, until its own time is over.
 *
 * Port of ui/src/components/board/board-mcp-app-lifecycle.ts.
 */
export function createBoardMcpAppLifecycle(
  host: {
    active(): boolean;
    connected(): boolean;
    sessionKey(): string;
    widget(): BoardWidget | undefined;
  },
  injector: Injector,
) {
  let state: BoardWidgetAppViewState | undefined;
  let loading = false;
  let callbacks: AppViewCallbacks | undefined;
  let appViewGeneration = 0;
  let key = "";
  let generation = 0;
  let renewalTimer: number | undefined;
  let expiryTimer: number | undefined;
  const visibility = new NearViewportObserver(NEAR_VIEWPORT_PX, visibilityChanged);
  const read = () => ({
    state,
    loading,
    active: host.active(),
    nearVisible: visibility.nearVisible,
  });
  const snapshot = signal(untracked(read), { equal: sameScope });

  injector.get(DestroyRef).onDestroy(() => {
    visibility.disconnect();
    reset();
    callbacks = undefined;
  });

  function publish(): void {
    if (untracked(host.connected)) {
      snapshot.set(untracked(read));
    }
  }

  function publishStale(): void {
    state = { status: "stale" };
    loading = false;
    publish();
  }

  function clearRenewal(): void {
    window.clearTimeout(renewalTimer);
    renewalTimer = undefined;
  }

  function clearExpiry(): void {
    window.clearTimeout(expiryTimer);
    expiryTimer = undefined;
  }

  function clearTimers(): void {
    clearRenewal();
    clearExpiry();
  }

  function reset(): void {
    clearTimers();
    generation += 1;
    key = "";
    appViewGeneration = 0;
    state = undefined;
    loading = false;
  }

  function visibilityChanged(): void {
    queueMicrotask(() => {
      if (host.connected()) {
        publish();
        sync();
      }
    });
    if (!visibility.nearVisible && !loading) {
      clearRenewal();
    }
  }

  function sync(): void {
    const widget = host.widget();
    if (!host.active() || !widget || widget.contentKind !== "mcp-app" || !callbacks) {
      clearRenewal();
      return;
    }
    if (!visibility.nearVisible) {
      if (!loading) {
        clearRenewal();
      }
      return;
    }
    if (loading) {
      return;
    }
    if (!state) {
      void load(widget, callbacks, "cached");
    } else if (
      state.status === "ready" &&
      renewalTimer === undefined &&
      expiryTimer === undefined
    ) {
      scheduleRenewal(widget, callbacks, state, false);
    }
  }

  async function load(
    widget: BoardWidget,
    requestCallbacks: AppViewCallbacks,
    mode: AppViewMode,
  ): Promise<void> {
    if (!host.active() || loading || !visibility.nearVisible) {
      return;
    }
    const requestKey = appViewKey(host.sessionKey(), widget);
    if (requestKey !== key) {
      return;
    }
    const requestGeneration = ++generation;
    const isCurrent = () => {
      const current = host.widget();
      return (
        host.connected() &&
        requestGeneration === generation &&
        key === requestKey &&
        current?.contentKind === "mcp-app" &&
        appViewKey(host.sessionKey(), current) === requestKey
      );
    };
    clearTimers();
    loading = true;
    const previousLease = mode === "refresh" && state?.status === "ready" ? state : null;
    if (mode === "expired") {
      state = undefined;
    }
    publish();
    if (previousLease) {
      expiryTimer = window.setTimeout(
        () => {
          expiryTimer = undefined;
          if (isCurrent()) {
            publishStale();
          }
        },
        Math.max(0, previousLease.expiresAtMs - Date.now()),
      );
    }
    let appView: BoardWidgetAppViewState;
    try {
      appView = await (mode === "cached"
        ? requestCallbacks.widgetAppView(widget.name, widget.revision)
        : requestCallbacks.refreshWidgetAppView(widget.name, widget.revision));
    } catch {
      appView = { status: "stale" };
    }
    if (!isCurrent()) {
      return;
    }
    if (appView.status === "stale" && previousLease && previousLease.expiresAtMs > Date.now()) {
      loading = false;
      publish();
      return;
    }
    clearTimers();
    state = appView;
    loading = false;
    if (appView.status === "ready") {
      scheduleRenewal(widget, requestCallbacks, appView, mode !== "cached");
    }
    publish();
  }

  function scheduleExpiry(widget: BoardWidget, appView: ReadyAppView): void {
    clearExpiry();
    const scheduledKey = key;
    expiryTimer = window.setTimeout(
      () => {
        expiryTimer = undefined;
        const current = host.widget();
        if (
          host.connected() &&
          key === scheduledKey &&
          current?.name === widget.name &&
          current.revision === widget.revision &&
          state?.status === "ready" &&
          state.viewId === appView.viewId &&
          state.expiresAtMs === appView.expiresAtMs
        ) {
          state = { status: "stale" };
          publish();
        }
      },
      Math.max(0, appView.expiresAtMs - Date.now()),
    );
  }

  function scheduleRenewal(
    widget: BoardWidget,
    requestCallbacks: AppViewCallbacks,
    appView: ReadyAppView,
    renewed: boolean,
  ): void {
    clearRenewal();
    if (!host.active()) {
      return;
    }
    const scheduledKey = key;
    const delayMs = appView.expiresAtMs - Date.now() - REFRESH_LEAD_MS;
    if (!visibility.nearVisible) {
      if (renewed && delayMs <= 0) {
        scheduleExpiry(widget, appView);
      }
      return;
    }
    if (delayMs <= 0) {
      // An app that is new and nearly over already would be asked for again and again.
      if (renewed) {
        scheduleExpiry(widget, appView);
      } else {
        void load(widget, requestCallbacks, "refresh");
      }
      return;
    }
    renewalTimer = window.setTimeout(() => {
      renewalTimer = undefined;
      const current = host.widget();
      if (
        host.connected() &&
        host.active() &&
        visibility.nearVisible &&
        key === scheduledKey &&
        current?.name === widget.name &&
        current.revision === widget.revision
      ) {
        void load(current, requestCallbacks, "refresh");
      }
    }, delayMs);
  }

  return {
    snapshot: snapshot.asReadonly(),
    /** After every rendering that may concern the app. `target` is the element of the widget. */
    synchronize(nextCallbacks: AppViewCallbacks | undefined, target: Element | null): void {
      const widget = host.widget();
      const isApp = widget?.contentKind === "mcp-app";
      callbacks = nextCallbacks;
      if (!isApp || !callbacks) {
        reset();
      } else {
        const nextKey = appViewKey(host.sessionKey(), widget);
        const nextGeneration = callbacks.appViewGeneration();
        if (nextKey !== key || nextGeneration !== appViewGeneration) {
          reset();
          key = nextKey;
          appViewGeneration = nextGeneration;
        }
      }
      if (!host.active()) {
        clearTimers();
      }
      if (target && host.active() && isApp) {
        visibility.observe(target);
      } else {
        visibility.disconnect();
      }
      sync();
      publish();
    },
    retry(): void {
      const widget = host.widget();
      if (host.active() && widget && callbacks) {
        void load(widget, callbacks, "refresh");
      }
    },
    /** The app says that its session is over. */
    expire(): void {
      const widget = host.widget();
      if (!widget || !callbacks) {
        return;
      }
      const wasLoading = loading;
      publishStale();
      if (host.active() && !wasLoading) {
        void load(widget, callbacks, "expired");
      }
    },
  };
}

export type BoardMcpAppLifecycle = ReturnType<typeof createBoardMcpAppLifecycle>;
