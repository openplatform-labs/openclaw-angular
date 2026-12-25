/**
 * Runs the original tests of the logic behind the inbox and the approvals in this package. Each file
 * loads inside its own suite, so that its hooks do not reach the others. sidebar-attention.test.ts,
 * -lazy-failure, -layout, -openclaw-id, sidebar-issue-item, sidebar-outbox-item and
 * sidebar-update-card render Solid components: their ports are the specs next to this one.
 */
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { beforeEach, describe, vi } from "vitest";

beforeEach(() => vi.stubGlobal("localStorage", createStorageMock()));

const sourceTests = {
  "auth deadline": () => import("@ui/components/sidebar-attention-auth-deadline.test.ts"),
  "cron events": () => import("@ui/components/sidebar-attention-cron-events.test.ts"),
  dismissals: () => import("@ui/components/sidebar-attention-dismissals.test.ts"),
  items: () => import("@ui/components/sidebar-attention-items.test.ts"),
  "plan deadline": () => import("@ui/components/sidebar-attention-plan-deadline.test.ts"),
  store: () => import("@ui/components/sidebar-attention-store.test.ts"),
  update: () => import("@ui/components/sidebar-attention-update.test.ts"),
  "approval deep link": () => import("@ui/app/approval-deep-link.test.ts"),
  "exec approval": () => import("@ui/app/exec-approval.test.ts"),
};

for (const [name, load] of Object.entries(sourceTests)) {
  describe(name, async () => {
    await load();
  });
}
