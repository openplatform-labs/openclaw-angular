import type { CronCompactJob } from "@ui/api/types.ts";
import { sectionListsItems } from "../../../core/navigation/section-navigation";
import { SidebarAutomations } from "./sidebar-automations";
import { DEFAULT_AUTOMATIONS_FILTER, setAutomationsFilter } from "./substitutes/automations-filter";
import { startView } from "./testing/view-fixture";

const LINKS = ".sidebar-automations a[href*='?job=']";

function job(id: string, name: string, extra: object = {}) {
  return { id, name, enabled: true, updatedAtMs: 0, ...extra };
}

const inventory = (jobs: object[], extra: object = {}) => ({
  jobs,
  total: jobs.length,
  offset: 0,
  limit: 200,
  snapshotRevision: "1",
  hasMore: false,
  nextOffset: null,
  ...extra,
});

/** 250 automations in pages. */
function pages(params: unknown) {
  const { offset = 0, limit = 50 } = params as { offset?: number; limit?: number };
  const next = Math.min(250, offset + limit);
  return inventory(
    Array.from({ length: next - offset }, (_, index) =>
      job(`job-${offset + index}`, `Automation ${String(offset + index).padStart(3, "0")}`),
    ),
    { total: 250, offset, limit, hasMore: next < 250, nextOffset: next < 250 ? next : null },
  );
}

beforeEach(() => setAutomationsFilter(DEFAULT_AUTOMATIONS_FILTER));

it("lists every automation, past the first page of the inventory", async () => {
  const { all, until } = await startView(SidebarAutomations, { handlers: { "cron.list": pages } });
  await until(() => expect(all(LINKS)).toHaveLength(250));
});

it("keeps a failed inventory reachable and retries its own read", async () => {
  let failed = false;
  const { all, content, socket, until } = await startView(SidebarAutomations, {
    handlers: {
      "cron.list": (params) => {
        if (!failed) {
          failed = true;
          throw new Error("Compact inventory unavailable");
        }
        return pages(params);
      },
    },
  });
  await until(() => expect(content.textContent).toContain("Compact inventory unavailable"));
  expect(sectionListsItems("automations")).toBe(true);
  const reads = socket.calls("cron.list").length;
  all<HTMLButtonElement>("button")
    .find((button) => button.textContent?.trim() === "Retry")
    ?.click();
  await until(() => expect(all(LINKS)).toHaveLength(250));
  expect(socket.calls("cron.list").length).toBeGreaterThan(reads);
  expect(content.textContent).not.toContain("Compact inventory unavailable");
});

it("keeps its rows while the tab is hidden and reads again when it returns", async () => {
  const { all, content, emit, setVisibility, settle, socket, until } = await startView(
    SidebarAutomations,
    {
      handlers: { "cron.list": pages },
    },
  );
  await until(() => expect(all(LINKS)).toHaveLength(250));
  setVisibility("hidden");
  await settle();
  const reads = socket.calls("cron.list").length;
  await emit("cron.inventory.changed", {});
  expect(all(LINKS)).toHaveLength(250);
  expect(socket.calls("cron.list")).toHaveLength(reads);
  setVisibility("visible");
  await until(() => expect(socket.calls("cron.list").length).toBeGreaterThan(reads));
  await until(() => expect(all(LINKS)).toHaveLength(250));
  expect(content.textContent).not.toContain("no longer presented");
});

it("asks for nothing, and shows no rows, without the method", async () => {
  const { all, socket, until } = await startView(SidebarAutomations);
  await until(() => expect(all(".sidebar-automations a").length).toBeGreaterThan(0));
  expect(all(LINKS)).toEqual([]);
  expect(socket.calls("cron.list")).toEqual([]);
});

describe("groups", () => {
  const missed = {
    lastRunStatus: "ok",
    lastDeliveryStatus: "not-delivered",
    lastDeliveryError: "Destination unavailable",
  };
  const JOBS = [
    job("ok", "Healthy", {
      oneShotEnded: true,
      lastRunStatus: "ok",
      lastDeliveryStatus: "not-delivered",
      deliverySuppressionReason: "silent",
    }),
    job("missed", "Morning report", missed),
    job("error", "Broken", { lastRunStatus: "error", runningAtMs: 1 }),
    job("stopped", "Stopped", { enabled: false, autoDisabled: true }),
    job("paused", "Resting", { enabled: false, ...missed }),
    job("retained", "Sent once", {
      enabled: false,
      updatedAtMs: 2000,
      lastRunAtMs: 2000,
      oneShotEnded: true,
      ...missed,
    }),
    job("result", "Flight prices", {
      lastRunStatus: "ok",
      lastMeaningfulResult: { outcome: "progress", summary: "Round trip down to $612", atMs: 5 },
    }),
    job("ended", "Release check", {
      enabled: false,
      updatedAtMs: 2000,
      oneShotEnded: true,
      lastRunStatus: "error",
    }),
  ];

  async function start() {
    const view = await startView(SidebarAutomations, {
      handlers: { "cron.list": () => inventory(JOBS) },
      prepare: ({ sidebarAttention }) =>
        void vi.spyOn(sidebarAttention, "isAutomationResultRead").mockReturnValue(false),
    });
    const group = (label: string) => view.find(`[role='group'][aria-label='${label}']`);
    const names = (label: string) =>
      [...group(label).querySelectorAll(".sidebar-automations__name")].map((name) =>
        name.textContent?.trim(),
      );
    return { ...view, group, names };
  }

  it("shows failures, unread results and the ends of what ran once", async () => {
    const { group, names, onNavigate, until } = await start();
    const failure = (label: string) =>
      group(label).querySelector<HTMLAnchorElement>("a.sidebar-session-group-status");
    await until(() =>
      expect(names("Needs attention")).toEqual(["Broken", "Morning report", "Stopped"]),
    );
    expect(group("Needs attention").querySelector("a[href$='?job=missed']")?.textContent).toContain(
      "Not delivered",
    );
    expect(names("Active")).toEqual(["Healthy"]);
    expect(names("Unread")).toEqual(["Flight prices"]);
    expect(group("Unread").textContent).toContain("Round trip down to $612");
    const running = group("Needs attention").querySelector(".sidebar-automations__row");
    expect(running?.querySelector(".sidebar-automations__byline")?.textContent?.trim()).toBe(
      "Running",
    );
    expect(running?.querySelector(".session-run-spinner")).not.toBeNull();
    expect(failure("Active")).toBeNull();

    group("Paused").querySelector("button")?.click();
    await until(() => expect(names("Paused")).toEqual(["Resting"]));
    expect(group("Paused").textContent).not.toContain("Not delivered");

    failure("History")?.click();
    expect(onNavigate).toHaveBeenCalledWith("cron", { search: "?job=ended" });
    await until(() => expect(names("History")).toEqual(["Release check", "Sent once"]));
    const retained = group("History").querySelector("a[href$='?job=retained']");
    expect(retained?.textContent).toContain("Not delivered · Last run");
    expect(retained?.querySelector("[aria-label='Failed']")).toBeNull();
  });

  it("opens the group that the filter asks for and lets the reader close it", async () => {
    const { all, group, names, until } = await start();
    await until(() => expect(names("Active")).toEqual(["Healthy"]));
    setAutomationsFilter({ ...DEFAULT_AUTOMATIONS_FILTER, status: "history" });
    await until(() => expect(names("History")).toEqual(["Release check", "Sent once"]));
    expect(all("[role='group']")).toHaveLength(1);
    group("History").querySelector("button")?.click();
    await until(() => expect(names("History")).toEqual([]));
  });

  it("opens one menu, for the row that asked for it, and closes it from the same button", async () => {
    const { all, group, until } = await start();
    const buttons = () => all<HTMLButtonElement>(".sidebar-automations__more");
    await until(() => expect(buttons().length).toBeGreaterThan(2));
    buttons()[1]?.click();
    await until(() => expect(buttons().map((b) => b.ariaExpanded)[1]).toBe("true"));
    expect(buttons().filter((button) => button.ariaExpanded === "true")).toHaveLength(1);
    expect(group("Needs attention").querySelectorAll('[class*="row--menu-open"]')).toHaveLength(1);
    buttons()[1]?.click();
    await until(() => expect(buttons().every((b) => b.ariaExpanded === "false")).toBe(true));
  });
});

it("shows the automations of the selected agent only when asked to", async () => {
  const jobs: Partial<CronCompactJob>[] = [
    job("mine", "Mine"),
    job("theirs", "Theirs", { agentId: "research" }),
  ];
  const { texts, until } = await startView(SidebarAutomations, {
    handlers: { "cron.list": () => inventory(jobs) },
  });
  const names = () => texts(".sidebar-automations__name");
  setAutomationsFilter({ ...DEFAULT_AUTOMATIONS_FILTER, agentId: "research" });
  await until(() => expect(names()).toEqual(["Theirs"]));
  setAutomationsFilter({ ...DEFAULT_AUTOMATIONS_FILTER, agentId: null });
  await until(() => expect(names()).toEqual(["Mine", "Theirs"]));
});
