import { TestBed } from "@angular/core/testing";
import type { CronRunLogEntry } from "@ui/api/types.ts";
import { i18n } from "@ui/i18n/index.ts";
import { loadLazyLocaleTranslation } from "@ui/i18n/lib/registry.ts";
import type { CronProps } from "../cron-props";
import { createCronJob, cronRun } from "../state/testing/cron-fixture";
import {
  buttonOf,
  get,
  prepareJsdomForCron,
  provideCronView,
  renderCronView,
  renderPart,
  testId,
  textOf,
} from "../testing/cron-view-fixture";
import { CronRunHistory, CronRunsSection } from "./run-history";

prepareJsdomForCron();

beforeEach(() => {
  provideCronView();
});
afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const render = async (props: Partial<CronProps> = {}) =>
  (await renderPart(CronRunsSection, props)).root;
const rows = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>(".cron-run-entry")];
const part = (row: ParentNode | undefined, name: string) =>
  row && textOf(row, `.cron-run-entry__${name}`);

describe("what a run says", () => {
  it("shows each recorded outcome without borrowing the blocker that the job keeps", async () => {
    const cases: Array<[NonNullable<CronRunLogEntry["result"]>, string, string]> = [
      [{ outcome: "blocked", summary: "Source access required" }, "Blocked", "muted"],
      [{ outcome: "needs_attention", summary: "Choose the source" }, "Needs attention", "muted"],
      [{ outcome: "no_change" }, "No change", "muted"],
      [{ outcome: "progress", summary: "Processed one source" }, "Progress", "ok"],
      [{ outcome: "done", summary: "All sources processed" }, "Completed", "ok"],
    ];
    const { root } = await renderCronView({
      detailTab: "history",
      editingJob: createCronJob("job-1", {
        state: { lastMeaningfulResult: { outcome: "blocked", summary: "Old blocker", atMs: 1 } },
      }),
      runs: cases.map(([result], index) => cronRun({ ts: cases.length - index, result })),
    });
    const entries = rows(root);
    cases.forEach(([result, label, tone], index) => {
      const entry = entries[index]!;
      expect(part(entry, "status")).toBe(label);
      expect(entry.dataset["tone"]).toBe(tone);
      expect(entry.textContent).not.toContain("Old blocker");
      expect(part(entry, "summary")).toBe(result.summary);
    });
  });

  it("puts errors before a recorded result and keeps failed delivery apart", async () => {
    const [failed, blocked] = rows(
      await render({
        runs: [
          cronRun({
            ts: 2,
            status: "error",
            error: "Execution interrupted",
            result: { outcome: "done", summary: "Premature completion" },
          }),
          cronRun({
            ts: 1,
            completionStatus: "failed",
            deliveryStatus: "not-delivered",
            deliveryError: "Destination unavailable",
            result: { outcome: "blocked", summary: "Source access required" },
          }),
        ],
      }),
    );
    expect(part(failed, "status")).toBe("Error");
    expect(failed?.dataset["tone"]).toBe("danger");
    expect(failed?.textContent).toContain("Execution interrupted");
    expect(failed?.textContent).not.toContain("Premature completion");
    expect(part(blocked, "status")).toBe("Not delivered");
    expect(blocked?.dataset["tone"]).toBe("danger");
    expect(part(blocked, "facts")).toContain("Blocked");
    expect(part(blocked, "delivery-error")).toContain("Destination unavailable");
  });

  it("shows execution errors and delivery without changing the status", async () => {
    const cases: Array<[Partial<CronRunLogEntry>, string, string, string?]> = [
      [{ completionStatus: "succeeded", deliveryStatus: "delivered" }, "Completed", "Delivered"],
      [{ deliveryStatus: "not-requested" }, "Completed", "No delivery requested"],
      [{}, "Completed", "No delivery requested"],
      [
        { status: "error", completionStatus: "failed", error: "Execution failed" },
        "Error",
        "No delivery requested",
        "Execution failed",
      ],
      [{ status: "skipped", completionStatus: "failed" }, "Skipped", "No delivery requested"],
    ];
    const entries = rows(
      await render({
        runs: cases.map(([entry], index) =>
          cronRun({ ts: cases.length - index, summary: `Run ${index}`, ...entry }),
        ),
      }),
    );
    expect(entries).toHaveLength(cases.length);
    cases.forEach(([, title, facts, error], index) => {
      const entry = entries[index]!;
      expect(part(entry, "title")).toBe(title);
      expect(part(entry, "facts")).toBe(facts);
      if (error) expect(entry.textContent).toContain(error);
    });
  });

  it("shows a failed condition once, without an unknown delivery", async () => {
    const error = `cron trigger evaluation failed (internal_error): Error: ${Array(80).fill("HTTP 403").join(", ")}`;
    const [entry] = rows(
      await render({
        runs: [
          cronRun({
            status: "error",
            completionStatus: "failed",
            triggerFired: false,
            deliveryStatus: "unknown",
            runId: "receipt-1",
            sessionKey: "agent:main:cron:job-1",
            error,
          }),
        ],
      }),
    );
    expect(part(entry, "title")).toContain("Condition check failed");
    expect(part(entry, "facts")).toBe("");
    expect(part(entry, "meta") ?? "").not.toContain("403");
    expect(entry?.textContent.split(error)).toHaveLength(2);
    const clamped = get(entry!, ".cron-error--clamped");
    const more = [...entry!.querySelectorAll("button:not(.cron-run-entry__header)")];
    expect(more.map((button) => button.textContent?.trim())).toEqual(["Show details"]);
    get(entry!, "button:not(.cron-run-entry__header)").click();
    await vi.waitFor(() => expect(clamped.classList).not.toContain("cron-error--clamped"));
    expect(more[0]?.getAttribute("aria-expanded")).toBe("true");
    expect(entry?.classList).not.toContain("cron-run-entry--expanded");
  });

  it("keeps explanations of a delivery and drops copies of the error", async () => {
    const [failed, uncertain, copied] = rows(
      await render({
        runs: [
          cronRun({
            ts: 3,
            summary: "Report ready",
            deliveryStatus: "not-delivered",
            deliveryError: "Telegram chat not found",
          }),
          cronRun({
            ts: 2,
            summary: "Report ready",
            deliveryStatus: "unknown",
            deliveryError: "Send returned no message id",
          }),
          cronRun({
            ts: 1,
            status: "error",
            error: "boom",
            deliveryStatus: "unknown",
            deliveryError: "boom",
          }),
        ],
      }),
    );
    expect(part(failed, "delivery-error")).toBe("Delivery failed: Telegram chat not found");
    expect(part(uncertain, "delivery-error")).toBe("Delivery: Send returned no message id");
    expect(part(uncertain, "facts")).toContain("Unknown");
    expect(part(copied, "delivery-error")).toBeUndefined();
  });

  it("formats tokens and durations", async () => {
    const [total, split, zero, invalid, unknown] = rows(
      await render({
        runs: [
          { jobId: "total", durationMs: 90_000, usage: { total_tokens: 1_234_567 } },
          { jobId: "split", durationMs: 500, usage: { input_tokens: 50_000, output_tokens: 999 } },
          { jobId: "zero", durationMs: 0 },
          { jobId: "invalid", durationMs: -1 },
          { jobId: "unknown" },
        ].map((entry, index) => cronRun({ ts: 7 - index, ...entry })),
      }),
    );
    expect(part(total, "facts")).toContain("1.2M Tokens");
    expect(part(total, "facts")).toContain("1m 30s");
    expect(total?.textContent).not.toMatch(/1234567|90000ms/u);
    expect(part(split, "facts")).toContain("50k in / 999 out");
    expect(part(split, "facts")).toContain("500ms");
    expect(part(zero, "facts")).toContain("0ms");
    expect(part(invalid, "facts")).toContain("n/a");
    expect(part(unknown, "facts")).not.toContain("n/a");
  });

  it("redacts and escapes why nothing was sent", async () => {
    const [entry] = rows(
      await render({
        runs: [
          cronRun({
            deliveryStatus: "not-delivered",
            deliverySuppressionReason: "silent <img src=x onerror=alert(1)> Bearer abcdefghijkl",
          }),
        ],
      }),
    );
    const facts = get(entry!, ".cron-run-entry__facts");
    expect(facts.textContent).toContain("Delivery suppression: silent <img");
    expect(facts.textContent).toContain("Bearer [redacted]");
    expect(facts.textContent).not.toContain("abcdefghijkl");
    expect(facts.querySelector("img")).toBeNull();
  });

  it("shows the next run that was recorded as a date, not as a time from now", async () => {
    const [entry] = rows(
      await render({
        runs: [cronRun({ runAtMs: 1, nextRunAtMs: Date.UTC(2020, 5, 15, 12) })],
      }),
    );
    expect(part(entry, "meta")).toMatch(/Next .*2020/u);
    expect(part(entry, "meta")).not.toMatch(/Due|ago/u);
  });
});

describe("opening a run", () => {
  const summary = "**bold** [Report](https://example.com/report) <script>alert(1)</script>";

  it("shows links and cleaned markdown only then", async () => {
    const [entry] = rows(await render({ runs: [cronRun({ summary })] }));
    const body = () => get(entry!, ".cron-run-entry__summary");
    expect(body().textContent).toContain("bold Report");
    expect(body().querySelector("a")).toBeNull();
    const header = get(entry!, ".cron-run-entry__header");
    expect(header.getAttribute("aria-expanded")).toBe("false");
    header.click();
    await vi.waitFor(() => expect(body().querySelector("strong")?.textContent).toBe("bold"));
    expect(header.getAttribute("aria-expanded")).toBe("true");
    expect(document.getElementById(header.getAttribute("aria-controls")!)?.hidden).toBe(false);
    expect(body().querySelector("a")?.getAttribute("href")).toBe("https://example.com/report");
    expect(body().querySelector("script")).toBeNull();
  });

  it("opens with a click beside the text, but not while text is selected or on a link", async () => {
    const { fixture, root } = await renderPart(CronRunsSection, { runs: [cronRun({ summary })] });
    const [entry] = rows(root);
    const open = () => entry!.classList.contains("cron-run-entry--expanded");
    const selection = vi.spyOn(window, "getSelection");
    selection.mockReturnValue({ toString: () => "bold" } as Selection);
    get(entry!, ".cron-run-entry__summary").click();
    await fixture.whenStable();
    expect(open()).toBe(false);
    selection.mockReturnValue({ toString: () => "" } as Selection);
    get(entry!, ".cron-run-entry__summary").click();
    await fixture.whenStable();
    expect(open()).toBe(true);
    const link = get(entry!, "a");
    link.addEventListener("click", (event) => event.preventDefault());
    link.click();
    await fixture.whenStable();
    expect(open()).toBe(true);
  });

  it("opens the run that a link points to, and offers all runs again", async () => {
    const onRunsFiltersChange = vi.fn();
    const root = await render({
      highlightedRunId: "run-2",
      runs: [cronRun({ ts: 2, runId: "run-2" }), cronRun({ ts: 1, runId: "run-1" })],
      onRunsFiltersChange,
    });
    expect(rows(root).map((row) => row.className)).toEqual([
      "cron-run-entry cron-run-entry--highlighted cron-run-entry--expanded",
      "cron-run-entry",
    ]);
    buttonOf(root, i18n.t("cron.linkedRun.showAll"))!.click();
    expect(onRunsFiltersChange).toHaveBeenCalledExactlyOnceWith({ cronRunsRunId: null });
  });

  it("hands every row to the page and takes it back", async () => {
    const release = vi.fn();
    const onRunMount = vi.fn<NonNullable<CronProps["onRunMount"]>>(() => release);
    const { root, update } = await renderPart(CronRunsSection, {
      runs: [cronRun({ summary: "First" })],
      onRunMount,
    });
    const [entry] = rows(root);
    expect(onRunMount).toHaveBeenCalledExactlyOnceWith(entry, expect.any(Function));
    await update({ runs: [cronRun({ summary: "Second" })] });
    expect(rows(root)[0]).toBe(entry);
    expect(part(entry, "summary")).toBe("Second");
    expect(onRunMount.mock.calls[0]![1]()).toMatchObject({ summary: "Second" });
    expect(release).not.toHaveBeenCalled();
    await update({ runs: [] });
    expect(release).toHaveBeenCalledOnce();
  });
});

describe("runs in progress", () => {
  const runsInProgress = [
    { id: "late", name: "Late", runningAtMs: 20 },
    { id: "early", name: "Early", runningAtMs: 10 },
  ];
  const names = (root: ParentNode) => rows(root).map((row) => part(row, "title"));
  const activity = async (props: Partial<CronProps>) =>
    (
      await renderPart(
        CronRunsSection,
        { runs: [cronRun({ jobName: "Done" })], ...props },
        // The compact job of the Gateway has more than the rows need.
        { showJobName: true },
      )
    ).root;

  it("come first, and last from the oldest on", async () => {
    const jobs = runsInProgress as unknown as CronProps["runsInProgress"];
    expect(names(await activity({ runsInProgress: jobs }))).toEqual([
      "Late · Running",
      "Early · Running",
      "Done · Completed",
    ]);
    const oldest = { runsInProgress: jobs, runsSortDir: "asc" as const };
    expect(names(await activity(oldest))).toEqual([
      "Done · Completed",
      "Early · Running",
      "Late · Running",
    ]);
    expect(names(await activity({ ...oldest, runsHasMore: true }))).toEqual(["Done · Completed"]);
  });

  it("are left out where a filter could not check them", async () => {
    const jobs = runsInProgress as unknown as CronProps["runsInProgress"];
    for (const filter of [
      { runsQuery: "x" },
      { runsStatuses: ["ok" as const] },
      { runsDeliveryStatuses: ["unknown" as const] },
      { highlightedRunId: "run-9" },
    ]) {
      expect(names(await activity({ runsInProgress: jobs, ...filter }))).toEqual([
        "Done · Completed",
      ]);
    }
  });

  it("show for a job before it has any history", async () => {
    const { root } = await renderCronView({
      detailTab: "history",
      editingJob: createCronJob("job-1", { state: { runningAtMs: 1 } }),
    });
    expect(part(rows(root)[0], "status")).toBe("Running");
    expect(root.textContent).not.toContain("No activity yet.");
  });
});

describe("a history without rows", () => {
  it("only gives advice once it is settled, and a retry after a failure", async () => {
    for (const runsState of ["idle", "pending", "failed"] as const) {
      for (const runsQuery of ["", "fail"]) {
        const onRetryRuns = vi.fn();
        const root = await render({
          runsState,
          runsError:
            runsState === "failed" ? { reason: "load", detail: "History unavailable" } : null,
          runsQuery,
          onRetryRuns,
        });
        expect(root.textContent).not.toContain("No activity yet.");
        expect(root.textContent).not.toContain("No activity matches the current filters.");
        expect(root.querySelector(testId("cron-runs-loading")) !== null).toBe(
          runsState === "pending",
        );
        expect(root.getAttribute("aria-busy")).toBe(String(runsState === "pending"));
        const retry = buttonOf(root, "Retry");
        expect(retry !== undefined).toBe(runsState === "failed");
        retry?.click();
        expect(onRetryRuns).toHaveBeenCalledTimes(runsState === "failed" ? 1 : 0);
      }
    }
    expect(textOf(await render(), ".cron-empty-state")).toContain("No activity yet.");
    expect(textOf(await render({ runsQuery: "fail" }), ".cron-runs__empty")).toBe(
      "No activity matches the current filters.",
    );
  });

  it("keeps the rows it has beside an error", async () => {
    const root = await render({
      runsState: "failed",
      runsError: { reason: "load", detail: "History unavailable" },
      runs: [cronRun({ status: undefined, summary: "Previously accepted run" })],
    });
    expect(rows(root)[0]?.textContent).toContain("Previously accepted run");
    const alert = get<HTMLElement>(root, "[role=alert]");
    expect(alert.querySelector("cds-callout-notification")).toMatchObject({
      title: "Couldn’t load run history.",
    });
    expect(alert.querySelector("details:not([open]) code")?.textContent).toBe(
      "History unavailable",
    );
  });

  it("offers no retry where the reader may not read", async () => {
    const root = await render({
      runsState: "failed",
      runsError: { reason: "blocked", detail: "" },
      runsHasMore: true,
    });
    expect(buttonOf(root, "Retry")).toBeUndefined();
    expect(root.querySelector(".cron-load-more")).toBeNull();
  });

  it("explains a condition that never became true", async () => {
    for (const [checkCount, hint] of [
      [0, "cron.runs.emptyConditionUnchecked"],
      [1, "cron.runs.emptyConditionHintOne"],
      [4, "cron.runs.emptyConditionHint"],
    ] as const) {
      const { root } = await renderPart(CronRunsSection, {}, { conditionActivity: { checkCount } });
      expect(textOf(root, ".cron-empty-state")).toContain(i18n.t(hint, { count: `${checkCount}` }));
      expect(textOf(root, `${testId("cron-condition-activity")} dd`)).toBe(String(checkCount));
    }
  });
});

describe("filters", () => {
  async function triggers(props: Partial<CronProps>) {
    const root = await render(props);
    return ["status", "delivery"].map((filter) =>
      get(root, `[data-filter="${filter}"] .cron-filter-dropdown__trigger`),
    );
  }

  async function expectLabels(props: Partial<CronProps>, labels: string[], visible?: string[]) {
    const found = await triggers(props);
    expect(found.map((trigger) => trigger.getAttribute("aria-label"))).toEqual(labels);
    if (visible) expect(found.map((trigger) => trigger.textContent?.trim())).toEqual(visible);
  }

  it("say what is chosen", async () => {
    await expectLabels({}, ["Status All statuses", "Delivery All delivery"]);
    await expectLabels({ runsStatuses: ["error"], runsDeliveryStatuses: ["delivered"] }, [
      "Status Error",
      "Delivery Delivered",
    ]);
    await expectLabels(
      { runsStatuses: ["error", "ok"], runsDeliveryStatuses: ["not-delivered", "delivered"] },
      ["Status Completed, Error", "Delivery Delivered, Not delivered"],
      ["Completed, Error", "Delivered, Not delivered"],
    );
    await expectLabels(
      {
        runsStatuses: ["error", "ok", "skipped"],
        runsDeliveryStatuses: ["delivered", "not-delivered", "unknown"],
      },
      [
        "Status Completed +2 (Completed, Error, and Skipped)",
        "Delivery Delivered +2 (Delivered, Not delivered, and Unknown)",
      ],
      ["Completed +2", "Delivered +2"],
    );
  });

  it("join the choices as the language of the page does", async () => {
    const german = await loadLazyLocaleTranslation("de");
    try {
      i18n.registerTranslation("de", {
        cron: {
          runs: {
            status: "Status",
            delivery: "Zustellung",
            runStatusOk: "Erledigt",
            runStatusError: "Fehler",
            runStatusSkipped: "Übersprungen",
            deliveryDelivered: "Zugestellt",
            deliveryNotDelivered: "Nicht zugestellt",
            deliveryUnknown: "Unbekannt",
          },
        },
      });
      await i18n.setLocale("de");
      await expectLabels(
        {
          runsStatuses: ["ok", "error", "skipped"],
          runsDeliveryStatuses: ["delivered", "not-delivered", "unknown"],
        },
        [
          "Status Erledigt +2 (Erledigt, Fehler und Übersprungen)",
          "Zustellung Zugestellt +2 (Zugestellt, Nicht zugestellt und Unbekannt)",
        ],
      );
    } finally {
      i18n.registerTranslation("de", german ?? {});
      await i18n.setLocale("en");
    }
  });

  it("add and remove choices, clear them, and change the order", async () => {
    const onRunsFiltersChange = vi.fn();
    const { root } = await renderPart(CronRunsSection, {
      runsStatuses: ["error"],
      onRunsFiltersChange,
    });
    const choose = async (filter: string, label: string) => {
      const trigger = get(root, `[data-filter="${filter}"] .cron-filter-dropdown__trigger`);
      if (trigger.getAttribute("aria-expanded") !== "true") trigger.click();
      const item = await vi.waitFor(() => {
        const found = [...document.querySelectorAll<HTMLElement>('[role^="menuitem"]')].find(
          (candidate) => candidate.textContent?.trim() === label,
        );
        expect(found, label).toBeDefined();
        return found!;
      });
      item.click();
    };
    await choose("status", "Completed");
    expect(onRunsFiltersChange).toHaveBeenLastCalledWith({ cronRunsStatuses: ["error", "ok"] });
    // The page has not handed the first choice back yet. The second one still builds on it.
    await choose("status", "Error");
    expect(onRunsFiltersChange).toHaveBeenLastCalledWith({ cronRunsStatuses: ["ok"] });
    await choose("status", "Clear");
    expect(onRunsFiltersChange).toHaveBeenLastCalledWith({ cronRunsStatuses: [] });
    await choose("sort", "Oldest first");
    expect(onRunsFiltersChange).toHaveBeenLastCalledWith({ cronRunsSortDir: "asc" });
  });

  it("are hidden in the history of a job until something is filtered", async () => {
    const history = async (props: Partial<CronProps>) =>
      (
        await renderPart(CronRunHistory, props, {
          heading: "Activity",
          job: createCronJob("job-1"),
        })
      ).root;
    const closed = await history({});
    const toggle = get(closed, testId("cron-runs-filters-toggle"));
    const filters = document.getElementById(toggle.getAttribute("aria-controls")!)!;
    expect([toggle.getAttribute("aria-expanded"), filters.hidden]).toEqual(["false", true]);
    toggle.click();
    await vi.waitFor(() => expect(filters.hidden).toBe(false));
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    for (const filter of [{ runsQuery: "x" }, { runsSortDir: "asc" as const }]) {
      const open = await history(filter);
      expect(get(open, testId("cron-runs-filters-toggle")).getAttribute("aria-expanded")).toBe(
        "true",
      );
    }
  });
});

describe("a better way to run an automation", () => {
  const offer = {
    kind: "script" as const,
    reason: "It always does the same.",
    script: "return {};",
    tokensPerRun: 12_000,
  };
  const job = (configRevision: string) =>
    createCronJob("job-1", {
      configRevision,
      state: { review: { configRevision: "r1", offer } as never },
    });
  const render = async (props: Partial<CronProps>, configRevision = "r1", busy = false) =>
    (
      await renderPart(CronRunHistory, props, {
        heading: "Activity",
        job: job(configRevision),
        busy,
      })
    ).root;

  it("is offered with what it saves, and is applied or put away", async () => {
    const onApplyReviewOffer = vi.fn();
    const root = await render({ onApplyReviewOffer });
    const alert = get(root, testId("cron-review-offer"));
    expect(alert.textContent).toContain(offer.reason);
    expect(alert.textContent).toContain(i18n.t("cron.review.savings", { count: "12k" }));
    expect(alert.querySelector("pre")?.textContent).toBe(offer.script);
    buttonOf(alert, i18n.t("cron.review.switch"))!.click();
    expect(onApplyReviewOffer).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ id: "job-1" }),
      offer,
    );
    buttonOf(alert, i18n.t("cron.review.notNow"))!.click();
    await vi.waitFor(() => expect(root.querySelector(testId("cron-review-offer"))).toBeNull());
  });

  it("is not offered for other settings or to somebody who may not change them", async () => {
    const found = (root: ParentNode) => root.querySelector(testId("cron-review-offer"));
    expect(found(await render({}, "r2"))).toBeNull();
    expect(found(await render({ canManageJob: () => false }))).toBeNull();
    const onApplyReviewOffer = vi.fn();
    const busy = await render({ onApplyReviewOffer }, "r1", true);
    const apply = buttonOf(busy, i18n.t("cron.review.switch"))!;
    expect(apply.disabled).toBe(true);
    apply.click();
    expect(onApplyReviewOffer).not.toHaveBeenCalled();
  });
});
