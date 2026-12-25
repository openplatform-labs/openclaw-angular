import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type { GatewaySessionRow, SessionsListResult } from "@ui/api/types.ts";
import { childSessionListQuery } from "@ui/lib/sessions/child-session-data.ts";
import { sessionsResult } from "@ui/lib/sessions/session-capability.test-support.ts";
import { isUnfinishedSubagent } from "@ui/pages/chat/chat-spawned-subagent.ts";
import { gatewayRequestError } from "@ui/test-helpers/gateway-errors.test-support.ts";
import { SESSION_MUTATION_TEST_METHODS } from "@ui/test-helpers/gateway-methods.ts";
import { expect, it, onTestFinished, vi } from "vitest";
import { provideUiDialogs } from "../../../core/dialogs/ui-dialogs";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import {
  button as dialogButton,
  installDialogDom,
  openModals,
} from "../../../shared/dialogs/testing/dialog-dom";
import { renderDialogPage } from "../../../shared/dialogs/testing/dialog-page";
import type { ChatPaneInputs } from "../../contracts/chat-pane";
import { flush, settle, waitFor } from "../../tools/cards/testing/settle";
import { mountView } from "../../tools/rich-cards/testing/mount-view";
import { componentOf } from "../shell/testing/screen";
import { ChatSubagentsPanel } from "./chat-subagents-panel";
import { SUBAGENT_PANE } from "./subagent-pane";
import { advance, connectBackground, recordOf } from "./testing/background-fixture";

/** Port of ui/src/pages/chat/components/chat-subagents-panel.test.ts. */
@Component({
  selector: "openclaw-chat-pane",
  template: "",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class PaneDouble {
  readonly paneId = input<string>();
  readonly presentationId = input<string>();
  readonly sessionKey = input<string>();
  readonly agentId = input<string>();
  readonly inputRegion = input<ChatPaneInputs["inputRegion"]>();
  readonly viewport = input<ChatPaneInputs["viewport"]>();
  readonly compact = input<boolean>();
  readonly active = input<boolean>();
  readonly presented = input<boolean>();
  readonly subagentReader = input<ChatPaneInputs["subagentReader"]>();
  readonly onPaneSessionChange = input<ChatPaneInputs["onPaneSessionChange"]>();
}

type Params = Readonly<Record<string, unknown>>;
type Mobile = boolean | undefined;
const deferred = <T = void>() => Promise.withResolvers<T>();
const parentKey = "agent:main:parent";

const history = (sessionId: unknown) => ({
  sessionId,
  messages: [],
  hasMore: false,
  totalMessages: 0,
});

function mountPanel(handler: (method: string, params?: unknown) => unknown, mobile?: boolean) {
  const request = vi.fn(handler);
  const connection = connectBackground(
    request,
    [
      ...SESSION_MUTATION_TEST_METHODS,
      "sessions.list",
      "sessions.subscribe",
      "sessions.unsubscribe",
      "sessions.messages.subscribe",
      "sessions.messages.unsubscribe",
      "chat.history",
    ],
    [
      provideUiDialogs(),
      { provide: SUBAGENT_PANE, useValue: lazyComponent(async () => PaneDouble) },
    ],
  );
  const { host: panel, set } = mountView(ChatSubagentsPanel, {
    sessionKey: parentKey,
    agentId: "main",
    presented: true,
    showRequest: undefined,
    mobile,
  });
  return {
    ...connection,
    panel,
    set,
    request,
    find: (selector: string) => panel.querySelector<HTMLButtonElement>(selector),
    waitForCount: (selector: string, count: number) =>
      waitFor(() => expect(panel.querySelectorAll(selector)).toHaveLength(count)),
    /** The conversation that the panel shows. */
    pane() {
      const element = panel.querySelector("openclaw-chat-pane");
      if (!element) {
        return null;
      }
      const pane = componentOf<PaneDouble>(element);
      return {
        element,
        sessionKey: pane.sessionKey(),
        agentId: pane.agentId(),
        viewport: pane.viewport(),
        back() {
          pane.subagentReader()?.onBack();
          flush();
        },
      };
    },
  };
}

const click = (element: HTMLElement | null | undefined) => {
  expect(element).toBeTruthy();
  element!.click();
  flush();
};

it("retains detail while hidden and applies a show request after its complete scope change", async () => {
  const key = (agentId: string) => `agent:${agentId}:subagent:child`;
  const child = (agentId: string, spawnedBy: string): GatewaySessionRow => ({
    key: key(agentId),
    agentId,
    sessionId: `${agentId}-child-session`,
    spawnedBy,
    kind: "direct",
    classification: "subagent",
    status: "done",
    sharingRole: "owner",
    updatedAt: 1,
  });
  const f = mountPanel((method, params) => {
    const values = recordOf(params);
    if (method === "sessions.list") {
      const spawnedBy = values["spawnedBy"];
      const rows =
        typeof spawnedBy === "string"
          ? [child(values["agentId"] === "worker" ? "worker" : "main", spawnedBy)]
          : [];
      return { ...sessionsResult(rows, 1), hasMore: false, nextOffset: null };
    }
    if (method === "chat.history") {
      return history(`${values["sessionKey"] === key("worker") ? "worker" : "main"}-child-session`);
    }
    if (method === "sessions.subscribe" || method === "sessions.unsubscribe") {
      return {};
    }
    throw new Error(`Unexpected method: ${method}`);
  });
  await waitFor(() => expect(f.find(".chat-subagents__open")).not.toBeNull());
  click(f.find(".chat-subagents__open"));
  await waitFor(() => expect(f.pane()?.sessionKey).toBe(key("main")));
  const retained = f.pane()!.element;

  f.set({ presented: false });
  expect(f.pane()?.element).toBe(retained);
  f.set({ presented: true });
  await settle();
  expect(f.pane()?.element).toBe(retained);

  f.set({ showRequest: () => key("worker"), sessionKey: "global", agentId: "worker" });
  await waitFor(() =>
    expect(f.pane()).toMatchObject({ sessionKey: key("worker"), agentId: "worker" }),
  );
  await waitFor(() =>
    expect(f.request).toHaveBeenCalledWith(
      "sessions.list",
      expect.objectContaining({ spawnedBy: "global", agentId: "worker" }),
    ),
  );
  f.pane()!.back();
  expect(f.pane()).toBeNull();
  f.set({ presented: false });
  f.set({ presented: true });
  await waitFor(() => expect(f.find(".chat-subagents__open")).not.toBeNull());
  expect(f.pane()).toBeNull();
});

const child = (id: string): GatewaySessionRow => ({
  key: `agent:worker:subagent:${id}`,
  agentId: "worker",
  sessionId: `session-${id}`,
  spawnedBy: parentKey,
  kind: "direct",
  classification: "subagent",
  status: "running",
  hasActiveRun: true,
  activeRunIds: [`run-${id}`],
  sharingRole: "owner",
  updatedAt: 1,
});
const finishedChild = (id: string, status: "done" | "failed" = "done"): GatewaySessionRow => ({
  ...child(id),
  status,
  hasActiveRun: false,
  activeRunIds: [],
});
const page = (rows: GatewaySessionRow[], extra: Partial<SessionsListResult> = {}) => ({
  ...sessionsResult(rows, 1),
  hasMore: false,
  nextOffset: null,
  ...extra,
});

function mountRows(
  rows: (params: Params) => GatewaySessionRow[],
  mobile?: boolean,
  handlers: {
    list?: (params: Params) => unknown;
    abort?: () => unknown;
    history?: () => unknown;
  } = {},
) {
  return mountPanel((method, params) => {
    const values = recordOf(params);
    if (method === "sessions.list") {
      if (!values["spawnedBy"]) {
        return page([]);
      }
      const working = (row: GatewaySessionRow) =>
        isUnfinishedSubagent(row) || row.status === "queued";
      const view = values["subagentView"];
      return (
        handlers.list?.(values) ??
        page(
          rows(values).filter((row) =>
            view === "working" ? working(row) : view === "finished" ? !working(row) : true,
          ),
        )
      );
    }
    if (method === "chat.history") {
      if (handlers.history) {
        return handlers.history();
      }
      const entries = rows(values);
      return history(
        (entries.find((row) => row.key === values["sessionKey"]) ?? entries.at(-1))?.sessionId,
      );
    }
    return method === "sessions.abort" ? (handlers.abort?.() ?? {}) : {};
  }, mobile);
}

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

const openSelector = (mobile: Mobile) =>
  mobile === true
    ? ".chat-subagents-mobile__open"
    : mobile === false
      ? ".subagents-desktop__open"
      : ".chat-subagents__open";

it("leaves mobile child history with the embedded transcript", async () => {
  const rows = Array.from({ length: 7 }, (_, index) => child(`mobile-${index}`));
  const getHistory = vi.fn(() => history(rows.at(-1)!.sessionId));
  const f = mountRows(() => rows, true, { history: getHistory });
  await f.waitForCount(".chat-subagents-mobile__open", 7);
  click(f.panel.querySelectorAll<HTMLButtonElement>(".chat-subagents-mobile__open")[6]);
  await waitFor(() => expect(f.pane()?.sessionKey).toBe(rows[6]!.key));
  await nextFrame();
  flush();
  expect(getHistory).not.toHaveBeenCalled();
  f.set({ mobile: false });
  await waitFor(() => expect(getHistory).toHaveBeenCalledTimes(1));
  expect(f.pane()?.sessionKey).toBe(rows[6]!.key);
});

it("leaves a warm roster on mobile without re-reading a finished detail", async () => {
  const row = finishedChild("finished");
  const read = vi.fn(() => history(row.sessionId));
  const f = mountRows(() => [row], false, { history: read });
  await f.waitForCount(openSelector(false), 1);
  const warm = f.sessions.observeList(childSessionListQuery(parentKey), () => undefined);
  onTestFinished(() => warm.dispose());
  click(f.find(openSelector(false)));
  await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
  await nextFrame();
  f.set({ mobile: true });
  await waitFor(() => expect(f.pane()?.viewport?.mergedChrome).toBe(true));
  await nextFrame();
  flush();
  expect(read).toHaveBeenCalledTimes(1);
});

it.each([false, true])(
  "files a child paused on sessions_yield as waiting on what it waits for (mobile=%s)",
  async (mobile) => {
    const idle = { status: undefined, hasActiveRun: false, activeRunIds: [], endedAt: 2 };
    const rows = [
      { ...child("background"), ...idle, subagentRunState: "paused", backgroundProcessCount: 1 },
      { ...child("paused"), ...idle, subagentRunState: "paused" },
      { ...child("delegating"), ...idle, subagentRunState: "paused", hasActiveSubagentRun: true },
    ] satisfies GatewaySessionRow[];
    const f = mountRows(() => rows, mobile);
    await f.waitForCount(openSelector(mobile), rows.length);
    const status = (id: string) => {
      const row = f.find(`[data-session-key="${child(id).key}"]`)!;
      const mark = row.querySelector("[data-status]");
      return mobile
        ? [mark!.getAttribute("data-status"), mark!.getAttribute("aria-label")]
        : [
            row.getAttribute("data-group"),
            row.querySelector(".subagents-desktop__status")!.textContent.trim(),
          ];
    };
    expect([status("background"), status("paused"), status("delegating")]).toEqual([
      ["waiting", "Running in background"],
      ["waiting", "Paused"],
      ["waiting", mobile ? "Waiting on subagents" : "Waiting for subagents"],
    ]);
  },
);

it("resynchronizes descendants when a retained panel switches presentation", async () => {
  const coordinator = child("coordinator");
  const reviewer = { ...child("reviewer"), spawnedBy: coordinator.key };
  coordinator.childSessions = [reviewer.key];
  const f = mountRows(
    (params) => (params["spawnedBy"] === parentKey ? [coordinator] : [reviewer]),
    true,
  );
  await f.waitForCount(".chat-subagents-mobile__open", 1);
  f.set({ mobile: false });
  await f.waitForCount(".subagents-desktop__open", 2);
  f.set({ mobile: true });
  await f.waitForCount(".chat-subagents-mobile__open", 1);
});

it.each([false, true])(
  "shows each child's model in the %s roster without guessing",
  async (mobile) => {
    const rows = [
      {
        ...child("named"),
        model: "model-a",
        modelProvider: "openai",
        activeModel: "model-a",
        activeModelProvider: "openai",
        modelDisplayName: "Model A",
        runtimeMs: 18_000,
      },
      {
        ...child("fallback"),
        model: "model-b",
        modelProvider: "openai",
        modelDisplayName: "Model B",
        activeModel: "model-c",
      },
      { ...finishedChild("done"), model: "model-d", modelProvider: "google" },
      {
        ...child("unknown"),
        activeModel: " ",
        modelDisplayName: " ",
        model: " ",
        runtimeMs: 12_000,
      },
      {
        ...child("rerouted"),
        model: "shared-id",
        modelProvider: "openai",
        modelDisplayName: "First provider's model",
        activeModel: "shared-id",
        activeModelProvider: "anthropic",
      },
    ] satisfies [GatewaySessionRow, ...GatewaySessionRow[]];
    const [named, fallback, done, unknown, rerouted] = rows;
    const f = mountRows(() => rows, mobile);
    await f.waitForCount(openSelector(mobile), rows.length);
    const text = (row: GatewaySessionRow) =>
      f.find(`[data-session-key="${row.key}"] ${openSelector(mobile)}`)?.textContent;
    const icon = (row: GatewaySessionRow) =>
      f.find(`[data-session-key="${row.key}"] .chat-subagents__model app-provider-icon`);
    const brand = (row: GatewaySessionRow) =>
      icon(row)?.querySelector("[data-provider-icon]")?.getAttribute("data-provider-icon");
    expect(brand(named)).toBe("codex");
    expect(brand(done)).toBe("gemini");
    expect(brand(rerouted)).toBe("claude");
    expect(icon(fallback)).toBeNull();
    expect(icon(unknown)).toBeNull();
    expect(text(named)).toMatch(/18s.*·.*Model A/su);
    expect(text(named)?.includes("Working for")).toBe(!mobile);
    expect(text(unknown)).toMatch(/Working for.*12s/su);
    expect(text(fallback)).toContain("model-c");
    expect(text(fallback)).not.toContain("Model B");
    expect(text(done)).toContain("model-d");
    expect(text(unknown)).not.toContain("·");
    expect(text(rerouted)).toContain("shared-id");
    expect(text(rerouted)).not.toContain("First provider's model");
  },
);

function rosterPage(rows: GatewaySessionRow[], offset: number, limit: number) {
  const window = rows.slice(offset, offset + limit);
  const next = offset + window.length;
  return page(window, {
    offset,
    totalCount: rows.length,
    hasMore: next < rows.length,
    nextOffset: next < rows.length ? next : null,
  });
}

it.each([undefined, false, true])(
  "shows working agents before finished history and pages the %s list on demand",
  async (mobile) => {
    const working = child("working");
    const finished = Array.from({ length: 21 }, (_, index) =>
      finishedChild(`finished-${index}`, index < 10 ? "failed" : "done"),
    );
    const preview = deferred();
    const secondPage = deferred();
    const pages: Array<{ offset: number; limit: number }> = [];
    const f = mountPanel((method, params) => {
      const values = recordOf(params);
      if (method === "sessions.list" && values["spawnedBy"] === parentKey) {
        if (values["subagentView"] === "working") {
          return page([working]);
        }
        const offset = Number(values["offset"] ?? 0);
        const limit = Number(values["limit"]);
        pages.push({ offset, limit });
        const result = rosterPage(finished, offset, limit);
        return offset === 0
          ? preview.promise.then(() => result)
          : offset === 10
            ? secondPage.promise.then(() => result)
            : result;
      }
      return method === "chat.history" ? history(String(values["sessionKey"])) : {};
    }, mobile);
    onTestFinished(() => {
      preview.resolve();
      secondPage.resolve();
    });
    const selector = openSelector(mobile);
    const more = () => f.find(".chat-subagents__more, .subagents-desktop__more");

    await f.waitForCount(selector, 1);
    expect(
      f.find(selector)?.closest<HTMLElement>("[data-session-key]")?.dataset["sessionKey"],
    ).toBe(working.key);
    preview.resolve();
    await f.waitForCount(selector, 11);
    expect(f.panel.textContent).toContain("10 loaded");
    expect(more()?.textContent).toContain("Show more finished agents");
    expect(pages).toEqual([{ offset: 0, limit: 10 }]);

    const last = finished.at(-1)!;
    f.set({ showRequest: () => last.key });
    await waitFor(() => expect(f.pane()?.sessionKey).toBe(last.key));
    f.pane()!.back();
    await waitFor(() => expect(f.pane()).toBeNull());

    click(more());
    await waitFor(() => expect(more()?.disabled).toBe(true));
    expect(f.panel.querySelectorAll(selector)).toHaveLength(11);
    secondPage.resolve();
    await f.waitForCount(selector, 21);
    expect(pages).toEqual([
      { offset: 0, limit: 10 },
      { offset: 10, limit: 10 },
    ]);
    click(more());
    await f.waitForCount(selector, 22);
    expect(f.panel.textContent).not.toContain(" loaded");
    expect(pages).toEqual([
      { offset: 0, limit: 10 },
      { offset: 10, limit: 10 },
      { offset: 0, limit: 30 },
    ]);
    expect(more()).toBeNull();

    click(f.find(selector));
    await waitFor(() => expect(f.pane()?.sessionKey).toBe(working.key));
  },
);

it.each([undefined, false, true])(
  "pages Finished directly while Working also has more in the %s list",
  async (mobile) => {
    const working = Array.from({ length: 101 }, (_, index) => child(`working-${index}`));
    const finished = Array.from({ length: 11 }, (_, index) => finishedChild(`finished-${index}`));
    const requests: unknown[] = [];
    const f = mountRows(() => [], mobile, {
      list: ({ subagentView, offset, limit }) => {
        requests.push([subagentView, limit]);
        return rosterPage(
          subagentView === "working" ? working : finished,
          Number(offset ?? 0),
          Number(limit),
        );
      },
    });
    await f.waitForCount(openSelector(mobile), 110);
    const more = (label: string) =>
      [
        ...f.panel.querySelectorAll<HTMLButtonElement>(
          ".chat-subagents__more, .subagents-desktop__more",
        ),
      ].find((item) => item.textContent.trim() === label);
    expect(more("Show more working agents")).toBeDefined();
    click(more("Show more finished agents"));
    await f.waitForCount(openSelector(mobile), 111);
    expect(f.find(`[data-session-key="${finished[10]!.key}"]`)).not.toBeNull();
    expect(requests).toEqual([
      ["working", 100],
      ["finished", 10],
      ["finished", 20],
    ]);
    expect(more("Show more working agents")).toBeDefined();
    expect(more("Show more finished agents")).toBeUndefined();
  },
);

it("identifies a working continuation without assigning its remaining rows to Done", async () => {
  const working = Array.from({ length: 101 }, (_, index) => child(`working-${index}`));
  const pages: Array<{ offset: number; limit: number }> = [];
  const failed = finishedChild("failed", "failed");
  const f = mountRows(() => [], false, {
    list: (params) => {
      if (params["subagentView"] === "finished") {
        return page([failed]);
      }
      const offset = Number(params["offset"] ?? 0);
      const limit = Number(params["limit"]);
      pages.push({ offset, limit });
      return rosterPage(working, offset, limit);
    },
  });
  const count = (group: string) =>
    f.find(`[aria-label="${group}"] .subagents-desktop__count`)?.textContent.trim();
  await f.waitForCount(openSelector(false), 101);
  expect(pages).toEqual([{ offset: 0, limit: 100 }]);
  const more = f.find(".subagents-desktop__more")!;
  expect(more.textContent.trim()).toBe("Show more working agents");
  expect(count("Active")).toBe("100 loaded");
  expect(count("Failed")).toBe("1 loaded");
  click(more);
  await f.waitForCount(openSelector(false), 102);
  expect(pages).toEqual([
    { offset: 0, limit: 100 },
    { offset: 0, limit: 200 },
  ]);
  expect(count("Active")).toBe("101");
  expect(f.find(".subagents-desktop__more")).toBeNull();
});

it.each([undefined, false, true])(
  "keeps the working row and Stop usable when a finished preview needs retry in the %s list",
  async (mobile) => {
    const working = child("active");
    const done = finishedChild("done");
    let attempts = 0;
    const f = mountRows(() => [], mobile, {
      list: (params) => {
        if (params["subagentView"] === "working") {
          return page([working]);
        }
        if (++attempts === 1) {
          throw gatewayRequestError("UNAVAILABLE", "Finished preview unavailable", {
            retryable: true,
          });
        }
        return page([done]);
      },
    });
    const selector = openSelector(mobile);
    const notice = () => f.find('[role="alert"]');
    await waitFor(() => expect(notice()?.textContent).toContain("Finished preview unavailable"));
    const retained = f.find(selector);
    expect(retained).not.toBeNull();
    const stop = f.find(
      ".subagents-desktop__stop, .chat-subagents-mobile__stop, .chat-subagents__stop",
    );
    expect(stop?.disabled).toBe(false);
    expect(f.panel.textContent).toContain("1 loaded");
    click(notice()!.querySelector<HTMLButtonElement>("button"));
    await f.waitForCount(selector, 2);
    expect(attempts).toBe(2);
    expect(f.find(selector)).toBe(retained);
    expect(notice()).toBeNull();
  },
);

it.each([undefined, false, true])(
  "retains the %s list through an observed refresh and recovers a failed read",
  async (mobile) => {
    const first = child("first");
    const last = child("last");
    const initial = deferred<SessionsListResult>();
    const revalidation = deferred<SessionsListResult>();
    const metrics = deferred();
    let phase: "initial" | "refresh" | "ready" = "initial";
    const f = mountPanel((method, params) => {
      const values = recordOf(params);
      if (method === "sessions.list") {
        if (!values["spawnedBy"] || values["subagentView"] === "finished") {
          return page([]);
        }
        return phase === "refresh"
          ? revalidation.promise
          : phase === "ready"
            ? page([first, last])
            : initial.promise;
      }
      return method === "chat.history" ? metrics.promise : {};
    }, mobile);
    onTestFinished(() => {
      initial.resolve(page([first, last]));
      revalidation.resolve(page([first, last]));
      metrics.resolve();
    });
    await waitFor(() => expect(f.find("[role=status]")).not.toBeNull());
    expect(f.find(openSelector(mobile))).toBeNull();
    initial.resolve(page([first, last]));
    await f.waitForCount(openSelector(mobile), 2);
    const retained = f.find(openSelector(mobile))!;
    retained.focus();
    phase = "refresh";
    const refresh = f.sessions.refreshList({
      ...childSessionListQuery(parentKey),
      subagentView: "working",
      force: true,
    });
    await waitFor(() => expect(f.find('[aria-busy="true"]')).not.toBeNull());
    expect(f.find(openSelector(mobile))).toBe(retained);
    expect(document.activeElement).toBe(retained);
    revalidation.reject(new Error("Child list read denied"));
    await refresh;
    await waitFor(() =>
      expect(f.find('[role="alert"]')?.textContent).toContain("Child list read denied"),
    );
    expect(f.find(openSelector(mobile))).toBeNull();
    phase = "ready";
    click(f.find('[role="alert"] button'));
    await f.waitForCount(openSelector(mobile), 2);
  },
);

it.each([undefined, false, true])(
  "retains an accepted empty %s list during event refresh",
  async (mobile) => {
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    const initial = deferred<SessionsListResult>();
    const refreshed = deferred<SessionsListResult>();
    const replacement = deferred<SessionsListResult>();
    let reads = 0;
    const f = mountRows(() => [], mobile, {
      list: (params) =>
        params["subagentView"] === "finished"
          ? page([])
          : ++reads === 1
            ? initial.promise
            : reads === 2
              ? refreshed.promise
              : replacement.promise,
    });
    onTestFinished(() => {
      initial.resolve(page([]));
      refreshed.resolve(page([]));
      replacement.resolve(page([]));
    });
    await advance();
    expect(f.find("[role=status]")).not.toBeNull();
    expect(f.find("app-panel-empty-state")).toBeNull();
    initial.resolve(page([]));
    await advance();
    const empty = f.find("app-panel-empty-state");
    expect(empty).not.toBeNull();
    f.publishEvent("sessions.changed", { sessionKey: parentKey, reason: "sharing" });
    await advance(5_000);
    expect(reads).toBe(2);
    expect(f.find('[aria-busy="true"]')).not.toBeNull();
    expect(f.find("app-panel-empty-state")).toBe(empty);
    expect(f.find('[aria-label="Loading…"]')).toBeNull();
    refreshed.resolve(page([]));
    await advance();
    expect(f.find("app-panel-empty-state")).toBe(empty);
    f.set({ sessionKey: "agent:main:replacement" });
    await advance();
    expect(f.find("app-panel-empty-state")).toBeNull();
    expect(f.find('[aria-label="Loading…"]')).not.toBeNull();
  },
);

function dialogs() {
  const dom = installDialogDom();
  onTestFinished(() => dom.restore());
  return dom;
}
const confirmButton = () => dialogButton("Stop subagent", openModals()[0]);

it.each([undefined, true])(
  "retries a rejected Stop from the %s notice and restores mobile feedback focus",
  async (mobile) => {
    const dom = dialogs();
    const row = child("retry");
    const f = mountRows(() => [row], mobile, {
      abort: () => {
        throw new Error("Stop denied by fixture");
      },
    });
    const dialogPage = await renderDialogPage(dom);
    const stopSelector = mobile ? ".chat-subagents-mobile__stop" : ".chat-subagents__stop";
    await f.waitForCount(stopSelector, 1);
    click(f.find(stopSelector));
    if (mobile) {
      await dialogPage.settle();
      confirmButton().click();
      await dialogPage.settle();
    }
    const retry = () => f.find('[role="alert"] button');
    await waitFor(() =>
      expect(f.find('[role="alert"]')?.textContent).toContain("Stop denied by fixture"),
    );
    if (mobile) {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      click(f.find(openSelector(mobile)));
      await waitFor(() => expect(f.pane()).not.toBeNull());
      f.pane()!.back();
      await waitFor(() => expect(document.activeElement).toBe(retry()));
    }
    click(retry());
    await waitFor(() => expect(f.find('[role="alert"]')).toBeNull());
    expect(f.find(openSelector(mobile))).not.toBeNull();
  },
);

it("keeps desktop row Stop feedback independent, preserves navigation, and releases it at acknowledgement", async () => {
  const rows = [child("first"), child("second")];
  const aborted = deferred<{ aborted: boolean }>();
  const revalidation = deferred<SessionsListResult>();
  let holdRefresh = false;
  const f = mountRows(() => rows, false, {
    list: () => (holdRefresh ? revalidation.promise : page(rows)),
    abort: () => aborted.promise,
  });
  onTestFinished(() => {
    aborted.resolve({ aborted: true });
    revalidation.resolve(page(rows));
  });
  const stops = () => f.panel.querySelectorAll<HTMLButtonElement>(".subagents-desktop__stop");
  await waitFor(() => expect(stops()).toHaveLength(2));
  const retainedStop = stops()[0]!;
  const retainedOpen = f.find(".subagents-desktop__open")!;
  click(retainedStop);
  await waitFor(() => expect(retainedStop.disabled).toBe(true));
  expect(stops()[1]!.disabled).toBe(false);
  await settle();
  click(retainedOpen);
  await waitFor(() => expect(f.pane(), "opens detail while Stop is held").not.toBeNull());
  f.pane()!.back();
  await waitFor(() => expect(f.pane()).toBeNull());
  expect(f.find(".subagents-desktop__open")).toBe(retainedOpen);
  holdRefresh = true;
  aborted.resolve({ aborted: true });
  await waitFor(() => expect(retainedStop.disabled).toBe(false));
  expect(f.find(".subagents-desktop__stop")).toBe(retainedStop);
  expect(f.find('[aria-busy="true"]'), "shows pending post-Stop refresh").not.toBeNull();
  revalidation.resolve(page(rows));
  await waitFor(() => expect(f.find('[aria-busy="true"]')).toBeNull());
});

it("does not redirect a mobile confirmation to a replacement run", async () => {
  const dom = dialogs();
  let row = child("confirm");
  const f = mountRows(() => [row], true, { abort: () => ({ aborted: true }) });
  const dialogPage = await renderDialogPage(dom);
  await f.waitForCount(".chat-subagents-mobile__stop", 1);
  click(f.find(".chat-subagents-mobile__stop"));
  await dialogPage.settle();
  const confirm = confirmButton();
  row = { ...row, activeRunIds: ["replacement-run"], updatedAt: 2 };
  await f.sessions.refreshList({
    ...childSessionListQuery(parentKey),
    subagentView: "working",
    force: true,
  });
  await f.waitForCount(".chat-subagents-mobile__stop", 1);
  confirm.click();
  await dialogPage.settle();
  expect(openModals()).toHaveLength(0);
  expect(f.request.mock.calls.filter(([method]) => method === "sessions.abort")).toEqual([]);
});

it.each(["parent", "hidden", "connection"] as const)(
  "retires held Stop feedback on %s replacement",
  async (replacement) => {
    const aborted = deferred<{ aborted: boolean }>();
    const f = mountRows(
      (params) => {
        const spawnedBy = typeof params["spawnedBy"] === "string" ? params["spawnedBy"] : parentKey;
        return [{ ...child(spawnedBy), spawnedBy }];
      },
      false,
      { abort: () => aborted.promise, history: () => history(`session-${parentKey}`) },
    );
    onTestFinished(() => aborted.resolve({ aborted: true }));
    const stop = () => f.find(".subagents-desktop__stop");
    await waitFor(() => expect(stop()).not.toBeNull());
    click(stop());
    await waitFor(() => expect(stop()!.disabled).toBe(true));
    if (replacement === "parent") {
      f.set({ sessionKey: "agent:main:replacement" });
    } else if (replacement === "hidden") {
      f.set({ presented: false });
      f.set({ presented: true });
    } else {
      f.publish({ phase: "reconnecting" });
      f.publish({ phase: "connected" });
    }
    await waitFor(() => expect(stop()?.disabled).toBe(false));
    aborted.resolve({ aborted: true });
    await settle();
    expect(f.find('[role="alert"]')).toBeNull();
    expect(stop()?.disabled).toBe(false);
  },
);

it("dismisses a confirmed deletion of the inspected incarnation while finished pages remain", async () => {
  const selected = child("selected-detail");
  const f = mountPanel((method, params) => {
    const query = recordOf(params);
    if (method === "sessions.list") {
      return query["subagentView"] === "finished"
        ? page([], { hasMore: true, nextOffset: 10, totalCount: 40 })
        : page(query["spawnedBy"] ? [selected] : []);
    }
    return method === "chat.history" ? history(selected.sessionId) : {};
  }, false);
  const open = ".subagents-desktop__open";
  await f.waitForCount(open, 1);
  click(f.find(open));
  await waitFor(() => expect(f.pane()?.sessionKey).toBe(selected.key));
  let phase: "confirmed" | "pending" = "confirmed";
  let deletedId = "previous-incarnation";
  const deletion = vi
    .spyOn(f.sessions, "deletionState")
    .mockImplementation((key, agent, id) =>
      key === selected.key && agent === selected.agentId && (!id || id === deletedId)
        ? phase
        : undefined,
    );
  onTestFinished(() => deletion.mockRestore());
  const notify = async () => {
    await f.sessions.refresh({ force: true });
    flush();
  };
  await notify();
  expect(f.pane()).not.toBeNull();
  deletedId = selected.sessionId!;
  phase = "pending";
  await notify();
  expect(f.pane()).not.toBeNull();
  phase = "confirmed";
  await notify();
  await waitFor(() => expect(f.pane()).toBeNull());
});

it("holds an off-page successor detail until its own generation is known", async () => {
  const successor = child("successor");
  const other = finishedChild("other");
  const wait = deferred<{ session: GatewaySessionRow }>();
  const started = deferred();
  const f = mountPanel((method, params) => {
    const query = recordOf(params);
    if (method === "sessions.list") {
      return query["subagentView"] === "finished"
        ? page([other], { hasMore: true, nextOffset: 1, totalCount: 20 })
        : page([]);
    }
    if (method === "sessions.describe" && query["key"] === successor.key) {
      started.resolve();
      return wait.promise;
    }
    return method === "chat.history" ? history(successor.sessionId) : {};
  }, false);
  onTestFinished(() => wait.resolve({ session: successor }));
  await f.waitForCount(".subagents-desktop__open", 1);
  f.set({ showRequest: () => successor.key });
  await started.promise;
  await waitFor(() => expect(f.pane()?.sessionKey).toBe(successor.key));
  const deletion = vi
    .spyOn(f.sessions, "deletionState")
    .mockImplementation((key, agent, id) =>
      key === successor.key && agent === successor.agentId && (!id || id === "old")
        ? "confirmed"
        : undefined,
    );
  onTestFinished(() => deletion.mockRestore());
  await f.sessions.refresh({ force: true });
  await f.sessions.refreshList({
    ...childSessionListQuery(parentKey, 10),
    subagentView: "finished",
    force: true,
  });
  flush();
  expect(f.pane()?.sessionKey).toBe(successor.key);
  wait.resolve({ session: successor });
  await settle();
  expect(f.pane()?.sessionKey).toBe(successor.key);
});
