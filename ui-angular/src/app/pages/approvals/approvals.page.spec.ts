import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { retainGatewayResponsePayload } from "@openclaw/gateway-client/protocol-request";
import type {
  ApprovalHistoryResult,
  ExecApprovalGrantsListResult,
  ExecApprovalStandingGrant,
} from "@openclaw/gateway-protocol";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { i18n } from "@ui/i18n/index.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
} from "@ui/test-helpers/application-context-fixtures.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { APPLICATION_GATEWAY } from "../../core/gateway/gateway.service";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { ROUTE_PAGE, type RoutePageSource } from "../../shell/outlet/route-page";
import { installToasts } from "../agents/state/testing/page-root";
import { ApprovalsPage } from "./approvals.page";

const historyList = ".approval-log";
const grantsSection = "app-settings-section";
const loadMore = ".approval-more button";
const revokeButton = ".standing-grants__revoke";
const oldAutomation = "Old Gateway automation";
const currentAutomation = "Current Gateway automation";

const operatorHello = (scopes?: string[], recoveryScope?: string) =>
  // SAFETY: the page reads only the rights of the connection.
  ({
    auth: { role: "operator", scopes, recoveryScope },
  }) as unknown as ApplicationGatewaySnapshot["hello"];

const standingGrant = (name: string): ExecApprovalStandingGrant => ({
  grantId: "grant-1",
  mintedByApprovalId: "approval-1",
  agentId: "main",
  cronJobId: "job-1",
  cronJobName: name,
  command: "id -un",
  cwd: null,
  createdAtMs: 1_000,
  expiresAtMs: null,
  revokedAtMs: null,
  revokedBy: null,
  lastUsedAtMs: null,
  useCount: 3,
});
const grantReply = (name: string) => ({ grants: [standingGrant(name)] });

const terminal = (id: string, resolvedAtMs: number): ApprovalHistoryResult["items"][number] => ({
  id,
  status: "denied",
  presentation: { kind: "exec", commandText: `echo ${id}`, allowedDecisions: ["deny"] },
  urlPath: `/approve/${id}`,
  createdAtMs: resolvedAtMs - 1_000,
  expiresAtMs: resolvedAtMs + 60_000,
  resolvedAtMs,
  decision: "deny",
  reason: "user",
  source: { agentId: "main", sessionKey: "agent:main:test" },
  resolver: { kind: "device", id: "reviewer-device" },
});
const historyReply = (id: string, time: number, nextCursor?: string) => ({
  items: [terminal(id, time)],
  ...(nextCursor ? { nextCursor } : {}),
});

function replyOnce(...values: unknown[]) {
  const reply = vi.fn();
  for (const value of values) reply.mockResolvedValueOnce(value);
  return reply;
}

function waitFor<T>(assertion: () => T): Promise<T> {
  return vi.waitFor(
    () => {
      TestBed.tick();
      return assertion();
    },
    { interval: 1 },
  );
}

function createPage({
  history = () => Promise.resolve({ items: [] }),
  hello = null,
  grants = () => Promise.resolve({ grants: [] }),
  revoke,
  phase = "connected",
}: {
  history?: (method: string, params?: unknown) => unknown;
  hello?: ApplicationGatewaySnapshot["hello"];
  grants?: () => unknown;
  revoke?: () => unknown;
  phase?: ApplicationGatewaySnapshot["phase"];
} = {}) {
  const request = vi.fn(async (method: string, params?: unknown) =>
    method === "exec.approval.grants.list"
      ? grants()
      : method === "exec.approval.grants.revoke" && revoke
        ? revoke()
        : history(method, params),
  );
  const source = createApplicationGateway(
    createApplicationGatewaySnapshot({ phase, client: createTestGatewayClient(request), hello }),
  );
  let route: RoutePageSource | undefined;
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_GATEWAY, useValue: source.gateway },
      {
        provide: ROUTE_PAGE,
        useValue: {
          location: signal({ pathname: "/settings/approvals", search: "", hash: "" }),
          connect: (next: RoutePageSource) => (route = next),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(ApprovalsPage);
  fixture.componentRef.setInput("routeId", "approvals");
  const page: HTMLElement = fixture.nativeElement;
  document.body.append(page);
  onTestFinished(() => {
    fixture.destroy();
    page.remove();
  });
  TestBed.tick();

  const query = (selector: string) => page.querySelector<HTMLElement>(selector);
  const text = (selector: string) => query(selector)?.textContent;
  const updateGateway = (next: Partial<ApplicationGatewaySnapshot>) => {
    source.publish({ ...source.gateway.snapshot, ...next });
    TestBed.tick();
  };
  return {
    page,
    fixture,
    request,
    query,
    text,
    updateGateway,
    route: () => route,
    button: (selector = revokeButton) => page.querySelector<HTMLButtonElement>(selector),
    waitText: (selector: string, value: string) =>
      waitFor(() => expect(text(selector)).toContain(value)),
    replaceGateway(kind: "source" | "client" | "account" | "recovery scope") {
      if (kind === "source") {
        Object.assign(source.gateway, { connectionRevision: 1 });
        updateGateway({});
      } else if (kind === "client") {
        updateGateway({ client: createTestGatewayClient(request) });
      } else if (kind === "account") {
        updateGateway({ selfUser: { id: "second" } });
      } else {
        updateGateway({ hello: operatorHello(undefined, "scope-second") });
      }
    },
    resolveApproval(id = "refreshed") {
      source.publishEvent({
        event: "exec.approval.resolved",
        payload: { id, decision: "deny" },
        type: "event",
      });
      TestBed.tick();
    },
  };
}

function click(button: HTMLElement | null | undefined): void {
  if (!button) throw new Error("There is no such button");
  button.click();
  TestBed.tick();
}

/** A busy button keeps the focus and refuses clicks. Its name says what it does. */
function expectButton(button: HTMLButtonElement | null | undefined, busy: boolean, name: string) {
  expect(button?.getAttribute("aria-busy")).toBe(busy ? "true" : null);
  expect(button?.disabled).toBe(false);
  expect(button?.getAttribute("aria-label") ?? button?.textContent).toContain(name);
}

prepareJsdomForCarbon();
beforeEach(() => i18n.setLocale("en"));
afterEach(() => vi.restoreAllMocks());

it("refreshes retained timestamps with locale and accepted history, not grants or loading", async () => {
  const NativeDateTimeFormat = Intl.DateTimeFormat;
  let timeZone = "UTC";
  vi.spyOn(Intl, "DateTimeFormat").mockImplementation(function (locales, options) {
    return new NativeDateTimeFormat(locales, { ...options, timeZone });
  });
  vi.spyOn(Date.prototype, "toLocaleString").mockImplementation(function (
    this: Date,
    locales,
    options,
  ) {
    return new NativeDateTimeFormat(locales, { ...options, timeZone }).format(this);
  });
  try {
    const retained = terminal("retained", Date.UTC(2026, 0, 2, 15, 4));
    const older = terminal("older", retained.resolvedAtMs - 60_000);
    const appended = Promise.withResolvers<ApprovalHistoryResult>();
    const refreshed = Promise.withResolvers<ApprovalHistoryResult>();
    const grants = Promise.withResolvers<ExecApprovalGrantsListResult>();
    const p = createPage({
      history: replyOnce(
        { items: [retained], nextCursor: "next" },
        appended.promise,
        refreshed.promise,
      ),
      grants: replyOnce(grants.promise, { grants: [] }),
    });
    const dates = () =>
      [...p.page.querySelectorAll(`${historyList} time`)].map((cell) => cell.textContent);
    const expected = (locale: string, zone: string, items = [retained, older]) => {
      const formatter = new NativeDateTimeFormat(locale, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZone: zone,
      });
      return items.map((item) => formatter.format(item.resolvedAtMs));
    };
    await p.waitText(historyList, "echo retained");
    const row = p.query(`${historyList} li`);
    expect(dates()).toEqual(expected("en", "UTC", [retained]));

    timeZone = "America/Los_Angeles";
    grants.resolve(grantReply("Independent automation"));
    await p.waitText(grantsSection, "Independent automation");
    expect(dates()).toEqual(expected("en", "UTC", [retained]));
    click(p.button(loadMore));
    expect(dates()).toEqual(expected("en", "UTC", [retained]));
    appended.resolve({ items: [older] });
    await waitFor(() => expect(dates()).toEqual(expected("en", timeZone)));
    expect(p.query(`${historyList} li`)).toBe(row);

    await i18n.setLocale("fr");
    await waitFor(() => expect(dates()).toEqual(expected("fr", timeZone)));
    timeZone = "Asia/Tokyo";
    p.resolveApproval();
    refreshed.resolve({ items: [retained, older] });
    await waitFor(() => expect(dates()).toEqual(expected("fr", timeZone)));
    expect(p.query(`${historyList} li`)).toBe(row);
  } finally {
    vi.restoreAllMocks();
    await i18n.setLocale("en");
  }
});

it("loads and revokes standing grants while approval history is unavailable", async () => {
  const history = Promise.withResolvers<ApprovalHistoryResult>();
  const p = createPage({
    history: () => history.promise,
    grants: () => Promise.resolve(grantReply("Independent automation")),
    revoke: () => Promise.resolve({ outcome: "revoked" }),
  });

  await p.waitText(grantsSection, "Independent automation");
  history.reject(new Error("History unavailable"));
  await p.waitText('[role="alert"]', "History unavailable");
  const revoke = p.button();
  revoke?.focus();
  click(revoke);
  await p.waitText(grantsSection, "Revoked");
  expect(p.request).toHaveBeenCalledWith("exec.approval.grants.revoke", { grantId: "grant-1" });
  expect(p.button()).toBeNull();
  // The focus did not get lost with the button.
  expect(document.activeElement).toBe(p.query(".standing-grants__state"));
});

it("keeps revocations and retry feedback independent for different grants", async () => {
  const first = Promise.withResolvers<unknown>();
  const second = Promise.withResolvers<unknown>();
  const revoke = replyOnce(first.promise, second.promise, { outcome: "revoked" });
  const p = createPage({
    grants: () => ({
      grants: [
        standingGrant("Daily report"),
        { ...standingGrant("Weekly digest"), grantId: "grant-2" },
      ],
    }),
    revoke,
  });
  await p.waitText(grantsSection, "Weekly digest");
  const [a, b] = p.page.querySelectorAll<HTMLButtonElement>(revokeButton);
  a!.click();
  click(a);
  expectButton(a, true, "Revoking");
  expectButton(b, false, "Revoke:");
  click(b);
  expect(revoke).toHaveBeenCalledTimes(2);
  expect(p.request).toHaveBeenCalledWith("exec.approval.grants.revoke", { grantId: "grant-2" });
  second.reject(new Error("Weekly digest failed"));
  await p.waitText(".standing-grants__row:nth-child(2)", "Weekly digest failed");
  expectButton(a, true, "Revoking");
  first.resolve({ outcome: "revoked" });
  await p.waitText(".standing-grants__row:first-child", "Revoked");
  expect(b!.closest("li")?.textContent).toContain("Weekly digest failed");
  expectButton(b, false, "Revoke:");
  click(b);
  await p.waitText(".standing-grants__row:nth-child(2)", "Revoked");
  expect(p.query('[role="alert"]')).toBeNull();
});

it("keeps history and grants through a blip without allowing offline actions", async () => {
  const refreshedHistory = Promise.withResolvers<ApprovalHistoryResult>();
  const p = createPage({
    history: replyOnce(historyReply("retained", 2_000, "next")).mockReturnValue(
      refreshedHistory.promise,
    ),
    hello: operatorHello(["operator.approvals"]),
    grants: () => Promise.resolve(grantReply("Retained automation")),
  });
  await p.waitText(grantsSection, "Retained automation");
  await p.waitText(historyList, "echo retained");
  p.updateGateway({ phase: "reconnecting", hello: null });
  expect(p.text(historyList)).toContain("echo retained");
  expect(p.text(grantsSection)).toContain("Retained automation");
  expect(p.button()?.disabled).toBe(true);
  expect(p.button(loadMore)?.disabled).toBe(true);
  expect(p.text('[role="status"]')).toContain(i18n.t("approvalHistory.offline"));
  p.updateGateway({ phase: "connected", hello: operatorHello(["operator.approvals"]) });
  expect(p.text(historyList)).toContain("echo retained");
  refreshedHistory.resolve(historyReply("fresh", 3_000));
  await p.waitText(historyList, "echo fresh");
  p.updateGateway({ client: createTestGatewayClient(p.request), phase: "reconnecting" });
  expect(p.page.textContent).not.toContain("echo fresh");
  expect(p.page.textContent).not.toContain("Retained automation");
});

it("keeps a confirmed empty history while a resolved approval refreshes it", async () => {
  const pending = Promise.withResolvers<ApprovalHistoryResult>();
  const p = createPage({ history: replyOnce({ items: [] }, pending.promise) });
  const message = "No resolved approvals in the last 30 days.";
  await waitFor(() => expect(p.page.textContent).toContain(message));
  p.resolveApproval();
  expect(p.page.textContent).toContain(message);
  expect(p.query("app-settings-skeleton")).toBeNull();
  pending.resolve(historyReply("fresh", 2_000));
  await p.waitText(historyList, "echo fresh");
});

it("does not claim an empty history when the load failed", async () => {
  const p = createPage({ history: vi.fn().mockRejectedValueOnce(new Error("boom")) });
  await p.waitText('[role="alert"]', "boom");
  expect(p.page.textContent).not.toContain("No resolved approvals");
});

it("does not show what is not a list of approvals", async () => {
  const p = createPage({ history: replyOnce({ items: [{ id: "half" }] }, { items: [] }) });
  await p.waitText('[role="alert"]', i18n.t("approvalHistory.invalidResponse"));
  expect(p.query(historyList)).toBeNull();
  click(p.query('[role="alert"] app-retry-action cds-button'));
  expect(document.activeElement).toBe(p.query("h1"));
  await waitFor(() => expect(p.page.textContent).toContain("No resolved approvals"));
  expect(p.query('[role="alert"]')).toBeNull();
});

it.each(["failure", "resolved event"])("retains history during %s", async (outcome) => {
  const firstRead = Promise.withResolvers<ApprovalHistoryResult>();
  const moreRead = Promise.withResolvers<ApprovalHistoryResult>();
  const retryRead = Promise.withResolvers<ApprovalHistoryResult>();
  const request = replyOnce(firstRead.promise, moreRead.promise, retryRead.promise);
  const p = createPage({ history: request });
  await waitFor(() =>
    expect(p.query("app-settings-skeleton")?.outerHTML).toContain("Loading approval history…"),
  );
  firstRead.resolve(historyReply("retained", 2_000, "next"));
  await p.waitText(historyList, "echo retained");
  const list = p.query(historyList)!;
  const retainedRow = () =>
    [...list.querySelectorAll("li")].find((row) => row.textContent.includes("echo retained"));
  const row = retainedRow();
  const more = p.button(loadMore)!;
  const expectRow = (busy: string) => {
    expect(list.getAttribute("aria-busy")).toBe(busy);
    expect(retainedRow()).toBe(row);
  };
  more.focus();
  more.click();
  click(more);
  expect(request).toHaveBeenCalledTimes(2);
  expectRow("true");
  expectButton(more, true, "Loading");
  if (outcome === "failure") {
    moreRead.reject(new Error("History unavailable"));
    await waitFor(() => {
      expect(p.text('.approval-more [role="alert"]')).toContain("History unavailable");
      expectRow("false");
      expectButton(more, false, "Retry");
    });
    click(more);
    expect(request).toHaveBeenLastCalledWith(
      "approval.history",
      expect.objectContaining({ cursor: "next" }),
    );
  } else {
    p.resolveApproval("newest");
    expect(request).toHaveBeenCalledTimes(2);
    moreRead.resolve(historyReply("older", 1_000));
    await waitFor(() => expect(request).toHaveBeenCalledTimes(3));
  }
  expect(p.query('[role="alert"]')).toBeNull();
  if (outcome === "failure") {
    retryRead.resolve(historyReply("older", 1_000));
    await p.waitText(historyList, "echo older");
    expect(list.querySelector("li")).toBe(row);
    // That was the last page: the focus goes on from the button to the first new row.
    await waitFor(() =>
      expect(document.activeElement).toBe(list.querySelector("li:nth-child(2) > button")),
    );
  } else {
    retryRead.resolve({ items: [terminal("newest", 3_000), terminal("retained", 2_000)] });
    await p.waitText(historyList, "echo newest");
    expect(list.querySelector("li")?.textContent).toContain("echo newest");
  }
  await waitFor(() => expectRow("false"));
  expect(p.query(historyList)).toBe(list);
});

it("keeps a failed initial grants read unknown until an accepted refresh", async () => {
  const refreshedGrants = Promise.withResolvers<ExecApprovalGrantsListResult>();
  const grants = vi
    .fn()
    .mockRejectedValueOnce(new Error("Ledger unavailable"))
    .mockReturnValue(refreshedGrants.promise);
  const p = createPage({ grants });
  await p.waitText('[role="alert"]', "Ledger unavailable");
  const section = p.query(grantsSection);
  expect(p.text(grantsSection)).toContain("Unknown");
  expect(p.text(grantsSection)).not.toContain("No standing grants");
  expect(p.query('[role="alert"] button')).toBeNull();
  p.resolveApproval();
  refreshedGrants.resolve({ grants: [] });
  await p.waitText(grantsSection, "No standing grants");
  expect(p.query('[role="alert"]')).toBeNull();
  expect(p.query(grantsSection)).toBe(section);
});

it("discards stale history when approval access changes on the same gateway", async () => {
  const staleHistory = Promise.withResolvers<ApprovalHistoryResult>();
  const request = replyOnce(staleHistory.promise, historyReply("current", 2_000));
  const p = createPage({ history: request, hello: operatorHello(["operator.read"]) });
  expect(request).not.toHaveBeenCalled();
  expect(p.query(grantsSection)).toBeNull();
  expect(p.text('[role="status"]')).toContain("operator.approvals");
  p.updateGateway({ hello: operatorHello(["operator.approvals"]) });
  await waitFor(() => expect(request).toHaveBeenCalledOnce());

  p.updateGateway({ hello: operatorHello(["operator.read"]) });
  p.resolveApproval("inaccessible");
  expect(request).toHaveBeenCalledOnce();
  expect(p.query(grantsSection)).toBeNull();
  p.updateGateway({ hello: operatorHello(["operator.admin"]) });
  await p.waitText(historyList, "echo current");

  staleHistory.resolve(historyReply("stale", 1_000));
  await staleHistory.promise;
  TestBed.tick();
  expect(p.text(historyList)).toContain("echo current");
  expect(p.text(historyList)).not.toContain("echo stale");
});

it.each([
  { replacement: "source", outcome: "resolve" },
  { replacement: "client", outcome: "reject" },
  { replacement: "account", outcome: "resolve" },
  { replacement: "recovery scope", outcome: "reject" },
] as const)(
  "clears a replaced $replacement ledger and ignores its late revoke $outcome",
  async ({ replacement, outcome }) => {
    const oldRevoke = Promise.withResolvers<{ outcome: string }>();
    const currentRevoke = Promise.withResolvers<{ outcome: string }>();
    const nextGrants = Promise.withResolvers<ExecApprovalGrantsListResult>();
    const revoke = replyOnce(oldRevoke.promise).mockReturnValue(currentRevoke.promise);
    const p = createPage({
      hello: operatorHello(undefined, "scope-first"),
      grants: replyOnce(grantReply(oldAutomation)).mockReturnValue(nextGrants.promise),
      revoke,
    });
    p.updateGateway({ selfUser: { id: "first" } });
    await p.waitText(grantsSection, oldAutomation);
    click(p.button());
    p.replaceGateway(replacement);
    expect(p.text(grantsSection)).not.toContain(oldAutomation);
    expect(p.button()).toBeNull();
    nextGrants.resolve(grantReply(currentAutomation));
    await p.waitText(grantsSection, currentAutomation);
    const button = p.button()!;
    expectButton(button, false, "Revoke:");
    click(button);
    expectButton(button, true, "Revoking");
    if (outcome === "resolve") {
      oldRevoke.resolve({ outcome: "revoked" });
    } else {
      oldRevoke.reject(new Error("Old Gateway revoke failed"));
    }
    await Promise.allSettled([oldRevoke.promise]);
    TestBed.tick();
    expect(p.text(grantsSection)).toContain("Until revoked");
    expect(p.page.textContent).not.toContain("Old Gateway revoke failed");
    expectButton(button, true, "Revoking");
    currentRevoke.resolve({ outcome: "revoked" });
    await p.waitText(grantsSection, "Revoked");
    expect(p.button()).toBeNull();
  },
);

it.each([
  { kind: "confirmed pre-dispatch refusal", correlated: true, startTimeout: true },
  { kind: "uncorrelated lookalike", correlated: false, startTimeout: true },
  { kind: "correlated reply without a start receipt", correlated: true, startTimeout: false },
])("separates revoke feedback for $kind", async ({ correlated, startTimeout }) => {
  const toasts = installToasts();
  const message = "The server could not start the request within 30 seconds. Please try again.";
  const error = new GatewayRequestError({
    code: "UNAVAILABLE",
    message,
    retryable: true,
    ...(startTimeout ? { details: { reason: "request-start-timeout" } } : {}),
  });
  if (correlated) retainGatewayResponsePayload(error, undefined);
  const pending = Promise.withResolvers<never>();
  const p = createPage({
    grants: async () => grantReply("Display grant"),
    revoke: () => pending.promise,
  });
  await p.waitText(".standing-grants__row", "Display grant");
  const revoke = p.button()!;
  click(revoke);
  expectButton(revoke, true, "Revoking");
  expect(toasts()).toEqual([]);
  pending.reject(error);
  await waitFor(() => expectButton(revoke, false, "Revoke:"));

  if (correlated && startTimeout) {
    expect(toasts()).toEqual([expect.objectContaining({ severity: "error", message })]);
    expect(p.query('.standing-grants__row [role="alert"]')).toBeNull();
  } else {
    expect(toasts()).toEqual([]);
    expect(p.text('.standing-grants__row [role="alert"]')).toContain(message);
  }
  expect(p.text(".standing-grants__row")).toContain("Until revoked");
  expect(
    p.request.mock.calls.filter(([method]) => method === "exec.approval.grants.revoke"),
  ).toEqual([["exec.approval.grants.revoke", { grantId: "grant-1" }]]);
});

it("retries a failed revoke without losing the row or accepting a stale ledger refresh", async () => {
  const pendingRefresh = Promise.withResolvers<ExecApprovalGrantsListResult>();
  const grant = grantReply("Nightly backup");
  const grants = replyOnce(grant).mockReturnValue(pendingRefresh.promise);
  const failedRevoke = Promise.withResolvers<unknown>();
  const retryRevoke = Promise.withResolvers<unknown>();
  const revoke = replyOnce(failedRevoke.promise, retryRevoke.promise);
  const p = createPage({ grants, revoke });
  await p.waitText(grantsSection, "Nightly backup");
  const button = p.button()!;
  expect(p.text(grantsSection)).toContain("id -un");
  expect(button.getAttribute("aria-label")).toBe("Revoke: Nightly backup — id -un");
  p.resolveApproval("another-approval");
  await waitFor(() => expect(grants).toHaveBeenCalledTimes(2));
  button.click();
  click(button);
  expect(revoke).toHaveBeenCalledOnce();
  expectButton(button, true, "Revoking");
  failedRevoke.reject(new Error("Revoke failed"));
  await waitFor(() => {
    expect(p.text('[role="alert"]')).toContain("Revoke failed");
    expectButton(button, false, "Revoke:");
  });
  click(button);
  retryRevoke.resolve({ outcome: "revoked" });
  await p.waitText(grantsSection, "Revoked");
  expect(p.request).toHaveBeenCalledWith("exec.approval.grants.revoke", { grantId: "grant-1" });
  pendingRefresh.resolve(grant);
  await pendingRefresh.promise;
  TestBed.tick();
  expect(p.text(grantsSection)).toContain("Revoked");
  expect(p.button()).toBeNull();
});

it("discloses one entry's fields and omits missing ones", async () => {
  const { resolver: _resolver, source: _source, ...bare } = terminal("bare", 1_000);
  const p = createPage({
    history: () =>
      Promise.resolve({
        items: [
          { ...terminal("full", 2_000), reason: "malformed-verdict" },
          { ...bare, source: {}, reason: "no-route" },
        ],
      }),
  });
  await p.waitText(historyList, "echo bare");
  const [full, sparse] = p.page.querySelectorAll<HTMLElement>(`${historyList} li`);
  const toggle = (row: HTMLElement | undefined) => row!.querySelector("button")!;
  const labels = (row: HTMLElement | undefined) =>
    [...row!.querySelectorAll("dt")].map((label) => label.textContent);
  expect(toggle(full).getAttribute("aria-expanded")).toBe("false");
  expect(toggle(full).hasAttribute("aria-controls")).toBe(false);
  expect(p.query("dl")).toBeNull();
  expect(toggle(full).textContent).not.toContain("Deny");

  click(toggle(full));
  expect(toggle(full).getAttribute("aria-expanded")).toBe("true");
  expect(document.getElementById(toggle(full).getAttribute("aria-controls")!)).not.toBeNull();
  expect(labels(full)).toEqual(["Kind", "Source", "Session", "Resolver", "Reason"]);
  expect(full!.querySelector("dl")?.textContent).toContain("agent:main:test");
  expect(full!.querySelector("dl > div:last-child dd")?.textContent).toBe(
    "Approval response not accepted",
  );
  expect(sparse!.querySelector("dl")).toBeNull();

  click(toggle(sparse));
  expect(labels(sparse)).toEqual(["Kind", "Reason"]);
  expect(sparse!.querySelector("dl > div:last-child dd")?.textContent).toBe(
    "No place to send the approval request",
  );

  click(toggle(full));
  expect(full!.querySelector("dl")).toBeNull();
});

it("does not close an entry with the click that ends a selection in it", async () => {
  const p = createPage({ history: replyOnce(historyReply("chosen", 2_000)) });
  await p.waitText(historyList, "echo chosen");
  const toggle = p.button(`${historyList} button`)!;
  click(toggle);
  getSelection()?.selectAllChildren(p.query(".approval-log__request")!);
  click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  getSelection()?.removeAllRanges();
  click(toggle);
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
});

it("names what was allowed", async () => {
  const allowed = (id: string, decision: "allow-once" | "allow-always") => ({
    ...terminal(id, 2_000),
    status: "allowed",
    decision,
    presentation: {
      kind: "exec",
      commandText: `echo ${id}`,
      allowedDecisions: ["allow-once", "allow-always", "deny"],
    },
  });
  const p = createPage({
    history: replyOnce({
      items: [allowed("once", "allow-once"), allowed("always", "allow-always")],
    }),
  });
  await p.waitText(historyList, "echo always");
  expect(
    [...p.page.querySelectorAll(`${historyList} app-settings-status`)].map((status) =>
      status.textContent.replace(/\s+/gu, " ").trim(),
    ),
  ).toEqual([
    `${i18n.t("approvalHistory.statuses.allowed")} · ${i18n.t("approvalHistory.decisions.allowOnce")}`,
    `${i18n.t("approvalHistory.statuses.allowed")} · ${i18n.t("approvalHistory.decisions.allowAlways")}`,
  ]);
});

it("is ready at once for the outlet, and reloads through it", async () => {
  const history = vi.fn(() => Promise.resolve({ items: [] }));
  const p = createPage({ history });
  expect(p.route()?.status()).toEqual({ kind: "ready" });
  await waitFor(() => expect(p.page.textContent).toContain("No resolved approvals"));
  await p.route()?.reload?.();
  expect(history).toHaveBeenCalledTimes(2);
});

it("stops with the page", async () => {
  const pending = Promise.withResolvers<ApprovalHistoryResult>();
  const history = vi.fn(() => pending.promise);
  const p = createPage({ history });
  await waitFor(() => expect(history).toHaveBeenCalledOnce());
  p.fixture.destroy();
  p.resolveApproval();
  pending.resolve({ items: [] });
  await pending.promise;
  p.resolveApproval();
  expect(history).toHaveBeenCalledOnce();
});
