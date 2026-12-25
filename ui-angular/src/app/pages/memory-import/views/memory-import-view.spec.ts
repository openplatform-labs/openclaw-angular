import type { MigrationsMemoryApplyResult } from "@openclaw/gateway-protocol";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { i18n } from "@ui/i18n/index.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { installDialogDom } from "../../../shared/dialogs/testing/dialog-dom";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import {
  agentRoster,
  applyResult,
  check,
  createContext,
  createRequest,
  emptySummary,
  memoryPlan,
  mountPage,
} from "../testing/memory-import-fixture";

let dom: ReturnType<typeof installDialogDom>;

beforeEach(async () => {
  dom = installDialogDom();
  await i18n.setLocale("en");
});
afterEach(() => dom.restore());

function twoFiles() {
  const plan = memoryPlan();
  const [provider] = plan.providers;
  provider!.items = ["MEMORY.md", "memory_summary.md"].map((name) => ({
    id: `memory:codex:${name}`,
    status: "planned" as const,
    source: `/tmp/codex/memories/${name}`,
    details: { collectionId: "codex", collectionLabel: "Codex", relativePath: name },
  }));
  return { plan, provider: provider! };
}

const clean = (element: Element | null | undefined) =>
  element?.textContent.replace(/\s+/gu, " ").trim();

it("shows why a memory file conflicts without changing a ready row", async () => {
  const { plan, provider } = twoFiles();
  Object.assign(provider.items[0]!, {
    status: "conflict",
    reason: "target is not a regular file",
  });
  const page = await mountPage(
    createContext(createRequest({ "migrations.memory.plan": () => plan })),
  );
  await page.waitForButton("import-provider-button");
  const rows = page.root.querySelectorAll(".memory-import__files li");
  expect(rows[0]?.textContent).toContain(
    "Something else with this name is already there and can't be replaced.",
  );
  expect(clean(rows[1])).toBe("memory_summary.mdReady");
  expect(page.text()).toContain("Conflicts: 1");
});

it("groups memory files and toggles a collection without an unnecessary agent picker", async () => {
  const { plan } = twoFiles();
  const page = await mountPage(
    createContext(createRequest({ "migrations.memory.plan": () => plan })),
  );
  await page.waitForButton("import-provider-button");
  expect(page.text()).toContain("MEMORY.md");
  expect(page.text()).toContain("memory_summary.md");
  expect(page.text()).toContain("/tmp/openclaw-research/memory/imports/");
  expect(page.text()).toContain("Consolidated Codex memory files.");
  expect(page.text()).not.toContain("Import Codex memory.");
  expect(page.root.querySelector("openclaw-agent-select")).toBeNull();
  expect(page.text()).not.toContain("Destination agent");
  expect(page.text()).toContain("2 selected");

  check(page.boxes()[0]!, false);
  page.detect();
  expect(page.text()).toContain("Select at least one file");
  expect(page.button("import-provider-button")?.disabled).toBe(true);
  check(page.boxes()[0]!, true);
  page.detect();
  expect(page.text()).toContain("2 selected");
});

it("tells agents of the same name apart and moves to the chosen one", async () => {
  prepareJsdomForPopovers();
  const context = createContext(
    createRequest({ "migrations.memory.plan": ({ agentId }) => memoryPlan(agentId) }),
  );
  const roster = agentRoster("research", "writer");
  roster.agents = roster.agents.map((agent) => ({ ...agent, name: "Research" }));
  context.agents.state.agentsList = roster;
  const page = await mountPage(context);
  const picker = page.root.querySelector('openclaw-agent-select[name="memory-import-agent"]')!;
  picker.querySelector<HTMLButtonElement>("button")!.click();
  await page.eventually(() => expect(document.querySelectorAll("[role=option]")).toHaveLength(2));
  const options = [...document.querySelectorAll<HTMLElement>("[role=option]")];
  expect(options.map(clean)).toEqual([
    expect.stringMatching(/Research.*research/u),
    expect.stringMatching(/Research.*writer/u),
  ]);
  options[1]!.click();
  expect(context.agentSelection.set).toHaveBeenCalledExactlyOnceWith("writer");
  expect(context.replace).not.toHaveBeenCalled();
});

it("asks for an agent when the address names one that is gone", async () => {
  const request = createRequest({ "migrations.memory.plan": () => memoryPlan() });
  const context = createContext(request);
  const location = { pathname: "/memory-import", search: "?agent=gone", hash: "" };
  Object.assign(context.router, { getState: () => ({ location }) });
  const page = await mountPage(context);
  expect(request).not.toHaveBeenCalled();
  expect(page.text()).toContain("Destination agent");
  expect(page.text()).toContain("Choose an agent");
  expect(page.root.querySelector("[data-test-id='memory-session-backfill']")).toBeNull();
});

it("explains the cursor reset before confirming session backfill rollback", async () => {
  const request = createRequest({
    "migrations.memory.plan": () => memoryPlan(),
    "memory.sessionBackfill.rollback.markdown": () => ({ removedStagedEntries: 4 }),
  });
  const page = await mountPage(createContext(request));
  page.button("backfill-rollback")!.click();
  await page.waitForButton("backfill-rollback-confirm", false);
  expect(page.text()).toContain("Remove only unchanged excerpts imported for this agent");
  expect(page.text()).toContain("Session backfill cursors are rewound");
  expect(page.button("import-provider-button")?.disabled).toBe(true);
  page.button("backfill-rollback-confirm")!.click();
  await page.eventually(() => expect(page.text()).toContain("Session backfill rolled back"));
  expect(page.text()).toContain("Imported excerpts removed: 4");
  expect(page.button("backfill-rollback-confirm")).toBeNull();
  expect(request.mock.calls.at(-1)).toEqual([
    "memory.sessionBackfill.rollback.markdown",
    { agentId: "research" },
  ]);
});

it("explains legacy omissions beside a preview", async () => {
  const page = await mountPage(
    createContext(
      createRequest({
        "migrations.memory.plan": () => memoryPlan(),
        "memory.sessionBackfill.preview.markdown": () => ({
          days: 1,
          candidates: 1,
          perDay: [{ day: "2026-07-01", candidateCount: 1, sample: ["Bring a notebook."] }],
          staged: 0,
          legacyProgress: [{ source: "older-session", firstLine: 3, count: 1 }],
        }),
      }),
    ),
  );
  page.button("backfill-preview")!.click();
  await page.eventually(() => expect(page.text()).toContain("Bring a notebook."));
  const result = page.root.querySelector(".memory-import__backfill-preview")!;
  expect(clean(result.querySelector("strong"))).toBe("Candidates: 1 · Days: 1");
  expect(clean(result.querySelector("app-inline-alert"))).toBe(
    "OpenClaw left out some messages to avoid duplicates. It couldn’t tell whether they’d already been imported.",
  );
});

it("serializes memory imports with backfill mutations", async () => {
  const pending = createDeferred<unknown>();
  const request = createRequest({
    "migrations.memory.plan": () => memoryPlan(),
    "memory.sessionBackfill.apply.markdown": () => pending.promise,
  });
  const page = await mountPage(createContext(request));
  await page.waitForButton("import-provider-button", false);
  page.button("backfill-apply")!.click();
  await page.waitForButton("backfill-apply", true);
  expect(page.button("import-provider-button")?.disabled).toBe(true);
  expect(page.button("backfill-rollback")?.disabled).toBe(true);
  page.button("import-provider-button")!.click();
  page.detect();
  expect(page.button("import-confirm")).toBeNull();
});

it("locks the whole page while an import is running", async () => {
  const pending = createDeferred<MigrationsMemoryApplyResult>();
  const request = createRequest({
    "migrations.memory.plan": () => memoryPlan(),
    "migrations.memory.apply": () => pending.promise,
  });
  const context = createContext(request);
  context.agents.state.agentsList = agentRoster("research", "writer");
  const page = await mountPage(context);
  await page.openImportConfirmation();
  expect(page.text()).toContain("OpenClaw creates a verified pre-import backup");
  page.button("import-confirm")!.click();
  page.detect();

  const footer = [...page.root.querySelectorAll<HTMLButtonElement>(".oc-dialog__footer button")];
  expect(footer.map((button) => button.disabled || button.ariaBusy === "true")).toEqual([
    true,
    true,
  ]);
  footer.forEach((button) => button.click());
  const dialog = page.root.querySelector("openclaw-modal-dialog")!;
  const cancel = new CustomEvent("modal-cancel", { bubbles: true, cancelable: true });
  dialog.dispatchEvent(cancel);
  expect(cancel.defaultPrevented).toBe(true);
  page.detect();
  expect(page.button("import-confirm")).not.toBeNull();
  expect(request).toHaveBeenCalledTimes(2);

  expect(page.refresh().disabled).toBe(true);
  expect(page.button("backfill-apply")?.disabled).toBe(true);
  expect(page.refuses("import-provider-button")).toBe(true);
  expect(page.boxes()[0]?.disabled).toBe(true);
  expect(page.root.querySelector<HTMLButtonElement>("openclaw-agent-select button")?.disabled).toBe(
    true,
  );
  expect(page.root.querySelector("cds-toggle")?.disabled).toBe(true);

  pending.resolve(applyResult());
  await page.eventually(() => expect(page.text()).toContain("1 files imported"));
});

it("shows partial import failures with the saved report", async () => {
  let plans = 0;
  const request = createRequest({
    "migrations.memory.plan": () => {
      const plan = memoryPlan();
      plans += 1;
      if (plans > 1) {
        Object.assign(plan.providers[0]!, { found: false, error: "provider rescan failed" });
      }
      return plan;
    },
    "migrations.memory.apply": () => ({
      providerId: "codex",
      source: "/tmp/codex",
      summary: { ...emptySummary, migrated: 1, errors: 1 },
      items: [
        {
          id: "memory:codex:MEMORY.md",
          status: "error",
          target: "/tmp/workspace/memory/imports/codex/MEMORY.md",
          reason: "replacement interrupted",
          details: {
            recoveryPath: "/tmp/workspace/.openclaw-memory-import-staging/MEMORY.md",
            recoveryRecordPath: "/tmp/migration-report/recovery-required.json",
            backupPath: "/tmp/migration-report/item-backups/MEMORY.md",
          },
        },
        {
          id: "memory:codex:memory_summary.md",
          status: "migrated",
          target: "/tmp/workspace/memory/imports/codex/memory_summary.md",
          details: { recoveryRecordPath: "/tmp/recovery-complete.json" },
        },
      ],
      reportDir: "/tmp/migration-report",
    }),
  });
  const page = await mountPage(createContext(request));
  await page.openImportConfirmation();
  page.button("import-confirm")!.click();
  await page.eventually(() => expect(page.text()).toContain("provider rescan failed"));

  const result = page.root.querySelector(".memory-import__result--incomplete");
  expect(result?.getAttribute("role")).toBe("alert");
  expect(page.text()).not.toContain("Not found");
  expect(page.button("import-provider-button")).toBeNull();
  for (const text of [
    "1 imported · 1 failed · 0 conflicts",
    "report saved",
    "/tmp/migration-report",
    "replacement interrupted",
    "/tmp/workspace/.openclaw-memory-import-staging/MEMORY.md",
    "Recovery file",
    "Recovery journal",
    "Item backup",
    "/tmp/migration-report/recovery-required.json",
    "/tmp/migration-report/item-backups/MEMORY.md",
    "/tmp/recovery-complete.json",
  ]) {
    expect(clean(result)).toContain(text);
  }
});

it("remembers for each entry of the history which file lists were open", async () => {
  const entry = (key: string) => ({ key });
  const navigation = Object.assign(new EventTarget(), { currentEntry: entry("a") });
  vi.stubGlobal("navigation", navigation);
  const page = await mountPage(
    createContext(createRequest({ "migrations.memory.plan": () => memoryPlan() })),
  );
  await page.waitForButton("import-provider-button");
  const details = page.root.querySelector("details")!;
  expect(details.open).toBe(true);
  details.open = false;
  const move = (key: string) => {
    navigation.currentEntry = entry(key);
    navigation.dispatchEvent(new Event("currententrychange"));
  };
  move("b");
  expect(details.open).toBe(true);
  // The router replaces the entry on Back: another object with the same key.
  move("a");
  expect(details.open).toBe(false);
});
