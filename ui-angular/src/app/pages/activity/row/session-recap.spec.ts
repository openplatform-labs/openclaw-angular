import type { GatewaySessionRow } from "@ui/api/types.ts";
import { describe, expect, it, vi } from "vitest";
import { find, mountView, text } from "../testing/activity-fixtures";

async function showRecap(row: GatewaySessionRow, onSummaryRetry: (row: GatewaySessionRow) => void) {
  const { root, show } = await mountView({ rows: [row], onSummaryRetry });
  return {
    recap: () => find(root, ".activity-feed__recap")!,
    update: (next: GatewaySessionRow) => show({ rows: [next], onSummaryRetry }),
  };
}

function session(activitySummary: GatewaySessionRow["activitySummary"]): GatewaySessionRow {
  return { key: "agent:main:recap", kind: "direct", updatedAt: null, activitySummary };
}

describe("Activity recap feedback", () => {
  it("updates a pending recap and retries the currently displayed session", async () => {
    const retry = vi.fn();
    const { recap, update } = await showRecap(
      session({ state: "updating", text: "", canEnsure: true }),
      retry,
    );
    expect(text(recap(), '.activity-feed__note [role="status"]')).toBe("Updating recap…");

    const current = {
      ...session({ state: "stale", text: "Current recap", canEnsure: true }),
      key: "agent:main:next",
    };
    await update(current);
    expect(find(recap(), '[role="status"]')).toBeNull();
    expect(text(recap(), "p")).toBe("Current recap");
    expect(recap().getAttribute("aria-busy")).toBe("false");
    find(recap(), "button")?.click();
    expect(retry).toHaveBeenCalledWith(current);
  });

  it.each([true, false])(
    "falls back to the saved recap, then the assistant reply (canEnsure=%s)",
    async (canEnsure) => {
      const retry = vi.fn();
      const saved = "Fixed the search. Tests passed.";
      const row = session({ state: "unavailable", text: saved, canEnsure });
      const lastAssistantMessage = { text: "Checking the search.", timestamp: 1 };
      const { recap, update } = await showRecap({ ...row, lastAssistantMessage }, retry);
      expect(text(recap(), "p")).toBe(saved);
      expect(find(recap(), ".activity-feed__note span")).toBeNull();
      const button = find(recap(), ".activity-feed__note .activity-feed__note-action");
      expect(Boolean(button)).toBe(canEnsure);
      button?.click();
      expect(retry).toHaveBeenCalledTimes(canEnsure ? 1 : 0);
      expect(recap().getAttribute("aria-busy")).toBe("false");

      const empty = session({ state: "unavailable", canEnsure });
      await update({ ...empty, lastAssistantMessage, lastMessagePreview: "User request" });
      expect(recap().textContent).toContain(lastAssistantMessage.text);
      const notice = { text: "No answer was returned.", timestamp: 2 };
      await update({ ...empty, status: "failed", lastAssistantMessage: notice });
      expect(recap().textContent).not.toContain(notice.text);
      await update({ ...empty, lastMessagePreview: "User request" });
      expect(recap().textContent).not.toContain("User request");
    },
  );

  it.each([
    ["updating", "", false, true],
    ["updating", "Search is fixed. Validation is running.", true, true],
    ["stale", "", true, false],
    ["current", "", true, false],
  ] as const)(
    "marks only pending generation busy (%s, %s, %s)",
    async (state, summary, canEnsure, busy) => {
      const { recap } = await showRecap(session({ state, text: summary, canEnsure }), vi.fn());
      expect(recap().getAttribute("aria-busy")).toBe(String(busy));
      expect(text(recap(), '.activity-feed__note [role="status"]')).toBe(
        busy && !summary ? "Updating recap…" : undefined,
      );
      if (summary) {
        const prose = find(recap(), "p");
        expect(prose?.textContent.trim()).toBe(summary);
        expect(prose?.classList.contains("text-shimmer")).toBe(busy);
      }
      if (busy) {
        expect(text(recap(), '[role="status"]')).toContain("Updating recap");
      }
    },
  );
});
