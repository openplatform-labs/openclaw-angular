import { GatewayProtocolRequestError } from "@openclaw/gateway-client/browser";
import type { AuditRunInspectResult } from "@openclaw/gateway-protocol/schema/audit-run";
import { asOptionalRecord } from "@openclaw/normalization-core/record-coerce";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import type { GatewaySessionRow, SessionsListResult } from "@ui/api/types.ts";
import { INTERNAL_ACTIVITY_PATH_PARAM } from "@ui/app-route-paths.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { presentResult } from "@ui/e2e/activity-run-inspector.test-fixtures.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { waitForFast } from "@ui/test-helpers/wait-for.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  activityHello,
  activityResponse,
  all,
  attr,
  createActivityContext,
  find,
  inspectorHello,
  render,
  roster,
  text,
} from "./testing/activity-fixtures";
import { activityGateway, activityLocation, mountActivityPage } from "./testing/mount-page";

type ActivityGateway = ReturnType<typeof activityGateway>;
type CdsButtonElement = HTMLElementTagNameMap["cds-button"];

const RUN_BUTTON = ".run-inspector__pagination cds-button";
const button = (root: ParentNode, selector: string) =>
  root.querySelector<CdsButtonElement>(selector);
const feedRows = (root: HTMLElement) => all(root, "[data-activity-session]");
const receipts = (root: HTMLElement) => all(root, ".run-inspector__receipt-list li");
const isActivityRead = (method: string, params: unknown) =>
  method === "sessions.list" && asOptionalRecord(params)?.["source"] === "activity";

/** Renders until it holds. */
const settled = (assertion: () => void) =>
  waitForFast(() => {
    render();
    assertion();
  });

function answer(
  { current }: Pick<ActivityGateway, "current">,
  answers: (method: string, params: unknown) => unknown,
) {
  current().request.mockImplementation(
    async (method, params) => (await answers(method, params)) ?? activityResponse(method, params),
  );
}

function disconnect({ current }: ActivityGateway) {
  current().testOptions.onClose?.({ code: 1006, reason: "reconnecting", willRetry: true });
}

async function bindActivity(gateway: ActivityGateway) {
  const page = mountActivityPage(gateway.context, activityLocation());
  await settled(() => expect(feedRows(page.container).length).toBeGreaterThan(0));
  return page;
}

function missingRunResult(): AuditRunInspectResult {
  return {
    schemaVersion: 1,
    run: { runId: "run-1", status: "unknown" },
    identity: {
      state: "unknown",
      reasonCode: "run_not_found",
      missingEvidence: ["run.record"],
      remediation: [],
    },
    decisionDisplays: [],
    coverage: { state: "unknown", missingEvidence: ["run.record"] },
  };
}

function inspectorGateway(client: GatewayBrowserClient) {
  const { gateway } = activityGateway();
  const snapshot = { ...gateway.snapshot, client, phase: "connected", hello: inspectorHello() };
  // SAFETY: Static route tests only read the snapshot and register these observers.
  return {
    snapshot,
    connection: gateway.connection,
    eventLog: [],
    eventLogRevision: 0,
    subscribe: () => () => undefined,
    subscribeEventLog: () => () => undefined,
    subscribeEvents: () => () => undefined,
  } as unknown as ApplicationContext["gateway"];
}

const mountInspector = (context: ApplicationContext, search = "?view=run&run=run-1") =>
  mountActivityPage(context, activityLocation(search));

afterEach(() => {
  // In this order: a spy on a fake timer puts the fake one back.
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("ActivityPage gateway lifecycle", () => {
  it.each(["complete", "omitted"])(
    "keeps History rows on their read for a %s roster message body",
    async (body) => {
      const active: GatewaySessionRow = {
        key: "agent:main:roster",
        agentId: "main",
        sessionId: "roster-session",
        kind: "direct",
        label: "Roster task",
        updatedAt: 100,
        status: "running",
        hasActiveRun: true,
        activeRunIds: ["roster-run"],
      };
      const gateway = activityGateway();
      answer(gateway, (method) => (method === "sessions.list" ? roster([active]) : undefined));
      const { container } = await bindActivity(gateway);
      const title = () => text(container, ".activity-feed__session-title");
      const listReads = () =>
        gateway
          .current()
          .request.mock.calls.filter(([method, params]) => isActivityRead(method, params)).length;
      const historyReads = listReads();
      expect(title()).toBe("Roster task");
      vi.useFakeTimers();
      gateway.emitEvent("session.message", {
        sessionKey: active.key,
        agentId: "main",
        messageId: "roster-message",
        messageSeq: 2,
        session: { ...active, updatedAt: 400, label: "Unexpected History update" },
        ancestorSessions: [],
        ...(body === "complete" ? { message: { role: "assistant", content: "Ready" } } : {}),
      });
      await vi.advanceTimersByTimeAsync(10_000);
      render();
      expect(title()).toBe("Roster task");
      expect(listReads()).toBe(historyReads);
    },
  );

  it("reads what the address asks for, once", () => {
    const gateway = activityGateway();
    const { request } = gateway.current();
    answer(gateway, (method) => (method === "sessions.list" ? roster([]) : undefined));
    request.mockClear();
    mountActivityPage(gateway.context, activityLocation("?q=alpha"));
    expect(
      request.mock.calls.filter(
        ([method, params]) =>
          method === "sessions.list" && !asOptionalRecord(params)?.["activeOnly"],
      ),
    ).toEqual([["sessions.list", expect.objectContaining({ search: "alpha" }), expect.anything()]]);
  });

  it("keeps reading Activity across a session-scoped reconnect and clears it when read access is lost", async () => {
    const gateway = activityGateway();
    const { current } = gateway;
    const hello = { ...activityHello() };
    const withScopes = (scopes: string[]) => ({ ...hello, auth: { ...hello.auth!, scopes } });
    current().testOptions.onHello?.(withScopes(["operator.sessions.read"]));
    const { container } = await bindActivity(gateway);
    const rows = () => feedRows(container);
    expect(rows()).toHaveLength(2);

    disconnect(gateway);
    render();
    expect(rows()).toHaveLength(2);
    const refreshed = createDeferred<SessionsListResult>();
    answer(gateway, (method) => (method === "sessions.list" ? refreshed.promise : undefined));
    current().testOptions.onHello?.(withScopes(["operator.sessions.write"]));
    render();
    expect(rows()).toHaveLength(2);
    refreshed.resolve(
      roster([
        { key: "main", kind: "direct", updatedAt: 1, hasActiveRun: true, label: "Refreshed work" },
      ]),
    );
    await settled(() => expect(rows()).toHaveLength(1));
    expect(rows()[0]?.textContent).toContain("Refreshed work");

    current().testOptions.onHello?.(withScopes([]));
    render();
    expect(rows()).toHaveLength(0);
  });

  it.each(["sessions", "run"] as const)(
    "retires %s data when the account changes without a client or event-log reset",
    async (mode) => {
      const gateway = activityGateway();
      const { gateway: source, current } = gateway;
      if (mode === "run") {
        current().testOptions.onHello?.(inspectorHello());
      }
      let presenceVersion = 0;
      const attachAccount = (id: string) => {
        gateway.emitEvent("presence", {
          reset: true,
          version: ++presenceVersion,
          keys: ["self"],
          presence: [{ instanceId: current().instanceId, user: { id } }],
        });
        expect(source.snapshot.selfUser?.id).toBe(id);
      };
      attachAccount("reader-a");
      const result = presentResult("account-run");
      answer(gateway, (method) => (method === "audit.run.inspect" ? result : undefined));
      const { container } = mountActivityPage(
        gateway.context,
        activityLocation(mode === "run" ? "?view=run&run=account-run" : ""),
      );
      const visibleData = () => (mode === "run" ? receipts(container) : feedRows(container));
      await settled(() => expect(visibleData()).toHaveLength(mode === "run" ? 1 : 2));
      const stale = createDeferred<AuditRunInspectResult>();
      if (mode === "run") {
        current().request.mockImplementation(async () => stale.promise);
        button(container, RUN_BUTTON)?.click();
      }
      const replacement = createDeferred<AuditRunInspectResult | SessionsListResult>();
      answer(gateway, (method) =>
        method === "audit.run.inspect" || method === "sessions.list"
          ? replacement.promise
          : undefined,
      );
      const { client } = source.snapshot;
      const revision = source.eventLogRevision;

      attachAccount("reader-b");
      render();

      expect(source.snapshot.client).toBe(client);
      expect(source.eventLogRevision).toBe(revision);
      expect(visibleData()).toHaveLength(0);
      stale.resolve(result);
      await stale.promise;
      render();
      expect(visibleData()).toHaveLength(0);
      replacement.resolve(mode === "run" ? result : roster([]));
    },
  );

  it("retains inspected pages offline, refreshes them, and retires them on account change", async () => {
    const gateway = activityGateway();
    const { current } = gateway;
    current().testOptions.onHello?.(inspectorHello());
    const first = presentResult("retained-run");
    const receipt = first.decisionDisplays[0]!;
    const second = {
      ...first,
      decisionDisplays: [{ ...receipt, selectorId: "older-receipt" }],
      nextDecisionCursor: "older-cursor",
    };
    let inspection: Promise<AuditRunInspectResult> = Promise.resolve(first);
    answer(gateway, (method) => (method === "audit.run.inspect" ? inspection : undefined));
    const { container } = mountInspector(gateway.context, "?view=run&run=retained-run");
    const loadMore = () => button(container, RUN_BUTTON);
    await settled(() => expect(receipts(container)).toHaveLength(1));
    const nextPage = createDeferred<AuditRunInspectResult>();
    inspection = nextPage.promise;
    loadMore()?.click();
    render();
    expect(receipts(container)).toHaveLength(1);
    expect(loadMore()?.disabled).toBe(true);
    expect(loadMore()?.textContent).toContain("Loading");
    nextPage.resolve(second);
    await settled(() => expect(receipts(container)).toHaveLength(2));

    const stale = createDeferred<AuditRunInspectResult>();
    inspection = stale.promise;
    await settled(() => expect(loadMore()?.disabled).toBe(false));
    loadMore()?.click();
    disconnect(gateway);
    render();
    expect(receipts(container)).toHaveLength(2);
    expect(loadMore()?.disabled).toBe(true);
    stale.resolve({
      ...second,
      decisionDisplays: [{ ...receipt, selectorId: "stale-receipt" }],
    });

    const failedRefresh = createDeferred<AuditRunInspectResult>();
    inspection = failedRefresh.promise;
    current().testOptions.onHello?.(inspectorHello());
    render();
    expect(receipts(container)).toHaveLength(2);
    failedRefresh.reject(new Error("Run inspection refresh unavailable"));
    const retry = () => button(container, ".run-inspector__panel cds-button");
    await settled(() => expect(retry()?.textContent?.trim()).toBe("Retry inspection"));
    expect(text(container, '[role="alert"] h3')).toBe("Couldn’t inspect this run");
    expect(text(container, '[role="alert"] p')).toBe(
      "The Gateway didn’t return the requested identity details. The Run inspector doesn’t infer identity from Activity.",
    );
    expect(receipts(container)).toHaveLength(2);
    const refresh = createDeferred<AuditRunInspectResult>();
    inspection = refresh.promise;
    retry()?.click();
    render();
    expect(receipts(container)).toHaveLength(2);
    refresh.resolve({
      ...first,
      nextDecisionCursor: "fresh-cursor",
      decisionDisplays: [
        { ...receipt, action: { ...receipt.action, summary: "Fresh first-page evidence" } },
      ],
    });
    await settled(() => expect(container.textContent).toContain("Fresh first-page evidence"));
    expect(retry()).toBeNull();
    expect(receipts(container)).toHaveLength(2);
    inspection = Promise.resolve(second);
    await settled(() => expect(loadMore()?.disabled).toBe(false));
    loadMore()?.click();
    expect(current().request).toHaveBeenLastCalledWith(
      "audit.run.inspect",
      expect.objectContaining({ decisionCursor: "fresh-cursor" }),
      expect.anything(),
    );
    await settled(() => expect(loadMore()?.disabled).toBe(false));

    const replacement = createDeferred<AuditRunInspectResult>();
    inspection = replacement.promise;
    disconnect(gateway);
    current().testOptions.onHello?.(inspectorHello("activity-owner-b"));
    render();
    expect(receipts(container)).toHaveLength(0);
    replacement.resolve(first);
  });

  it("makes new receipt pages reachable after reconnecting an exhausted run", async () => {
    const gateway = activityGateway();
    const { current } = gateway;
    current().testOptions.onHello?.(inspectorHello());
    const first = presentResult("growing-run");
    delete first.nextDecisionCursor;
    const receipt = first.decisionDisplays[0]!;
    let inspection: AuditRunInspectResult = first;
    answer(gateway, (method) => (method === "audit.run.inspect" ? inspection : undefined));
    const { container } = mountInspector(gateway.context, "?view=run&run=growing-run");
    const loadMore = () => button(container, RUN_BUTTON);
    await settled(() => expect(receipts(container)).toHaveLength(1));
    expect(loadMore()).toBeNull();

    disconnect(gateway);
    render();
    expect(receipts(container)).toHaveLength(1);
    inspection = {
      ...first,
      decisionDisplays: [{ ...receipt, selectorId: "new-first-page" }],
      nextDecisionCursor: "fresh-cursor",
    };
    current().testOptions.onHello?.(inspectorHello());
    await settled(() => expect(receipts(container)).toHaveLength(2));
    expect(loadMore()?.textContent?.trim()).toBe("Load more receipts");
    await settled(() => expect(loadMore()?.disabled).toBe(false));

    inspection = {
      ...first,
      decisionDisplays: [receipt, { ...receipt, selectorId: "next-page" }],
    };
    loadMore()?.click();
    expect(current().request).toHaveBeenLastCalledWith(
      "audit.run.inspect",
      {
        runId: "growing-run",
        executionLimit: 50,
        decisionLimit: 50,
        decisionCursor: "fresh-cursor",
      },
      expect.anything(),
    );
    await settled(() => expect(receipts(container)).toHaveLength(3));
    expect(loadMore()).toBeNull();
  });

  it.each(["connected", "offline"] as const)(
    "clears run A evidence when selecting run B while %s, including after B fails",
    async (phase) => {
      const gateway = activityGateway();
      const { current } = gateway;
      current().testOptions.onHello?.(inspectorHello());
      const second = createDeferred<AuditRunInspectResult>();
      let inspection: Promise<AuditRunInspectResult> = Promise.resolve(presentResult("run-a"));
      answer(gateway, (method) => (method === "audit.run.inspect" ? inspection : undefined));
      const page = mountInspector(gateway.context, "?view=run&run=run-a");
      const { container } = page;
      await settled(() => expect(receipts(container)).toHaveLength(1));
      inspection = second.promise;
      const readOfB = [
        "audit.run.inspect",
        expect.objectContaining({ runId: "run-b" }),
        expect.anything(),
      ];
      if (phase === "offline") {
        disconnect(gateway);
        render();
        expect(receipts(container)).toHaveLength(1);
      }

      page.setRouteLocation(activityLocation("?view=run&run=run-b"));
      expect(receipts(container)).toHaveLength(0);
      if (phase === "offline") {
        expect(current().request).not.toHaveBeenCalledWith(...readOfB);
        current().testOptions.onHello?.(inspectorHello());
        render();
        expect(receipts(container)).toHaveLength(0);
      }
      expect(current().request).toHaveBeenCalledWith(...readOfB);
      second.reject(new Error("Run B inspection unavailable"));
      await settled(() =>
        expect(text(container, '[role="alert"] cds-button')).toBe("Retry inspection"),
      );
      expect(receipts(container)).toHaveLength(0);
    },
  );

  it("renders the safe-only inspection response through its route, with the way back", async () => {
    const request = vi.fn(async () => missingRunResult());
    const { container } = mountInspector(
      createActivityContext(inspectorGateway(createTestGatewayClient(request))),
    );
    await settled(() =>
      expect(text(container, ".run-inspector__result-state")).toContain("run_not_found"),
    );
    expect(request).toHaveBeenCalledWith(
      "audit.run.inspect",
      { runId: "run-1", decisionLimit: 50, executionLimit: 50 },
      { signal: expect.any(AbortSignal) },
    );
    expect(attr(container, ".activity-run-inspector-back", "href")).toBe("/activity");
  });

  it("stops the inspection of a run when the address leaves it, and ignores its late answer", async () => {
    const result = missingRunResult();
    const pending = createDeferred<AuditRunInspectResult>();
    const request = vi.fn(
      (method: string, _params: unknown, _options?: { signal?: AbortSignal }) =>
        method === "audit.run.inspect" ? pending.promise : Promise.resolve(roster([])),
    );
    const page = mountInspector(
      createActivityContext(inspectorGateway(createTestGatewayClient(request))),
    );
    const inspections = () =>
      request.mock.calls.filter(([method]) => method === "audit.run.inspect");
    expect(inspections()).toEqual([
      [
        "audit.run.inspect",
        { runId: "run-1", decisionLimit: 50, executionLimit: 50 },
        { signal: expect.any(AbortSignal) },
      ],
    ]);
    const signal = inspections()[0]?.[2]?.signal;
    expect(signal?.aborted).toBe(false);
    await settled(() =>
      expect(attr(page.container, ".run-inspector__panel", "data-status")).toBe("loading"),
    );

    page.setRouteLocation(activityLocation());

    expect(signal?.aborted).toBe(true);
    expect(find(page.container, ".run-inspector")).toBeNull();
    pending.resolve(result);
    await pending.promise;
    render();
    expect(find(page.container, ".run-inspector")).toBeNull();
    expect(inspections()).toHaveLength(1);
  });

  it("explains unavailable run inspection when the connected Gateway does not advertise it", async () => {
    const request = vi.fn(async (_method: string) => ({}));
    const source = inspectorGateway(createTestGatewayClient(request));
    Object.assign(source.snapshot.hello!, { features: { methods: ["status"], events: [] } });
    const { container } = mountInspector(createActivityContext(source));
    const panel = '.run-inspector__panel[role="status"]';
    await settled(() => expect(find(container, panel)).not.toBeNull());
    expect(request).not.toHaveBeenCalledWith("audit.run.inspect", expect.anything());
    expect(text(container, `${panel} h3`)).toBe("Run inspection unavailable on this Gateway");
    expect(find(container, `${panel} cds-button`)).toBeNull();
  });

  it.each(["missing scope in hello", "typed read denial"] as const)(
    "explains the required read access without a retry for %s",
    async (scenario) => {
      const callAllowed = scenario === "typed read denial";
      const request = vi.fn(async (_method: string) => {
        throw new GatewayProtocolRequestError({
          code: "FORBIDDEN",
          message: "Synthetic permission denied",
          details: {
            code: "MISSING_SCOPE",
            missingScope: "operator.read",
            requiredScopes: ["operator.read"],
          },
        });
      });
      const source = inspectorGateway(createTestGatewayClient(request));
      if (!callAllowed) {
        Object.assign(source.snapshot.hello!.auth!, { scopes: ["operator.sessions.read"] });
      }
      const { container } = mountInspector(createActivityContext(source));
      const alert = '.run-inspector__panel[role="alert"]';
      await settled(() => expect(find(container, alert)).not.toBeNull());
      expect(text(container, `${alert} h3`)).toBe("Read access required");
      expect(text(container, `${alert} p`)).toBe("You need read access to inspect this run.");
      expect(find(container, `${alert} cds-button`)).toBeNull();
      expect(request.mock.calls.filter(([method]) => method === "audit.run.inspect")).toHaveLength(
        callAllowed ? 1 : 0,
      );
    },
  );

  it.each([
    [
      "UI Gateway request",
      new GatewayRequestError({
        code: "INVALID_REQUEST",
        message: "decision cursor is no longer retained",
      }),
      "restart",
      true,
    ],
    [
      "unknown inspection method without a cursor",
      new GatewayRequestError({
        code: "INVALID_REQUEST",
        message: "unknown method: audit.run.inspect",
      }),
      "retry",
      false,
    ],
    [
      "unexpected admin scope without a cursor",
      new GatewayRequestError({
        code: "INVALID_REQUEST",
        message: "missing scope: operator.admin",
      }),
      "retry",
      false,
    ],
    [
      "non-invalid request",
      new GatewayProtocolRequestError({ code: "UNAVAILABLE", message: "gateway unavailable" }),
      "retry",
      true,
    ],
  ] as const)(
    "keeps a %s failure until explicit recovery",
    async (_label, error, recovery, hasCursor) => {
      const request = vi.fn((method: string) =>
        method === "audit.run.inspect" ? Promise.reject(error) : Promise.resolve({}),
      );
      const context = createActivityContext(inspectorGateway(createTestGatewayClient(request)));
      const page = mountInspector(
        context,
        `?view=run&run=run-1${hasCursor ? "&receipt=receipt-1&decision=cursor-1" : ""}`,
      );
      const label = recovery === "restart" ? "Restart inspection" : "Retry inspection";
      const action = '[role="alert"] cds-button';
      await settled(() => expect(text(page.container, action)).toBe(label));
      page.setRouteLocation(
        activityLocation(
          `?view=run&run=run-1&receipt=receipt-2${hasCursor ? "&decision=cursor-1" : ""}`,
        ),
      );
      const inspections = () =>
        request.mock.calls.filter(([method]) => method === "audit.run.inspect");
      expect(inspections()).toHaveLength(1);
      expect(text(page.container, '[role="alert"] h3')).toBe("Couldn’t inspect this run");
      expect(text(page.container, action)).toBe(label);

      button(page.container, action)?.click();
      if (recovery === "restart") {
        expect(context.navigate).toHaveBeenCalledWith("activity", {
          search: "?view=run&run=run-1",
        });
        expect(inspections()).toHaveLength(1);
      } else {
        expect(inspections()).toHaveLength(2);
      }
    },
  );
});

describe("ActivityPage query readiness", () => {
  it("keeps the current query loading when superseded requests settle", async () => {
    const gateway = activityGateway();
    answer(gateway, (method) => (method === "sessions.list" ? roster([]) : undefined));
    const page = mountActivityPage(gateway.context, activityLocation());
    const { container } = page;
    await settled(() => expect(find(container, ".activity-feed__empty")).not.toBeNull());
    const reads = Array.from({ length: 3 }, () => createDeferred<SessionsListResult>());
    let requestIndex = 0;
    answer(gateway, (method, params) =>
      isActivityRead(method, params)
        ? asOptionalRecord(params)?.["activeOnly"]
          ? roster([])
          : reads[requestIndex++]?.promise
        : undefined,
    );
    for (const query of ["alpha", "beta", "alpha"]) {
      page.setRouteLocation(activityLocation(`?q=${query}`));
    }
    expect(requestIndex).toBe(3);
    for (const read of reads.slice(0, 2)) {
      read.resolve(roster([]));
      await read.promise;
      await settled(() =>
        expect(find(container, '.activity-feed__loading[aria-busy="true"]')).not.toBeNull(),
      );
      expect(feedRows(container)).toHaveLength(0);
    }
    reads[2]?.resolve(roster([]));
    await settled(() => expect(find(container, ".activity-feed__loading")).toBeNull());
  });

  it("revalidates a denied Activity query on fresh hello and clears revoked rows", async () => {
    const gateway = activityGateway();
    const { current } = gateway;
    const denied = new GatewayRequestError({ code: "FORBIDDEN", message: "Activity denied" });
    const answerRead = (read: () => unknown) =>
      answer(gateway, (method, params) => (isActivityRead(method, params) ? read() : undefined));
    answerRead(() => Promise.reject(denied));
    const { container } = mountActivityPage(gateway.context, activityLocation());
    const alert = () => text(container, '[role="alert"]');
    await settled(() => expect(alert()).toContain("Activity denied"));
    const pending = createDeferred<SessionsListResult>();
    answerRead(() => pending.promise);
    current().testOptions.onHello?.(activityHello());
    await settled(() => expect(find(container, ".activity-feed__loading")).not.toBeNull());
    pending.resolve(
      roster([
        {
          key: "agent:main:recovered",
          agentId: "main",
          kind: "direct",
          label: "Recovered rows",
          updatedAt: Date.now(),
        },
      ]),
    );
    await settled(() => expect(feedRows(container)).toHaveLength(1));
    const [shown] = feedRows(container);
    const refresh = createDeferred<SessionsListResult>();
    answerRead(() => refresh.promise);
    gateway.emitEvent("sessions.changed", { reason: "sharing" });
    render();
    expect(feedRows(container)[0]).toBe(shown);
    expect(find(container, ".activity-feed__loading")).toBeNull();
    refresh.reject(denied);
    await settled(() => expect(feedRows(container)).toHaveLength(0));
    await settled(() => expect(alert()).toContain("Activity denied"));
  });
});

describe("ActivityPage person", () => {
  const person = {
    id: "person",
    name: "Synthetic person",
    identity: { type: "profile" as const, id: "person" },
  };
  const answerPerson = (gateway: ActivityGateway) =>
    answer(gateway, (method) =>
      method === "sessions.list"
        ? {
            ...roster([]),
            people: [{ identity: person.identity, label: person.name, sessionCount: 0 }],
          }
        : undefined,
    );

  it("opens a person from a readable address, also from the one the static host gives", async () => {
    const gateway = activityGateway();
    answerPerson(gateway);
    const path = encodeURIComponent("/activity/person");
    const { container } = mountActivityPage(
      gateway.context,
      activityLocation(`?${INTERNAL_ACTIVITY_PATH_PARAM}=${path}&time=30d`),
    );
    await settled(() =>
      expect(find(container, '[data-activity-identity="person"]')).not.toBeNull(),
    );
    expect(find(container, "app-hub-page-header")).toBeNull();
    expect(text(container, ".activity-feed__period-full")).toBe("Last 30 days");
  });

  it("expires presence without replacing its disclosure and stops when the page goes", async () => {
    const gateway = activityGateway();
    answerPerson(gateway);
    const page = mountActivityPage(gateway.context, activityLocation("", "/activity/person"));
    const { container } = page;
    await settled(() =>
      expect(find(container, '[data-activity-identity="person"]')).not.toBeNull(),
    );
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 0, 1, 12));
    const scheduledTimers = vi.spyOn(globalThis, "setTimeout");
    const clearedTimers = vi.spyOn(globalThis, "clearTimeout");
    let presenceVersion = 0;
    const publishPresence = (lastActivityAt: number) => {
      gateway.emitEvent("presence", {
        reset: true,
        version: ++presenceVersion,
        keys: ["synthetic-device"],
        presence: [{ user: person, host: "Synthetic device", ts: Date.now(), lastActivityAt }],
      });
      render();
    };
    publishPresence(Date.now() - 119_000);
    const identity = find(container, '[data-activity-identity="person"]')!;
    const presence = find(identity, ".activity-profile__presence")!;
    const trigger = find(presence, ".activity-profile__presence-trigger");
    expect(trigger).not.toBeNull();
    expect(presence.dataset["presence"]).toBe("active");
    expect(presence.textContent).toContain("Online");

    await vi.advanceTimersByTimeAsync(1_000);
    render();
    expect(presence.dataset["presence"]).toBe("idle");
    expect(presence.textContent).toContain("Idle for 2m");
    expect(find(container, '[data-activity-identity="person"]')).toBe(identity);
    expect(find(presence, ".activity-profile__presence-trigger")).toBe(trigger);

    publishPresence(Date.now());
    expect(presence.dataset["presence"]).toBe("active");
    const expiry = scheduledTimers.mock.calls.findLastIndex((call) => call[1] === 120_000);
    expect(expiry).toBeGreaterThanOrEqual(0);
    page.dispose();
    expect(clearedTimers).toHaveBeenCalledWith(scheduledTimers.mock.results[expiry]?.value);
    const scheduledCount = scheduledTimers.mock.calls.length;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(scheduledTimers).toHaveBeenCalledTimes(scheduledCount);
  });
});

describe("ActivityPage outlet", () => {
  it("is always ready and reads again what it shows", async () => {
    const gateway = activityGateway();
    const page = await bindActivity(gateway);
    expect(page.source()?.status()).toEqual({ kind: "ready" });
    const { request } = gateway.current();
    request.mockClear();
    page.source()?.reload?.();
    expect(request.mock.calls.some(([method, params]) => isActivityRead(method, params))).toBe(
      true,
    );
  });

  it("puts changed filters in the address", async () => {
    const gateway = activityGateway();
    const page = await bindActivity(gateway);
    find(page.container, "cds-search")?.dispatchEvent(
      new CustomEvent("cds-search-input", { detail: { value: "release" }, bubbles: true }),
    );
    await settled(() =>
      expect(gateway.context.navigate).toHaveBeenCalledExactlyOnceWith(
        "activity",
        expect.objectContaining({ pathname: "/activity", search: "?q=release" }),
      ),
    );
  });
});
