import { signal } from "@angular/core";
import type {
  ApprovalPresentation,
  PendingApprovalSnapshot,
  TerminalApprovalSnapshot,
} from "@openclaw/gateway-protocol";
import { i18n } from "@ui/i18n/index.ts";
import { beforeEach, expect, it, vi } from "vitest";
import { renderView } from "../../chat/questions-approvals/testing/view-page";
import { ApprovalContent } from "./approval-content";
import type { ApprovalPageOwner } from "./approval-page-state";

/** Port of ui/src/pages/approval/approval-session-grant-labels.test.tsx. */

beforeEach(() => i18n.setLocale("en"));

const presentation: ApprovalPresentation = {
  kind: "plugin",
  title: "Carol wants to use write",
  description: "Carol is a participant in this session.",
  severity: "warning",
  scope: { kind: "participant-session-grant", participant: "Carol", tool: "write" },
  allowedDecisions: ["allow-once", "allow-always", "deny"],
};
const pending: PendingApprovalSnapshot = {
  id: "plugin:grant",
  urlPath: "/approve/plugin%3Agrant",
  status: "pending",
  createdAtMs: 1_000,
  expiresAtMs: 60_000,
  presentation,
};

function createPage(): ApprovalPageOwner {
  return {
    state: signal({
      approval: pending,
      pluginReviewEvidence: null,
      systemAgentEvidence: null,
      systemAgentEvidenceUnavailable: false,
      connected: true,
      canReview: true,
      canGrant: true,
      canDecide: undefined,
      resolvingDecision: null,
      requestError: null,
      resolutionOrigin: "observed" as const,
    }),
    loading: signal(false),
    connected: signal(true),
    canDecide: signal(true),
    retry: vi.fn(),
    isAvailable: () => true,
    resolve: vi.fn(async () => {}),
  };
}

it("labels a grant of a participant for the session, also when it was given", async () => {
  const owner = createPage();
  const page = await renderView(ApprovalContent, { approval: pending, page: owner });
  const labels = page.all("button").map((button) => page.text(button));
  expect(labels).toEqual(["Allow once", "Allow for this session", "Deny"]);
  page.button("Allow for this session").click();
  expect(owner.resolve).toHaveBeenCalledExactlyOnceWith("allow-always");

  const allowed: TerminalApprovalSnapshot = {
    ...pending,
    status: "allowed",
    decision: "allow-always",
    reason: "user",
    resolvedAtMs: 2_000,
  };
  await page.set({ approval: allowed });
  expect(page.text(page.get(".approval-page__heading p"))).toBe(
    "The call was allowed, and this participant can use the tool on their later messages in this session.",
  );
  expect(page.all("[data-decision]")).toHaveLength(0);
});

it("says how severe a pending request of a plugin is", async () => {
  const page = await renderView(ApprovalContent, { approval: pending, page: createPage() });
  expect(page.text(page.get(".approval-page__status"))).toMatch(/^Warning Waiting/u);
  expect(page.query(".approval-page__chips")).toBeNull();
  await page.set({
    approval: {
      ...pending,
      presentation: { ...presentation, pluginId: "files", toolName: "write", agentId: "main" },
    },
  });
  expect(page.all(".approval-page__chip").map(page.text)).toEqual(["files", "write", "main"]);
});
