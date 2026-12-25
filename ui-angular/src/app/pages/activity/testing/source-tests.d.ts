/** Tests of ui/src modules, which a spec imports to run them against the substitutes. */
declare module "@ui/pages/activity/*.test.ts";

/** Fixtures of those tests. They have no generated declarations. */
declare module "@ui/e2e/activity-run-inspector.test-fixtures.ts" {
  import type {
    AuditRunInspectResult,
    DecisionReceiptDisplayV1,
  } from "@openclaw/gateway-protocol/schema/audit-run";
  export function presentResult(runId: string, executionId?: string): AuditRunInspectResult;
  export function decisionDisplay(params: {
    id: string;
    summary: string;
    outcome: DecisionReceiptDisplayV1["decision"]["outcome"];
    reasonCode: string;
    coverageState: DecisionReceiptDisplayV1["enforcement"]["coverageState"];
    remediation: string;
    producer?: "operator-approval" | "message-delivery";
    family?: string;
    operation?: string;
  }): DecisionReceiptDisplayV1;
}
