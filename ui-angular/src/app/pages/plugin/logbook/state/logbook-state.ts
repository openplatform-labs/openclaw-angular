import { DestroyRef, inject, signal } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { formatUiError, formatUiExternalText } from "@ui/lib/format-error.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import type {
  LogbookStatusPayload,
  LogbookTimelinePayload,
  LogbookUiState,
} from "@ui/pages/plugin/logbook-types.ts";
import { createVisiblePoll } from "../../../../core/adapters/visible-poll";
import { localDayKey } from "./logbook-days";

const FRAME_PREVIEW_CACHE_LIMIT = 48;
const POLL_INTERVAL_MS = 30_000;

type PendingAction = "capturePending" | "analysisPending" | "standupLoading" | "askLoading";
type LoadOptions = { day?: string; today?: boolean; silent?: boolean };

/**
 * The Logbook of one gateway connection, from ui/src/pages/plugin/logbook-state.ts. Call it in an
 * injection context. It polls while the document is visible, and drops every late answer once its
 * owner is destroyed.
 */
export function createLogbook(
  initialClient: GatewayBrowserClient | null,
  getRetired?: () => Promise<void>,
) {
  const state: LogbookUiState = {
    day: localDayKey(),
    status: null,
    timeline: null,
    loading: false,
    todayPending: false,
    error: null,
    framePreviews: new Map(),
    framePreviewFailed: new Set(),
    standup: null,
    standupLoading: false,
    askAnswer: null,
    askLoading: false,
    capturePending: false,
    analysisPending: false,
    analysisError: null,
  };
  let client = initialClient;
  let dayPinned = false;
  let backgroundRefresh: Promise<void> | null = null;
  let backgroundRefreshQueued = false;
  let dayLifetime = Promise.withResolvers<void>();
  let loadGeneration = 0;
  let errorOwner: "load" | "standupLoading" | "askLoading" = "load";
  const frameLoads = new Map<number, Promise<string | undefined>>();
  const actionToasts = new Map<PendingAction, AbortController>();

  // The state changes in place. Readers see it change only here, so a day that rolls over at
  // midnight keeps its cards until those of the new day are there.
  const revision = signal(0);
  const notify = () => revision.update((value) => value + 1);

  function dismissActionToast(action: PendingAction) {
    actionToasts.get(action)?.abort();
    actionToasts.delete(action);
  }

  function setError(error: string | null, owner: typeof errorOwner = "load") {
    state.error = error;
    errorOwner = owner;
  }

  function resetDay(day: string) {
    dismissActionToast("standupLoading");
    dayLifetime.resolve();
    dayLifetime = Promise.withResolvers<void>();
    state.day = day;
    state.timeline = null;
    state.standup = null;
    state.askAnswer = null;
    state.askLoading = false;
    if (errorOwner === "askLoading") {
      setError(null);
    }
  }

  async function load(options?: LoadOptions): Promise<void> {
    const current = client;
    const toToday = !options?.day && options?.today === true;
    if (!current || (toToday && state.todayPending)) {
      return;
    }
    if (options?.day) {
      dayPinned = true;
      if (options.day !== state.day) {
        resetDay(options.day);
      }
    } else if (toToday) {
      dayPinned = false;
    }
    const requestedDay = state.day;
    const statusAtStart = state.status;
    const generation = ++loadGeneration;
    const isCurrent = (day: string) =>
      client === current && generation === loadGeneration && state.day === day;
    const pinnedTimeline = dayPinned && state.status !== null;
    state.todayPending = toToday;
    if (!options?.silent) {
      state.loading = true;
      setError(null);
      notify();
    }
    try {
      const [statusResult, timelineResult] = await Promise.allSettled([
        current.request<LogbookStatusPayload>("logbook.status", {}),
        current
          .request<LogbookTimelinePayload>("logbook.timeline", { day: requestedDay })
          .then((result) => {
            // A chosen day does not wait for the status of the capture.
            if (pinnedTimeline && isCurrent(requestedDay)) {
              state.timeline = result;
              notify();
            }
            return result;
          }),
      ]);
      if (!isCurrent(requestedDay)) {
        return;
      }
      if (statusResult.status === "rejected") {
        throw statusResult.reason;
      }
      if (timelineResult.status === "rejected") {
        throw timelineResult.reason;
      }
      // A capture change that was confirmed meanwhile is newer than this answer.
      const status =
        state.status !== statusAtStart && state.status ? state.status : statusResult.value;
      state.status = status;
      if (!dayPinned && status.today !== state.day) {
        resetDay(status.today);
        const todayTimeline = await current.request<LogbookTimelinePayload>("logbook.timeline", {
          day: status.today,
        });
        if (!isCurrent(status.today)) {
          return;
        }
        state.timeline = todayTimeline;
      } else {
        state.timeline = timelineResult.value;
      }
      setError(null);
    } catch (error) {
      if (client === current && generation === loadGeneration) {
        setError(formatUiError(error));
      }
    } finally {
      if (client === current && generation === loadGeneration) {
        state.loading = false;
        state.todayPending = false;
        notify();
        drainRefresh();
      }
    }
  }

  function drainRefresh() {
    if (!backgroundRefreshQueued || state.loading || backgroundRefresh) {
      return;
    }
    backgroundRefreshQueued = false;
    void refreshSilently(true);
  }

  function refreshSilently(required = false): Promise<void> {
    if (!client) {
      return Promise.resolve();
    }
    if (state.loading || backgroundRefresh) {
      backgroundRefreshQueued ||= required;
      return backgroundRefresh ?? Promise.resolve();
    }
    const refresh = load({ silent: true });
    backgroundRefresh = refresh;
    void refresh.finally(() => {
      backgroundRefresh = null;
      drainRefresh();
    });
    return refresh;
  }

  /** Undefined when the action did not start, because one of its kind is still running. */
  function runAction(
    pending: PendingAction,
    run: (current: GatewayBrowserClient, isCurrent: () => boolean) => Promise<void>,
    settled?: () => void,
  ): Promise<void> | undefined {
    const current = client;
    if (!current || state[pending]) {
      return undefined;
    }
    const actionDay = dayLifetime;
    const routeLifetime = getRetired?.();
    const retainedStandup = state.standup !== null;
    const isCurrent = () =>
      client === current && (pending !== "askLoading" || actionDay === dayLifetime);
    state[pending] = true;
    dismissActionToast(pending);
    if (errorOwner === pending) {
      setError(null, pending);
    }
    notify();
    return (async () => {
      try {
        await run(current, isCurrent);
      } catch (error) {
        if (
          isCurrent() &&
          getRetired?.() === routeLifetime &&
          (pending !== "standupLoading" || dayLifetime === actionDay)
        ) {
          if (pending === "askLoading" || (pending === "standupLoading" && retainedStandup)) {
            setError(formatUiError(error), pending);
          } else {
            showActionToast(pending, error);
          }
        }
      } finally {
        if (isCurrent()) {
          state[pending] = false;
          notify();
          settled?.();
        }
      }
    })();
  }

  function showActionToast(action: Exclude<PendingAction, "askLoading">, error: unknown) {
    if (action === "analysisPending") {
      state.analysisError = null;
    }
    const title = {
      capturePending: "logbook.actions.captureUnconfirmed",
      analysisPending: "logbook.actions.analysisUnconfirmed",
      standupLoading: "logbook.standup.unavailable",
    }[action];
    const toast = new AbortController();
    actionToasts.set(action, toast);
    showToast({
      severity: "error",
      message: t(title),
      signal: toast.signal,
      description: error == null ? undefined : formatUiError(error) || undefined,
    });
  }

  const poll = createVisiblePoll(POLL_INTERVAL_MS, () => void refreshSilently());
  if (client) {
    poll.start();
  }
  inject(DestroyRef).onDestroy(() => {
    dayLifetime.resolve();
    for (const toast of actionToasts.values()) {
      toast.abort();
    }
    actionToasts.clear();
    client = null;
    backgroundRefreshQueued = false;
  });

  return {
    /** Without a connection nothing can be asked. The next connection brings its own Logbook. */
    offline: initialClient === null,
    /** Resolves when another day is shown. */
    get dayRetired(): Promise<void> {
      return dayLifetime.promise;
    },
    /** Tracked by templates, computeds and effects. Read its fields there, never keep it. */
    get state(): Readonly<LogbookUiState> {
      revision();
      return state;
    },
    reportError(error: unknown): void {
      setError(formatUiError(error));
      notify();
    },
    load,
    /** The picture as a data address, or undefined when there is none. Failures are not retried. */
    loadFrame(frameId: number): Promise<string | undefined> {
      const current = client;
      if (!current || state.framePreviewFailed.has(frameId)) {
        return Promise.resolve(undefined);
      }
      const preview = state.framePreviews.get(frameId);
      if (preview !== undefined) {
        return Promise.resolve(preview);
      }
      const pending = frameLoads.get(frameId);
      if (pending) {
        return pending;
      }
      const result = (async () => {
        try {
          const payload = await current.request<{ base64: string; format: string }>(
            "logbook.frame",
            { frameId },
          );
          if (client !== current) {
            return undefined;
          }
          if (state.framePreviews.size >= FRAME_PREVIEW_CACHE_LIMIT) {
            const oldest = state.framePreviews.keys().next().value;
            if (oldest !== undefined) {
              state.framePreviews.delete(oldest);
            }
          }
          const source = `data:image/${payload.format};base64,${payload.base64}`;
          state.framePreviews.set(frameId, source);
          return source;
        } catch {
          if (client === current) {
            state.framePreviewFailed.add(frameId);
          }
          return undefined;
        } finally {
          if (client === current) {
            frameLoads.delete(frameId);
            notify();
          }
        }
      })();
      frameLoads.set(frameId, result);
      return result;
    },
    setCapturePaused(paused: boolean): Promise<void> | undefined {
      return runAction("capturePending", async (current, isCurrent) => {
        const status = await current.request<LogbookStatusPayload>("logbook.capture.set", {
          paused,
        });
        if (isCurrent()) {
          state.status = status;
        }
      });
    },
    analyze(): Promise<void> | undefined {
      return runAction(
        "analysisPending",
        async (current, isCurrent) => {
          const result = await current.request<{ started: boolean; reason?: string }>(
            "logbook.analyze.now",
            {},
          );
          if (isCurrent()) {
            state.analysisError = result.started ? null : formatUiExternalText(result.reason);
          }
        },
        () => void refreshSilently(true),
      );
    },
    standup(refresh: boolean): Promise<void> | undefined {
      return runAction("standupLoading", async (current, isCurrent) => {
        const requestedDay = state.day;
        const standup = await current.request<NonNullable<LogbookUiState["standup"]>>(
          "logbook.standup",
          { day: requestedDay, refresh },
        );
        if (isCurrent() && state.day === requestedDay) {
          state.standup = standup;
        }
      });
    },
    ask(input: string): Promise<void> | undefined {
      const question = input.trim();
      if (!question) {
        return undefined;
      }
      return runAction("askLoading", async (current, isCurrent) => {
        state.askAnswer = null;
        const payload = await current.request<{ answer: string }>("logbook.ask", {
          day: state.day,
          question,
        });
        if (isCurrent()) {
          state.askAnswer = payload.answer;
        }
      });
    },
  };
}

export type LogbookModel = ReturnType<typeof createLogbook>;
