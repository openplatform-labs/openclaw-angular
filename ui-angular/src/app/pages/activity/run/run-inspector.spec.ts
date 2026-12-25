import type { DecisionReceiptDisplayV1 } from "@openclaw/gateway-protocol/schema/audit-run";
import {
  decisionDisplay,
  presentResult as inspectionFixture,
} from "@ui/e2e/activity-run-inspector.test-fixtures.ts";
import type {
  RunInspectorResult,
  RunInspectorState,
} from "@ui/pages/activity/run-inspector-model.ts";
import { expect, it, vi } from "vitest";
import { attr, connectedContext, find, mountPart, text } from "../testing/activity-fixtures";
import { RunInspector, type RunInspectorRequest } from "./run-inspector";

const hmacRef = `hmac-sha256:v1:${"a".repeat(32)}:${"b".repeat(64)}`;
const missingEvidence = ["identity.context"];
const presentResult = inspectionFixture("run-1", "execution-1");
const notice = ".run-inspector__result-state";

const unavailableResult = (
  reasonCode: string,
  remediation: { code: string; text: string }[] = [],
) =>
  ({
    schemaVersion: 1,
    run: { runId: "run-1", status: "known" },
    identity: { state: "unsupported", reasonCode, missingEvidence, remediation },
    decisionDisplays: [],
    coverage: { state: "unsupported", missingEvidence },
  }) satisfies RunInspectorResult;

const ready = (result: RunInspectorResult): Extract<RunInspectorState, { status: "ready" }> => ({
  status: "ready",
  result,
  receiptPageCursors: new Map(),
});

async function renderState(
  state: RunInspectorState,
  selectorId: string | null = null,
  more: { request?: RunInspectorRequest; connected?: boolean } = {},
) {
  const { root, fixture, set, settle } = await mountPart(RunInspector, connectedContext(), {
    basePath: "/operator",
    state,
    selector: { kind: "run", id: "run-1" },
    selectorId,
    ...more,
  });
  // SAFETY: mountPart created this component.
  return { root, set, settle, inspector: fixture.componentInstance as RunInspector };
}

it("renders recorded identity, admission evidence, and the mounted parent link", async () => {
  const { root } = await renderState(ready(presentResult));
  for (const label of [
    "Agent definition",
    hmacRef,
    "Not applicable",
    "run_admission_identity_not_evaluated",
    "run-admission",
  ]) {
    expect(root.textContent).toContain(label);
  }
  expect(attr(root, '.run-inspector__facts a[href*="view=run"]', "href")).toBe(
    "/operator/activity?view=run&run=parent-safe-ref",
  );
  expect(root.id).toBe("activity-run-panel");
  expect(root.dataset["runId"]).toBe("run-1");
  expect(root.dataset["executionId"]).toBe("execution-1");
});

it("names the first-page link when the selected receipt is missing from the displayed page", async () => {
  const { root } = await renderState(ready(presentResult), "receipt-on-another-page");
  expect(text(root, `${notice} p`)).toBe(
    "This page doesn’t show the selected receipt. Select Decision receipts to return to the first page, or open a current receipt link.",
  );
  expect(text(root, `${notice} a`)).toBe("Decision receipts");
  expect(attr(root, `${notice} a`, "href")).toBe("/operator/activity?view=run&run=run-1");
  expect(find(root, "[data-receipt-selector-id]")).toBeNull();
});

it("shows the selected receipt and marks it in the list", async () => {
  const receipt = (id: string, extra: Partial<DecisionReceiptDisplayV1> = {}) => ({
    ...decisionDisplay({
      id,
      summary: `Summary of ${id}`,
      outcome: "denied",
      reasonCode: "policy_denied",
      coverageState: "enforced",
      remediation: "Ask for access.",
    }),
    ...extra,
  });
  const result = { ...presentResult, decisionDisplays: [receipt("first"), receipt("second")] };
  const { root } = await renderState(ready(result), "second");
  expect(attr(root, "[data-receipt-selector-id]", "data-receipt-selector-id")).toBe("second");
  expect(
    [...root.querySelectorAll(".run-inspector__receipt-list a")].map((link) =>
      link.getAttribute("aria-current"),
    ),
  ).toEqual([null, "true"]);
  expect(text(root, "[data-receipt-selector-id] .run-inspector__code-list")).toContain(
    "executionId",
  );
  expect(text(root, "[data-receipt-selector-id]")).toContain("Ask for access.");
});

it("labels a generic receipt's selected authority without claiming human intent or verification", async () => {
  const result = structuredClone(presentResult);
  Object.assign(result.decisionDisplays[0]!, {
    provenance: { state: "unverified" },
    decision: { outcome: "unknown", reasonCode: "decision_fact_display_unverified" },
    representedSubject: {
      state: "present",
      principal: { kind: "person", domainRef: hmacRef, principalRef: "recorded-person" },
    },
  } satisfies Partial<DecisionReceiptDisplayV1>);
  const { root } = await renderState(ready(result));
  expect(root.textContent).toContain("Recorded authority subject");
  expect(root.textContent).toContain("recorded-person");
  expect(root.textContent).toContain("It does not prove that the person requested or approved it");
  expect(root.textContent).not.toContain("Verified producer");
});

it("offers a check for evidence without promising a result or showing a reconnect button", async () => {
  const { root } = await renderState({ status: "disconnected" });
  const panel = '.run-inspector__panel[role="status"]';
  expect(text(root, `${panel} h3`)).toBe("Disconnected");
  expect(text(root, `${panel} p`)).toBe(
    "Reconnect to the Gateway to check for identity evidence for this run.",
  );
  expect(find(root, `${panel} cds-button`)).toBeNull();
});

it("shows a request as loading until it ends, and offers what helps after it failed", async () => {
  const { promise, resolve } = Promise.withResolvers<void>();
  const { root, set, settle, inspector } = await renderState({ status: "empty" }, null, {
    request: { kind: "refresh", completion: { promise } },
  });
  const panel = ".run-inspector__panel";
  expect(attr(root, panel, "data-status")).toBe("loading");
  resolve();
  await promise;
  await settle();
  expect(attr(root, panel, "data-status")).toBe("empty");

  const restart = vi.fn();
  const retry = vi.fn();
  inspector.restart.subscribe(restart);
  inspector.retry.subscribe(retry);
  await set({ state: { status: "error", recovery: "restart" }, request: undefined });
  expect(attr(root, panel, "role")).toBe("alert");
  expect(text(root, `${panel} cds-button`)).toBe("Restart inspection");
  find(root, `${panel} cds-button`)?.click();
  expect(restart).toHaveBeenCalledOnce();
  await set({ state: { status: "error", recovery: "retry" }, connected: false });
  expect(find(root, `${panel} cds-button`)?.hasAttribute("disabled")).toBe(true);
  await set({ connected: true });
  find(root, `${panel} cds-button`)?.click();
  expect(retry).toHaveBeenCalledOnce();
});

it("names the retry control when more matching executions fail to load", async () => {
  const result: RunInspectorResult = {
    ...unavailableResult("execution_selection_required"),
    identity: {
      state: "ambiguous",
      reasonCode: "execution_selection_required",
      candidates: [{ executionId: "execution-1", contextId: "context-1", createdAt: 1 }],
      missingEvidence: ["execution.selection"],
      remediation: [],
    },
    coverage: { state: "unknown", missingEvidence: ["execution.selection"] },
    nextExecutionCursor: "50",
  };
  const { root, inspector } = await renderState({ ...ready(result), executionPageStatus: "error" });
  const pager = ".run-inspector__pagination";
  expect(text(root, `${pager} [role="alert"]`)).toBe(
    "Couldn’t load more executions. Choose Load more executions to try again.",
  );
  expect(text(root, `${pager} cds-button:not([disabled])`)).toBe("Load more executions");
  expect(attr(root, ".run-inspector__candidate-list a", "href")).toBe(
    "/operator/activity?view=run&execution=execution-1",
  );
  const loadMore = vi.fn();
  inspector.loadMoreExecutions.subscribe(loadMore);
  find(root, `${pager} cds-button`)?.click();
  expect(loadMore).toHaveBeenCalledOnce();
});

it("tells readers they can still view the receipts already shown when a later page fails", async () => {
  const { root } = await renderState({ ...ready(presentResult), decisionPageStatus: "error" });
  expect(text(root, '.run-inspector__pagination [role="alert"]')).toBe(
    "Couldn’t load more receipts. You can still view the receipts already shown.",
  );
  expect(attr(root, ".run-inspector__receipt-list a", "href")).toBe(
    "/operator/activity?view=run&run=run-1&receipt=receipt-safe-ref",
  );
});

it.each([
  ["unknown", "OpenClaw doesn’t have enough verified evidence to classify this result."],
  ["unsupported", "OpenClaw can’t assess identity coverage for this result."],
] as const)(
  "describes %s coverage in both the summary and the selected receipt",
  async (state, copy) => {
    const result = structuredClone(presentResult);
    result.coverage.state = state;
    result.decisionDisplays[0]!.enforcement.coverageState = state;

    const { root } = await renderState(ready(result));
    expect(text(root, ".run-inspector__coverage span")).toBe(copy);
    expect(text(root, '[aria-labelledby="run-inspector-receipt-outcome"] p')).toBe(copy);
  },
);

it("describes unavailable identity evidence without inferring expiry", async () => {
  const { root } = await renderState(ready(unavailableResult("identity_context_unavailable")));
  expect(text(root, `${notice} h3`)).toBe("Identity evidence unavailable");
  expect(text(root, `${notice} p`)).toBe(
    "The Gateway found the run but can’t show identity evidence for it.",
  );
});

it.each([
  ["run_not_found", { runId: "run-1", status: "unknown" }],
  ["execution_not_found", { executionId: "execution-1", status: "unknown" }],
] as const)("does not infer that a run never happened from %s", async (reasonCode, run) => {
  const { root } = await renderState(
    ready({
      ...unavailableResult(reasonCode),
      run,
      identity: { state: "unknown", reasonCode, missingEvidence, remediation: [] },
      coverage: { state: "unknown", missingEvidence },
    }),
  );
  expect(text(root, `${notice} h3`)).toBe("No matching record found");
  expect(text(root, `${notice} p`)).toBe(
    "The Gateway couldn’t find a saved record for this run or execution. That doesn’t mean it didn’t happen.",
  );
});

it.each([
  [
    "identity_context_corrupt",
    "known",
    "Identity evidence is corrupt",
    "The Gateway found a record for this run but couldn’t verify its identity evidence.",
  ],
  [
    "decision_context_link_missing",
    "known",
    "Identity evidence unknown",
    "The Gateway couldn’t read or link the records it needs to show identity evidence.",
  ],
  [
    "run_evidence_unreadable",
    "unknown",
    "Identity evidence unknown",
    "The Gateway couldn’t read or link the records it needs to show identity evidence.",
  ],
] as const)(
  "describes %s without asserting that the run did not happen",
  async (reasonCode, status, title, copy) => {
    const { root } = await renderState(
      ready({
        ...unavailableResult(reasonCode),
        run: { runId: "run-1", status },
        identity: { state: "unknown", reasonCode, missingEvidence, remediation: [] },
        coverage: { state: "unknown", missingEvidence },
      }),
    );
    expect(text(root, `${notice} h3`)).toBe(title);
    expect(text(root, `${notice} p`)).toBe(copy);
  },
);

it("describes 30-day expiry as a limit on identity evidence, not the run", async () => {
  const { root } = await renderState(
    ready(
      unavailableResult("identity_context_unavailable", [
        { code: "run_again_after_expiry", text: "Fixture next step" },
      ]),
    ),
  );
  expect(text(root, `${notice} h3`)).toBe("Identity evidence expired");
  expect(text(root, `${notice} p`)).toBe(
    "The Gateway found the run, but its identity evidence is past the 30-day retention limit.",
  );
  expect(text(root, ".run-inspector__remediation-list")).toContain("Fixture next step");
});
