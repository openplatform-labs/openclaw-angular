import type { CronJob, CronJobsListResult, CronStatus } from "@ui/api/types.ts";
import { createCronJob, cronJobsListResponse } from "@ui/test-helpers/cron.ts";
import { expect, it } from "vitest";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { installToasts } from "../state/testing/page-root";
import type { Handlers } from "../state/testing/page-fixture";
import { eventually, openPanel, settle } from "../tools/testing/panel-fixture";
import { AgentCron } from "./agent-cron";

prepareJsdomForCarbon();

const job = (id: string, agentId = "main"): CronJob =>
  createCronJob(id, `Job ${id}`, {
    agentId,
    schedule: { kind: "every", everyMs: 60_000 },
    wakeMode: "now",
    payload: { kind: "agentTurn", message: "Synthetic summary" },
  });
const running: CronStatus = {
  enabled: true,
  triggersEnabled: true,
  jobs: 1,
  nextWakeAtMs: null,
};

async function openCron(
  handlers: Handlers,
  options: Omit<Partial<Parameters<typeof openPanel>[1]>, "handlers"> = {},
) {
  const view = await openPanel(AgentCron, {
    panel: "cron",
    ...options,
    handlers: {
      "cron.status": () => running,
      "cron.list": () => cronJobsListResponse([job("main")]),
      ...handlers,
    },
  });
  const section = (heading: string) =>
    view
      .all("app-settings-section")
      .find((entry) => entry.querySelector("h2")?.textContent?.trim() === heading)!;
  return {
    ...view,
    section,
    loading: (heading: string) =>
      section(heading).querySelector('.settings-group [aria-busy="true"]') !== null,
    alerts: () => view.texts('[role="alert"]'),
  };
}

it("loads the scheduler and the automations independently", async () => {
  const jobs = createDeferred<CronJobsListResult>();
  const status = createDeferred<CronStatus>();
  const view = await openCron({
    "cron.status": () => status.promise,
    "cron.list": () => jobs.promise,
  });
  expect(view.button("Refresh").disabled).toBe(true);
  expect(view.loading("Scheduler")).toBe(true);
  expect(view.loading("Agent automations")).toBe(true);
  expect(view.text()).not.toContain("No automations yet.");
  status.resolve({ ...running, enabled: false, jobs: 0 });
  await eventually(() => expect(view.text(view.row("Enabled"))).toContain("No"));
  expect(view.loading("Scheduler")).toBe(true);
  jobs.resolve(cronJobsListResponse());
  await eventually(() => expect(view.text()).toContain("No automations yet."));
  expect(view.loading("Scheduler")).toBe(false);
  expect(view.loading("Agent automations")).toBe(false);
  expect(view.text(view.row("Next wake"))).toContain("n/a");
});

it("keeps the rows when a later read fails", async () => {
  const status = createDeferred<CronStatus>();
  let first = true;
  let failJobs = false;
  const view = await openCron({
    "cron.status": () => (first ? status.promise : running),
    "cron.list": () => {
      if (failJobs) {
        throw new Error("Synthetic jobs unavailable");
      }
      return cronJobsListResponse([job("ready")]);
    },
  });
  await eventually(() => expect(view.text()).toContain("Job ready"));
  const row = view.row("Job ready");
  expect(view.text(view.row("Automations"))).toContain("1");
  status.reject(new Error("Synthetic status unavailable"));
  await eventually(() => expect(view.alerts()).toEqual(["Synthetic status unavailable"]));
  expect(view.text(view.row("Enabled"))).toContain("Failed");
  expect(view.row("Enabled").querySelector("[title]")?.getAttribute("title")).toBe(
    "Synthetic status unavailable",
  );
  first = false;
  view.button("Refresh").click();
  await eventually(() => {
    expect(view.alerts()).toEqual([]);
    expect(view.button("Refresh").disabled).toBe(false);
  });
  failJobs = true;
  view.button("Refresh").click();
  await eventually(() => expect(view.alerts()).toContain("Synthetic jobs unavailable"));
  expect(view.row("Job ready")).toBe(row);
  failJobs = false;
  view.button("Refresh").click();
  await eventually(() => expect(view.alerts()).toEqual([]));
  expect(view.row("Job ready")).toBe(row);
});

it("does not call a list empty that never arrived", async () => {
  let fail = true;
  const view = await openCron({
    "cron.list": () => {
      if (fail) {
        throw new Error("Synthetic jobs unavailable");
      }
      return cronJobsListResponse();
    },
  });
  await eventually(() => expect(view.alerts()).toEqual(["Synthetic jobs unavailable"]));
  expect(view.text(view.row("Automations"))).toContain("Failed");
  expect(view.text()).not.toMatch(/No automations yet|0 of/u);
  fail = false;
  view.button("Refresh").click();
  await eventually(() => expect(view.text()).toContain("No automations yet."));
  view.gateway.publish({ phase: "reconnecting" });
  view.gateway.publish({ phase: "connected" });
  await settle();
  expect(view.text()).toContain("No automations yet.");
});

it("loads more automations below the ones that are there", async () => {
  const jobs = Array.from({ length: 51 }, (_, index) => job(String(index).padStart(2, "0")));
  const view = await openCron({ "cron.list": () => cronJobsListResponse(jobs, { limit: 200 }) });
  await eventually(() => expect(view.query("app-cron-jobs-pagination cds-button")).not.toBeNull());
  const row = view.row("Job 00");
  expect(view.text()).not.toContain("Job 50");
  view.get("app-cron-jobs-pagination cds-button").click();
  await eventually(() => expect(view.text()).toContain("Job 50"));
  expect(view.row("Job 00")).toBe(row);
});

it("edits an automation on the page of the automations", async () => {
  const view = await openCron({ "cron.list": () => cronJobsListResponse([job("a/b")]) });
  await eventually(() => expect(view.text()).toContain("Job a/b"));
  const edit = view.button("Edit Job a/b") as HTMLElementTagNameMap["cds-button"];
  expect(edit.href).toBe("/automations?job=a%2Fb&tab=settings");
  expect(edit).toHaveProperty("linkRole", "link");
  const click = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
  edit.dispatchEvent(click);
  expect(click.defaultPrevented).toBe(true);
  expect(view.gateway.navigate).toHaveBeenCalledWith("cron", {
    search: "?job=a%2Fb&tab=settings",
  });
  const newTab = new MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true });
  edit.dispatchEvent(newTab);
  expect(newTab.defaultPrevented).toBe(false);
});

it("starts one automation at a time, reports a failure and lets go of another agent", async () => {
  installToasts();
  const answers = [createDeferred<unknown>(), createDeferred<unknown>()];
  let runs = 0;
  const view = await openCron({
    "cron.run": () => answers[runs++]!.promise,
    "cron.runs": () => ({ entries: [], total: 0, offset: 0, limit: 50, hasMore: false }),
    "cron.list": (params) => {
      const { agentId = "main" } = params as { agentId?: string };
      return cronJobsListResponse([job(agentId, agentId), job(`${agentId}-2`, agentId)]);
    },
  });
  await eventually(() => expect(view.text()).toContain("Job main"));
  const buttons = () =>
    view
      .all<HTMLElementTagNameMap["cds-button"]>("cds-button")
      .filter((entry) => entry.textContent?.includes("Run now"));
  buttons()[0]!.click();
  await eventually(() => expect(buttons().map(({ disabled }) => disabled)).toEqual([false, true]));
  buttons()[0]!.click();
  await settle();
  expect(runs).toBe(1);
  answers[0]!.reject(new Error("Synthetic run unavailable"));
  await eventually(() => expect(view.alerts().join()).toContain("Synthetic run unavailable"));
  expect(buttons().map(({ disabled }) => disabled)).toEqual([false, false]);

  buttons()[0]!.click();
  await eventually(() => expect(runs).toBe(2));
  view.gateway.select("writer");
  await eventually(() => expect(view.text()).toContain("Job writer"));
  expect(buttons().map(({ disabled }) => disabled)).toEqual([false, false]);
  answers[1]!.reject(new Error("Retired run failure"));
  await settle();
  expect(view.text()).not.toContain("Retired run failure");
});

it("offers no start without the right to it", async () => {
  const view = await openCron({}, { scopes: ["operator.read"] });
  await eventually(() => expect(view.text()).toContain("Job main"));
  expect(view.button("Run now").disabled).toBe(true);
});
