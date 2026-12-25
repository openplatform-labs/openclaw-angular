import { GatewayProtocolRequestError } from "@openclaw/gateway-client/browser";
import { isRecord } from "@openclaw/normalization-core/record-coerce";
import type { CronCompactJob, CronJobsListResult } from "@ui/api/types.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type { ChatDetailsProps } from "@ui/pages/chat/components/chat-details-types.ts";
import { MAX_CACHED_CHAT_SESSIONS } from "@ui/pages/chat/session-cache.ts";
import { createApplicationGateway } from "@ui/test-helpers/application-context-fixtures.ts";
import {
  compactCronJobFixture,
  createCronJob,
  cronJobsListResponse,
} from "@ui/test-helpers/cron.ts";
import {
  createGatewayRequestMock,
  createTestGatewayClient,
} from "@ui/test-helpers/gateway-client.ts";
import { createActiveSessionPlacement } from "@ui/test-helpers/session-placement.ts";
import { expect, it, onTestFinished, vi } from "vitest";
import { flush, waitFor } from "../../tools/cards/testing/settle";
import { ChatDetailsDesktopComposition } from "./chat-details-desktop-composition";
import {
  DESKTOP_WORDS,
  detailsProps,
  mountDetailsPart,
  provideDetailsContext,
  stubAnimations,
} from "./testing/details-fixture";

/** Port of ui/src/pages/chat/components/chat-details-arrival.test.tsx. */
function mountDetails(overrides: Partial<ChatDetailsProps> = {}) {
  vi.useFakeTimers();
  onTestFinished(() => void vi.useRealTimers());
  stubAnimations();
  provideDetailsContext();
  return mountDetailsPart(
    ChatDetailsDesktopComposition,
    "props",
    detailsProps({
      sessionKey: "agent:main:arrival",
      selectedSession: { key: "agent:main:arrival", kind: "direct", sessionId: "arrival-1" },
      desktopPresentation: DESKTOP_WORDS,
      outputs: {
        artifacts: null,
        artifactsError: null,
        dashboard: undefined,
        dashboardError: null,
        onOpenArtifact: () => undefined,
        onViewAll: () => undefined,
        renderArtifactIcon: () => null,
        renderViewAllIcon: () => null,
      },
      progressCardInitialLoading: true,
      ...overrides,
    }),
    { presented: true },
  );
}

it("keeps a compact loading row only until the first session facts settle", () => {
  const view = mountDetails({ sessionFactsReady: false });
  expect(view.host.querySelector(".chat-details-desktop-loading")).not.toBeNull();
  view.update({ sessionFactsReady: true });
  expect(view.host.querySelector(".chat-details-desktop-loading")).toBeNull();
  view.update({
    sessionFactsReady: false,
    cachedDetails: { locale: "en", environment: { worktree: false } },
  });
  expect(view.host.querySelector(".chat-details-desktop-loading")).toBeNull();
});

it("keeps unknown and empty desktop Outputs and Progress quiet during slow reads", async () => {
  const view = mountDetails();
  expect(view.group("outputs")).toBeNull();
  expect(view.host.querySelector("app-panel-loading-skeleton")).toBeNull();
  expect(view.host.querySelector('[role="status"]')).toBeNull();
  await vi.advanceTimersByTimeAsync(500);
  view.update({ progressCardInitialLoading: false, progressCard: null });
  expect(view.host.querySelector('[role="status"]')).toBeNull();
  view.update({ progressCardInitialLoading: true });
  await vi.advanceTimersByTimeAsync(2_000);
  expect(view.host.querySelector('[role="status"]')).toBeNull();
  view.update({
    progressCardInitialLoading: false,
    progressCard: null,
    outputs: { ...view.initial.outputs!, artifacts: [], dashboard: null },
  });
  expect(view.host.querySelector('[role="status"]')).toBeNull();
  expect(view.group("outputs")).toBeNull();
  view.update({ outputs: { ...view.initial.outputs!, artifactsError: "Cannot load files" } });
  const outputs = view.group("outputs")!;
  expect(outputs.querySelector("summary")?.getAttribute("aria-expanded")).toBe("false");
  outputs.querySelector("summary")!.click();
  await vi.advanceTimersByTimeAsync(0);
  await waitFor(() => expect(view.group("outputs")?.textContent).toContain("Cannot load files"));
  view.update({
    outputs: { ...view.initial.outputs!, dashboard: { title: "Build report", onOpen() {} } },
    progressCard: {
      sessionKey: view.initial.sessionKey,
      revision: 1,
      updatedAt: 1,
      steps: [{ step: "Review the layout", status: "in_progress" }],
    },
  });
  expect(view.group("outputs")?.textContent).toContain("Build report");
  expect(view.host.textContent).toContain("Review the layout");
});

it("replaces cached progress after a failed child read settles", async () => {
  const progressCard = {
    sessionKey: "agent:main:arrival",
    revision: 1,
    updatedAt: 1,
    steps: [{ step: "Review the layout", status: "in_progress" as const }],
  };
  const view = mountDetails({
    connected: true,
    progressCardInitialLoading: false,
    progressCard,
    runActive: false,
    selectedSession: { key: progressCard.sessionKey, kind: "direct", status: "done", endedAt: 2 },
    cachedDetails: {
      locale: "en",
      progress: {
        revision: 1,
        updatedAt: 1,
        hasActiveRun: true,
        sessionStatus: "running",
        startedAt: 1,
        runtime: { known: true, connected: true, hasActiveSubagentRun: true },
      },
    },
  });
  await waitFor(() => expect(view.host.textContent).toContain("Waiting for delegated work"));
  view.update({ subagentSessionsUnavailable: true });
  await waitFor(() =>
    expect(view.host.textContent).toContain(t("sessionProgressCard.runtime.idle")),
  );
});

it("admits each real Environment content source without an empty section", async () => {
  const view = mountDetails();
  expect(view.group("environment")).toBeNull();
  view.update({
    environment: {
      uncommitted: {
        sessionKey: view.initial.sessionKey,
        files: [{ path: "example.ts", status: "modified", additions: 3, deletions: 1 }],
        additions: 3,
        deletions: 1,
      },
    },
  });
  await waitFor(() => expect(view.group("environment")?.textContent).toContain("Changes"));

  view.update({ environment: undefined });
  expect(view.group("environment")).toBeNull();
  view.update({ detailsWorkspace: { root: null, label: null, branch: "feature/arrival" } });
  expect(view.group("environment")?.textContent).toContain("feature/arrival");
  view.update({
    detailsWorkspace: undefined,
    selectedSession: {
      ...view.initial.selectedSession!,
      worktree: { id: "arrival-tree", branch: "feature/worktree", repoRoot: "/workspace/example" },
    },
  });
  expect(view.group("environment")?.textContent).toContain("Worktree");
  view.update({ selectedSession: view.initial.selectedSession });
  expect(view.group("environment")).toBeNull();
  view.update({
    selectedSession: {
      ...view.initial.selectedSession!,
      placement: createActiveSessionPlacement({
        runner: { kind: "device", status: "available" },
      }),
    },
  });
  expect(view.group("environment")?.textContent).toContain("worker:device");
});

async function advance() {
  await vi.advanceTimersByTimeAsync(0);
  flush();
}

function automationPage(name: string, count = 1): CronJobsListResult<CronCompactJob> {
  const page = cronJobsListResponse(
    Array.from({ length: count }, (_, index) =>
      createCronJob(`scheduled-${index}`, count === 1 ? name : `${name} ${index}`, {
        agentId: "main",
        updatedAtMs: 1,
        schedule: { kind: "every", everyMs: 600_000 },
      }),
    ),
  );
  return { ...page, snapshotRevision: name, jobs: page.jobs.map(compactCronJobFixture) };
}

function automationGateway(
  request: ReturnType<typeof createGatewayRequestMock>,
  scopes = ["operator.read"],
) {
  const { gateway, publish, publishEvent } = createApplicationGateway();
  publish({
    ...gateway.snapshot,
    client: createTestGatewayClient(request),
    phase: "connected",
    hello: { type: "hello-ok", protocol: 4, auth: { role: "operator", scopes } },
    assistantAgentId: "main",
    sessionKey: "agent:main:arrival",
  });
  return { gateway, publish, publishEvent };
}

it("retains cached and known native Subagents through hydration and failed refreshes", async () => {
  const remember = vi.fn<NonNullable<ChatDetailsProps["onDetailsSnapshot"]>>();
  const open = vi.fn();
  const view = mountDetails({
    selectedSession: undefined,
    subagentSessionsHydrated: true,
    onOpenSubagent: open,
    onOpenSubagents: open,
    onDetailsSnapshot: remember,
    cachedDetails: {
      locale: "en",
      subagents: {
        total: 1,
        rows: [{ key: "agent:main:subagent:review", label: "Review", status: "done" }],
        counts: [{ status: "done", count: 1 }],
      },
    },
  });
  const pending: Partial<ChatDetailsProps>[] = [
    {},
    { selectedSession: { key: view.initial.sessionKey, kind: "direct" } },
    { subagentSessions: [] },
    {
      subagentSessions: [
        {
          key: "agent:main:subagent:partial",
          kind: "direct",
          derivedTitle: "Partial child",
          parentSessionKey: view.initial.sessionKey,
        },
      ],
    },
    {
      subagentSessionsPending: true,
      subagentSessions: [
        { key: view.initial.sessionKey, kind: "direct" },
        {
          key: "agent:main:subagent:partial",
          kind: "direct",
          derivedTitle: "Partial child",
          parentSessionKey: view.initial.sessionKey,
        },
      ],
    },
  ];
  for (const facts of pending) {
    view.update(facts);
    await advance();
    expect(view.group("subagents")?.textContent).toContain("Review");
    view
      .group("subagents")!
      .querySelector<HTMLButtonElement>("button[data-subagent-session-key]")!
      .click();
    expect(open).not.toHaveBeenCalled();
    expect(remember).not.toHaveBeenCalled();
  }
  view.update({
    subagentSessionsPending: false,
    subagentSessionsUnavailable: true,
    subagentSessions: [
      { key: view.initial.sessionKey, kind: "direct" },
      {
        key: "agent:main:subagent:review",
        kind: "direct",
        label: "Known native review",
        parentSessionKey: view.initial.sessionKey,
      },
    ],
  });
  await advance();
  expect(view.group("subagents")?.textContent).toContain("Known native review");
  view.update({
    subagentSessionsPending: false,
    subagentSessionsUnavailable: false,
    subagentSessions: [{ key: view.initial.sessionKey, kind: "direct" }],
  });
  await advance();
  expect(view.group("subagents")).toBeNull();
  expect(remember).toHaveBeenCalledWith(
    expect.objectContaining({ subagents: { total: 0, rows: [], counts: [] } }),
  );
});

it.each(["empty", "unavailable", "unavailable-with-parent-facts"] as const)(
  "omits cached ordinary children while its live roster becomes %s",
  async (outcome) => {
    const remember = vi.fn<NonNullable<ChatDetailsProps["onDetailsSnapshot"]>>();
    const open = vi.fn();
    const view = mountDetails({
      selectedSession: undefined,
      onSessionSelect: open,
      onDetailsSnapshot: remember,
      cachedDetails: {
        locale: "en",
        subagents: {
          total: 1,
          counts: [{ status: "done", count: 1, listed: false }],
          rows: [
            {
              key: "agent:main:review",
              label: "Cached review",
              status: "done",
              listed: false,
            },
          ],
        },
      },
    });
    await advance();
    expect(view.group("subagents")).toBeNull();
    expect(remember).not.toHaveBeenCalled();
    view.update({
      selectedSession: { key: view.initial.sessionKey, kind: "direct" },
      subagentSessionsHydrated: true,
      subagentSessions: [],
    });
    await advance();
    expect(view.group("subagents")).toBeNull();
    expect(remember).not.toHaveBeenCalled();
    const parent = { key: view.initial.sessionKey, kind: "direct" as const };
    view.update(
      outcome === "empty"
        ? { subagentSessions: [parent] }
        : {
            subagentSessionsUnavailable: true,
            ...(outcome === "unavailable-with-parent-facts"
              ? {
                  subagentSessions: [
                    parent,
                    {
                      key: "agent:main:live-review",
                      kind: "direct",
                      label: "Known live review",
                      parentSessionKey: parent.key,
                      status: "done",
                    },
                  ],
                }
              : {}),
          },
    );
    await advance();
    expect(view.group("subagents")).toBeNull();
    expect(remember).toHaveBeenCalledWith(
      expect.objectContaining({
        subagents: {
          total: 0,
          rows: [],
          counts: [],
        },
      }),
    );
    expect(open).not.toHaveBeenCalled();
  },
);

it.each([false, true])(
  "keeps disclosure reset and restored preference: controlled=%s",
  async (controlled) => {
    const request = createGatewayRequestMock(() =>
      Promise.resolve(automationPage("Scheduled check")),
    );
    const onExpandedChange = vi.fn();
    const view = mountDetails({
      pullRequestsGateway: automationGateway(request).gateway,
      ...(controlled
        ? { desktopDisclosures: { expanded: { automations: false }, onExpandedChange } }
        : {}),
    });
    await advance();
    const summary = () => view.group("automations")!.querySelector("summary")!;
    expect(summary().getAttribute("aria-expanded")).toBe(controlled ? "false" : "true");
    if (!controlled) {
      summary().click();
      flush();
      expect(summary().getAttribute("aria-expanded")).toBe("false");
    }
    view.update({ selectedSession: undefined });
    view.update({ selectedSession: view.initial.selectedSession });
    await advance();
    expect(summary().getAttribute("aria-expanded")).toBe(controlled ? "false" : "true");
    expect(request).toHaveBeenCalledOnce();
    expect(onExpandedChange).not.toHaveBeenCalled();
  },
);

it("accepts one replacement-client page while its physical session row is restored", async () => {
  const retired = Promise.withResolvers<CronJobsListResult<CronCompactJob>>();
  const current = Promise.withResolvers<CronJobsListResult<CronCompactJob>>();
  const oldRequest = createGatewayRequestMock(() => retired.promise);
  const newRequest = createGatewayRequestMock(() => current.promise);
  const source = automationGateway(oldRequest);
  const view = mountDetails({ pullRequestsGateway: source.gateway });
  expect(oldRequest).toHaveBeenCalledOnce();
  const hello = source.gateway.snapshot.hello;
  const client = createTestGatewayClient(newRequest);
  source.publish({ ...source.gateway.snapshot, client, phase: "connecting", hello: null });
  view.update({ selectedSession: undefined });
  expect(newRequest).not.toHaveBeenCalled();
  source.publish({ ...source.gateway.snapshot, client, phase: "connected", hello });
  flush();
  expect(newRequest).toHaveBeenCalledOnce();
  view.update({ selectedSession: view.initial.selectedSession });
  expect(newRequest).toHaveBeenCalledOnce();

  retired.resolve(automationPage("Retired client automation"));
  await advance();
  expect(view.host.textContent).not.toContain("Retired client automation");
  current.resolve(automationPage("Replacement client automation"));
  await advance();
  expect(view.group("automations")?.textContent).toContain("Replacement client automation");
  expect(view.host.textContent).not.toContain("Retired client automation");
  expect(oldRequest).toHaveBeenCalledOnce();
  expect(newRequest).toHaveBeenCalledOnce();

  view.update({ selectedSession: { ...view.initial.selectedSession!, sessionId: "arrival-2" } });
  expect(view.group("automations")?.textContent).toContain("Replacement client automation");
  expect(newRequest).toHaveBeenCalledOnce();
});

it("pauses enabled session automations beyond the preview without opening them or sending chat", async () => {
  const jobs = Array.from({ length: 52 }, (_, index) =>
    createCronJob(`job-${index}`, `Watch ${String(index).padStart(2, "0")}`, {
      enabled: index === 50 || index === 51,
      schedule: { kind: "every", everyMs: 600_000 },
      configRevision: `revision-${index}`,
    }),
  );
  const pending = Promise.withResolvers<void>();
  const request = createGatewayRequestMock(async (method, params) => {
    if (!isRecord(params)) {
      throw new Error("Missing automation parameters");
    }
    if (method === "cron.list") {
      const offset = params["offset"] === 50 ? 50 : 0;
      const page = cronJobsListResponse(jobs.slice(offset, offset + 50), {
        total: jobs.length,
        offset,
        hasMore: offset === 0,
        nextOffset: offset === 0 ? 50 : null,
      });
      return params["compact"] ? { ...page, jobs: page.jobs.map(compactCronJobFixture) } : page;
    }
    await pending.promise;
    const job = jobs.find((item) => item.id === params["id"])!;
    job.enabled = isRecord(params["patch"]) && params["patch"]["enabled"] === true;
    job.configRevision = job.enabled ? "resumed" : "paused";
    job.updatedAtMs += 1;
    return job;
  });
  const { gateway, publishEvent } = automationGateway(request, ["operator.admin"]);
  const view = mountDetails({ pullRequestsGateway: gateway });
  await advance();
  const group = view.group("automations")!;
  const pause = view.screen.button(/Pause all/u);
  expect(group.textContent).not.toContain("Watch 50");
  pause.click();
  pause.click();
  await advance();
  expect(pause).toHaveProperty("disabled", true);
  expect(group.querySelector("summary")?.getAttribute("aria-expanded")).toBe("true");
  publishEvent({
    type: "event",
    event: "sessions.changed",
    payload: { reason: "archive", sessionKey: "agent:main:elsewhere" },
  });
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  onTestFinished(() => visibility.mockRestore());
  pending.resolve();
  await advance();
  visibility.mockReturnValue("visible");
  document.dispatchEvent(new Event("visibilitychange"));
  await advance();
  const pages = (compact: boolean) =>
    [0, 50].map((offset) => [
      "cron.list",
      expect.objectContaining({
        sessionKey: "agent:main:arrival",
        sessionAgentId: "main",
        compact,
        offset,
      }),
    ]);
  expect(request.mock.calls.map(([method, params]) => [method, params])).toEqual([
    ...pages(true),
    ...pages(false),
    [
      "cron.update",
      { id: "job-50", expectedConfigRevision: "revision-50", patch: { enabled: false } },
    ],
    [
      "cron.update",
      { id: "job-51", expectedConfigRevision: "revision-51", patch: { enabled: false } },
    ],
    ...pages(true),
  ]);
  expect(view.screen.query("button", /Pause all/u)).toBeNull();
  expect(group.textContent).toContain("Paused");
  const resume = view.screen.button(/Resume/u);
  request.mockClear();
  resume.click();
  resume.click();
  await advance();
  expect(request.mock.calls.map(([method, params]) => [method, params])).toEqual([
    ...pages(false),
    ["cron.update", { id: "job-50", expectedConfigRevision: "paused", patch: { enabled: true } }],
    ["cron.update", { id: "job-51", expectedConfigRevision: "paused", patch: { enabled: true } }],
    ...pages(true),
  ]);
  expect(jobs.filter((job) => job.enabled).map((job) => job.id)).toEqual(["job-50", "job-51"]);
  expect(view.screen.query("button", /Resume/u)).toBeNull();
  expect(view.screen.button(/Pause all/u)).toBeDefined();
});

it("keeps undo scoped across sessions and retries only outstanding changes in both directions", async () => {
  const schedule = { kind: "every", everyMs: 600_000 } as const;
  const jobs = [
    createCronJob("one", "First", { schedule }),
    createCronJob("two", "Second", { schedule }),
    createCronJob("off", "Already paused", { schedule, enabled: false }),
  ];
  const writes: string[] = [];
  const request = createGatewayRequestMock(async (method, params) => {
    if (!isRecord(params)) {
      throw new Error("Missing parameters");
    }
    if (method === "cron.list") {
      const page = cronJobsListResponse(jobs);
      return params["compact"] ? { ...page, jobs: jobs.map(compactCronJobFixture) } : page;
    }
    const job = jobs.find((item) => item.id === params["id"])!;
    const enabled = isRecord(params["patch"]) && params["patch"]["enabled"] === true;
    writes.push(job.id + (enabled ? ":on" : ":off"));
    if (writes.length === 2 || writes.length === 5) {
      throw new Error("Try again");
    }
    job.enabled = enabled;
    job.updatedAtMs += 1;
    job.configRevision = String(job.updatedAtMs);
    return job;
  });
  const { gateway, publish, publishEvent } = automationGateway(request, ["operator.admin"]);
  publish({ ...gateway.snapshot, selfUser: { id: "operator-one", name: "Operator" } });
  const view = mountDetails({ pullRequestsGateway: gateway });
  await advance();
  const click = async (name: RegExp) => {
    view.screen.button(name).click();
    await advance();
  };
  await click(/Pause all/u);
  expect(view.screen.get("alert").textContent).toMatch(/pause/u);
  expect(view.screen.button(/Resume/u)).toBeDefined();
  await click(/Pause all/u);
  expect(view.screen.query("alert")).toBeNull();
  for (let index = 0; index <= MAX_CACHED_CHAT_SESSIONS; index++) {
    view.update({ sessionKey: `agent:main:other-${index}` });
    await advance();
  }
  expect(view.screen.query("button", /Resume/u)).toBeNull();
  view.update({ sessionKey: view.initial.sessionKey });
  await advance();
  await click(/Resume/u);
  expect(view.screen.get("alert").textContent).toMatch(/resume/u);
  await click(/Resume/u);
  expect(view.screen.query("alert")).toBeNull();
  expect(writes).toEqual(["one:off", "two:off", "two:off", "one:on", "two:on", "two:on"]);
  await click(/Pause all/u);
  await click(/Resume/u);
  expect(writes.slice(6)).toEqual(["one:off", "two:off", "one:on", "two:on"]);
  await click(/Pause all/u);
  view.update({ pullRequestsGateway: undefined });
  await advance();
  const connected = gateway.snapshot;
  publish({ ...connected, phase: "reconnecting", selfUser: null });
  publishEvent({
    type: "event",
    event: "sessions.changed",
    payload: { reason: "reset", sessionKey: view.initial.sessionKey },
  });
  publish(connected);
  view.update({ pullRequestsGateway: gateway });
  await advance();
  expect(view.screen.link(/First/u)).toBeDefined();
  expect(view.screen.query("button", /Resume/u)).toBeNull();
});

it("does not resume edited, independently re-paused, or newly restricted jobs", async () => {
  let denyOnce = true;
  const jobs = ["changed", "paused", "restricted", "denied", "same"].map((id) =>
    createCronJob(id, id, { schedule: { kind: "every", everyMs: 600_000 }, canManage: true }),
  );
  const request = createGatewayRequestMock(async (method, params) => {
    if (!isRecord(params)) {
      throw new Error("Missing parameters");
    }
    if (method === "cron.list") {
      const page = cronJobsListResponse(jobs);
      return params["compact"] ? { ...page, jobs: jobs.map(compactCronJobFixture) } : page;
    }
    const job = jobs.find((item) => item.id === params["id"])!;
    if (job.id === "denied" && !job.enabled && denyOnce) {
      denyOnce = false;
      throw new GatewayProtocolRequestError({
        code: "FORBIDDEN",
        details: { code: "CRON_STREAM_APPROVAL_ENDED" },
      });
    }
    job.enabled = isRecord(params["patch"]) && params["patch"]["enabled"] === true;
    job.updatedAtMs += 1;
    job.configRevision = "after-pause";
    return job;
  });
  const { gateway, publish } = automationGateway(request, ["operator.write"]);
  const view = mountDetails({ pullRequestsGateway: gateway });
  await advance();
  view.screen.button(/Pause all/u).click();
  await advance();
  request.mockClear();
  for (const job of jobs) {
    if (job.id === "changed") {
      job.configRevision = "different";
    }
    if (job.id === "paused") {
      job.updatedAtMs += 2;
    }
    if (job.id === "restricted") {
      job.canManage = false;
    }
  }
  view.screen.button(/Resume/u).click();
  await advance();
  expect(
    request.mock.calls.filter(([method]) => method === "cron.update").map(([, params]) => params),
  ).toEqual([
    { id: "denied", expectedConfigRevision: "after-pause", patch: { enabled: true } },
    { id: "same", expectedConfigRevision: "after-pause", patch: { enabled: true } },
  ]);
  expect(view.screen.get("alert").textContent).toMatch(/resume/u);
  const restricted = jobs.find((job) => job.id === "restricted")!;
  jobs.splice(jobs.indexOf(restricted), 1);
  publish({ ...gateway.snapshot, client: createTestGatewayClient(request) });
  await advance();
  request.mockClear();
  view.screen.button(/Resume/u).click();
  await advance();
  expect(
    request.mock.calls.filter(([method]) => method === "cron.update").map(([, params]) => params),
  ).toEqual([{ id: "denied", expectedConfigRevision: "after-pause", patch: { enabled: true } }]);
  expect(view.screen.query("button", /Resume/u)).toBeNull();
  restricted.canManage = true;
  jobs.push(restricted);
  publish({ ...gateway.snapshot, client: createTestGatewayClient(request) });
  await advance();
  request.mockClear();
  view.screen.button(/Resume/u).click();
  await advance();
  expect(
    request.mock.calls.filter(([method]) => method === "cron.update").map(([, params]) => params),
  ).toEqual([
    { id: "restricted", expectedConfigRevision: "after-pause", patch: { enabled: true } },
  ]);
  expect(view.screen.query("button", /Resume/u)).toBeNull();
  expect(view.screen.query("alert")).toBeNull();
});

it.each(["inventory refresh", "access loss", "reconnect", "sharing", "denial"])(
  "pauses only manageable jobs and reports interrupted writes on %s",
  async (change) => {
    const schedule = { kind: "every", everyMs: 600_000 } as const;
    const mine = createCronJob("mine", "My watch", { schedule, canManage: true });
    const jobs = [
      mine,
      createCronJob("other", "Other watch", {
        schedule,
        canManage: change !== "inventory refresh",
      }),
    ];
    const pending = Promise.withResolvers<void>();
    const request = createGatewayRequestMock(async (method, params) => {
      if (method === "cron.list") {
        const page = cronJobsListResponse(jobs);
        return isRecord(params) && params["compact"]
          ? { ...page, jobs: jobs.map(compactCronJobFixture) }
          : page;
      }
      await pending.promise;
      if (change === "denial") {
        throw new GatewayProtocolRequestError({ code: "FORBIDDEN" });
      }
      mine.enabled =
        isRecord(params) && isRecord(params["patch"]) && params["patch"]["enabled"] === true;
      mine.configRevision = mine.enabled ? "resumed" : "paused";
      return mine;
    });
    const { gateway, publish, publishEvent } = automationGateway(request, [
      "operator.read",
      "operator.write",
    ]);
    const view = mountDetails({ pullRequestsGateway: gateway });
    await advance();
    view.screen.button(/Pause all/u).click();
    await advance();
    const connected = gateway.snapshot;
    if (change === "reconnect") {
      publish({ ...connected, phase: "reconnecting", hello: null });
    } else if (change === "sharing") {
      publishEvent({ type: "event", event: "sessions.changed", payload: { reason: "sharing" } });
    } else if (change === "access loss") {
      publish({
        ...gateway.snapshot,
        hello: {
          type: "hello-ok",
          protocol: 4,
          auth: { role: "operator", scopes: ["operator.read"] },
        },
      });
    }
    pending.resolve();
    await advance();
    if (change === "reconnect") {
      publish(connected);
    } else if (change === "inventory refresh") {
      publishEvent({ type: "event", event: "cron.inventory.changed" });
    }
    await advance();
    expect(
      request.mock.calls.filter(([method]) => method === "cron.update").map(([, params]) => params),
    ).toEqual([expect.objectContaining({ id: "mine", patch: { enabled: false } })]);
    expect(view.screen.link(/Other watch/u)).toBeDefined();
    expect(view.screen.query("alert") !== null).toBe(change !== "inventory refresh");
    expect(view.screen.query("button", /Pause all/u) !== null).toBe(
      change !== "access loss" && change !== "inventory refresh",
    );
    if (change === "sharing") {
      view.screen.button(/Resume/u).click();
      await advance();
      expect(mine.enabled).toBe(true);
      expect(view.screen.query("alert")).toBeNull();
    }
  },
);

it("keeps read-only automations visible and retires a pending pause on session change", async () => {
  const inventory = Promise.withResolvers<ReturnType<typeof cronJobsListResponse>>();
  const request = createGatewayRequestMock(async (_method, params) =>
    isRecord(params) && params["compact"] ? automationPage("Release watch") : inventory.promise,
  );
  const { gateway, publish } = automationGateway(request);
  const view = mountDetails({ pullRequestsGateway: gateway });
  await advance();
  expect(view.screen.link(/Release watch/u)).toBeDefined();
  expect(view.screen.query("button", /Pause all/u)).toBeNull();
  publish({
    ...gateway.snapshot,
    hello: {
      type: "hello-ok",
      protocol: 4,
      auth: { role: "operator", scopes: ["operator.admin"] },
    },
  });
  await advance();
  view.screen.button(/Pause all/u).click();
  await advance();
  expect(request).toHaveBeenCalledWith(
    "cron.list",
    expect.objectContaining({ compact: false }),
    expect.anything(),
  );
  view.update({
    sessionKey: "agent:main:other",
    selectedSession: { key: "agent:main:other", kind: "direct", sessionId: "other" },
  });
  await advance();
  inventory.resolve(cronJobsListResponse([createCronJob("scheduled-0", "Release watch")]));
  await advance();
  expect(request.mock.calls.some(([method]) => method === "cron.update")).toBe(false);
  expect(view.screen.button(/Pause all/u)).toHaveProperty("disabled", false);
  expect(view.screen.query("alert")).toBeNull();
});

it("resets reveals on physical identity changes without reapplying a pending reveal", async () => {
  const first = automationPage("Scheduled check", 51);
  first.limit = 200;
  first.jobs[50]!.name = "ZZZ Appended automation";
  const request = createGatewayRequestMock().mockResolvedValue(first);
  const view = mountDetails({ pullRequestsGateway: automationGateway(request).gateway });
  await advance();
  const group = () => view.group("automations")!;
  const count = () => group().querySelectorAll(".chat-summary__automation").length;
  const more = () => group().querySelector<HTMLButtonElement>(".chat-summary__automation-more")!;
  expect(count()).toBe(10);
  for (const expected of [20, 30, 40, 50]) {
    more().click();
    flush();
    expect(count()).toBe(expected);
    expect(request).toHaveBeenCalledOnce();
  }
  view.update({ progressCardInitialLoading: false });
  expect(count()).toBe(50);
  view.update({ selectedSession: undefined });
  view.update({ selectedSession: view.initial.selectedSession });
  await advance();
  expect(count()).toBe(10);
  for (const expected of [20, 30, 40, 50]) {
    more().click();
    flush();
    expect(count()).toBe(expected);
  }
  const button = more();
  button.focus();
  button.click();
  flush();
  expect(request).toHaveBeenCalledOnce();
  view.update({ selectedSession: undefined });
  view.update({ selectedSession: view.initial.selectedSession });
  expect(request).toHaveBeenCalledOnce();
  expect(count(), "without waiting for the reveal").toBe(10);

  await advance();
  expect(count()).toBe(10);
  expect(group().textContent).not.toContain("Appended automation");
  expect(request).toHaveBeenCalledOnce();

  for (const expected of [20, 30, 40, 50, 51]) {
    more().click();
    flush();
    expect(count()).toBe(expected);
    expect(request).toHaveBeenCalledOnce();
  }
  expect(group().textContent).toContain("Appended automation");
  view.update({ selectedSession: { ...view.initial.selectedSession!, sessionId: "arrival-2" } });
  await advance();
  expect(count()).toBe(10);
  expect(request).toHaveBeenCalledOnce();
});
