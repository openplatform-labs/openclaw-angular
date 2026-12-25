import { TestBed } from "@angular/core/testing";
import type { ApplicationContext } from "@ui/app/context-types.ts";
import { describe, expect, it, vi } from "vitest";
import { openModals } from "../../../shared/dialogs/testing/dialog-dom";
import { OPEN_OWNER_INBOX_ACTION } from "../../../shell/attention/owner-inbox-action.token";
import { openClawIdPage } from "./testing/dialog-fixture";

// What the dialogs do is covered by ui/src/lib/openclaw-id/open-browser-approval.test.ts.
describe("OPEN_OWNER_INBOX_ACTION", () => {
  it("opens nothing for an alert that is no longer listed", async () => {
    const page = await openClawIdPage();
    const refreshOpenClawId = vi.fn();
    // SAFETY: an alert that has gone reads nothing of the context.
    const context = {
      sidebarAttention: { refreshOpenClawId },
      gateway: { snapshot: { client: null }, connectionRevision: 1 },
    } as unknown as ApplicationContext;
    const open = TestBed.inject(OPEN_OWNER_INBOX_ACTION);
    for (const kind of ["openClawIdBrowserApproval", "openClawIdRecovery"] as const) {
      const action = { kind, remote: false, label: "Review" } as Parameters<typeof open>[1];
      await expect(open(context, action, () => false)).resolves.toBeUndefined();
    }
    await page.settle();
    expect(openModals()).toHaveLength(0);
    expect(refreshOpenClawId).not.toHaveBeenCalled();
  });
});
