import { TestBed } from "@angular/core/testing";
import type { CronJob } from "@ui/api/types.ts";
import type { CronProps } from "../cron-props";
import { createCronJob } from "../state/testing/cron-fixture";
import {
  get,
  prepareJsdomForCron,
  provideCronView,
  renderCronView,
  testId,
  textOf,
} from "../testing/cron-view-fixture";

prepareJsdomForCron();

beforeEach(() => {
  provideCronView();
});
afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
});

async function render(overrides: Partial<CronJob>, props: Partial<CronProps> = {}) {
  const { root } = await renderCronView({
    editingJob: createCronJob("job-1", overrides),
    detailTab: "history",
    ...props,
  });
  return root;
}
const warning = (root: ParentNode) => textOf(root, ".cron-failure-details");

it("tells an automatic stop from a pause", async () => {
  const root = await render({
    enabled: false,
    state: {
      autoDisabled: { reason: "consecutive-failures", atMs: 10, consecutiveErrors: 10 },
      lastRunStatus: "error",
      lastError: "Provider rejected the request",
      lastDiagnosticSummary: "No response was recorded",
    },
  });
  expect(textOf(root, testId("cron-toggle-enabled"))).toContain("Auto-disabled");
  expect(root.querySelector(".cron-error-details__text")).toBeNull();
  const toggle = get(root, testId("cron-failure-details-toggle"));
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  toggle.click();
  await vi.waitFor(() => expect(toggle.getAttribute("aria-expanded")).toBe("true"));
  const cause = document.getElementById(toggle.getAttribute("aria-controls")!);
  expect(cause?.textContent).toBe("Provider rejected the request — No response was recorded");
  expect(warning(root)).toContain("Check for completed actions before running again");
  expect(warning(root)).not.toContain("Paused");
});

it("keeps a diagnostic when the failed run has no message", async () => {
  const root = await render({
    state: {
      lastRunStatus: "error",
      lastRunAtMs: 10,
      lastDiagnosticSummary: "The attempt ended before producing a result.",
    },
  });
  get(root, testId("cron-failure-details-toggle")).click();
  await vi.waitFor(() =>
    expect(textOf(root, ".cron-error-details__text")).toBe(
      "There’s no error message here. Check Activity history to see if the run is listed. — The attempt ended before producing a result.",
    ),
  );
});

it("does not report an old error of a paused automation", async () => {
  const root = await render({
    enabled: false,
    state: { lastRunStatus: "error", lastError: "Historical failure" },
  });
  expect(textOf(root, testId("cron-toggle-enabled"))).toContain("Paused");
  expect(warning(root)).toBeUndefined();
});

it("says that a failed automation runs again", async () => {
  const text = warning(
    await render({
      state: {
        lastRunStatus: "error",
        nextRunAtMs: Date.UTC(2026, 10, 5),
        lastError: "Temporary provider failure",
      },
    }),
  );
  expect(text).toContain("Next run is scheduled");
  expect(text).not.toMatch(/No further run|will not retry/u);
});

it("says that a new run has started", async () => {
  const text = warning(
    await render({
      state: { lastRunStatus: "error", runningAtMs: 10, lastError: "Previous failure" },
    }),
  );
  expect(text).toContain("A new run is in progress");
  expect(text).not.toContain("No further run");
});

it("leads to the run that failed", async () => {
  const onRunsFiltersChange = vi.fn();
  const failed = { lastRunStatus: "error" as const, lastRunAtMs: 10, lastError: "Failed" };
  const root = await render({ state: failed }, { onRunsFiltersChange });
  get(root, testId("cron-review-failed-run")).click();
  expect(onRunsFiltersChange).toHaveBeenCalledExactlyOnceWith({
    cronRunsRunId: expect.stringContaining("10"),
  });
});
