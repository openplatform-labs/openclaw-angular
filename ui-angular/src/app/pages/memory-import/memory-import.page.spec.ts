import { GatewayProtocolRequestError } from "@openclaw/gateway-client/browser";
import { retainGatewayResponsePayload } from "@openclaw/gateway-client/protocol-request";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { createAgentSelectionCapability } from "@ui/app/agent-selection.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/context.ts";
import { i18n } from "@ui/i18n/index.ts";
import { createAgentCapability } from "@ui/lib/agents/index.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installDialogDom } from "../../shared/dialogs/testing/dialog-dom";
import { installToasts } from "../agents/state/testing/page-root";
import {
  agentRoster,
  applyResult,
  check,
  clientOf,
  createContext,
  createRequest,
  emptySummary,
  memoryPlan,
  type MountedPage,
  mountPage,
  replaceExisting,
  setDate,
} from "./testing/memory-import-fixture";

let dom: ReturnType<typeof installDialogDom>;

beforeEach(async () => {
  dom = installDialogDom();
  await i18n.setLocale("en");
});
afterEach(() => dom.restore());

function rejection(code: string): GatewayProtocolRequestError {
  const error = new GatewayProtocolRequestError({ code, message: "Synthetic write error" });
  retainGatewayResponsePayload(error, undefined);
  return error;
}

const checked = (page: MountedPage) => page.boxes().map((box) => box.checked);

describe("MemoryImportPage", () => {
  it("shows the disconnected explanation on a cold offline load and opens the workspace on reconnect", async () => {
    const request = vi.fn(async () => memoryPlan());
    const context = createContext(request);
    context.gateway.snapshot.phase = "stopped";
    const page = await mountPage(context);

    expect(page.text()).toContain("Reconnect to import memory.");
    expect(page.root.querySelector(".memory-import")).toBeNull();
    expect(page.text()).not.toContain("You need admin access to import memory.");
    expect(page.source()?.status()).toEqual({ kind: "ready" });
    expect(request).not.toHaveBeenCalled();

    context.gateway.snapshot.phase = "connected";
    context.notify();
    await page.waitForButton("import-provider-button");
    expect(page.text()).not.toContain("Reconnect to import memory.");
    expect(page.text()).toContain("/tmp/openclaw-research");
  });

  it("replans once per owner target and ignores late replies and repeated receipts", async () => {
    const firstPlan = createDeferred<ReturnType<typeof memoryPlan>>();
    const request = vi.fn((_method: string, params: { agentId: string; overwrite: boolean }) =>
      params.agentId === "research" ? firstPlan.promise : Promise.resolve(memoryPlan("writer")),
    );
    const context = createContext(request);
    const page = await mountPage(context);
    expect(request).toHaveBeenCalledTimes(1);
    expect(page.root.querySelectorAll(".memory-import__skeleton.skeleton")).toHaveLength(2);

    context.agents.state.agentsList = agentRoster("writer");
    context.agentSelection.state.selectedId = "writer";
    context.notify();
    context.notify();
    expect(request).toHaveBeenCalledTimes(2);
    expect(request.mock.calls[1]?.[1]).toEqual({ agentId: "writer", overwrite: false });
    await page.eventually(() => expect(page.text()).toContain("/tmp/openclaw-writer"));

    firstPlan.resolve(memoryPlan());
    await firstPlan.promise;
    await Promise.resolve();
    page.detect();
    expect(page.text()).toContain("/tmp/openclaw-writer");
    expect(page.text()).not.toContain("/tmp/openclaw-research");

    replaceExisting(page, true);
    context.notify();
    expect(request).toHaveBeenCalledTimes(3);
    expect(request.mock.calls[2]?.[1]).toEqual({ agentId: "writer", overwrite: true });
    await page.waitForButton("import-provider-button", false);

    page.destroy();
    context.agentSelection.state.selectedId = "research";
    context.agents.state.agentsList = agentRoster("research");
    context.notify();
    expect(request).toHaveBeenCalledTimes(3);
  });

  it("retains a loaded plan after roster refresh failure and retries the roster on Refresh", async () => {
    const roster = createDeferred<unknown>();
    const request = vi.fn(
      (method: string, _params?: unknown, _options?: unknown): Promise<unknown> =>
        method === "agents.list" ? roster.promise : Promise.resolve(memoryPlan()),
    );
    const agentsOf = (id: string) => ({ defaultId: id, agents: [{ id, name: id }] });
    const listCalls = () => request.mock.calls.filter(([method]) => method === "agents.list");
    const context = createContext(request);
    const agents = createAgentCapability(context.gateway);
    const initial = agents.ensureList();
    const page = await mountPage(Object.assign(context, { agents }));
    try {
      roster.reject(new Error("Agent roster unavailable"));
      request.mockImplementation((method) =>
        method === "agents.list"
          ? createDeferred<unknown>().promise
          : Promise.resolve(memoryPlan()),
      );
      await initial;
      page.detect();
      expect(request).toHaveBeenCalledTimes(1);
      expect(page.text()).toContain("Agent roster unavailable");

      request.mockImplementation((method) =>
        Promise.resolve(method === "agents.list" ? agentsOf("research") : memoryPlan()),
      );
      page.refresh().click();
      await page.waitForButton("import-provider-button");
      expect(listCalls()).toHaveLength(2);
      expect(page.text()).not.toContain("Agent roster unavailable");

      request.mockImplementation((method) =>
        method === "agents.list"
          ? Promise.reject(new Error("Agent roster unavailable"))
          : Promise.resolve(memoryPlan()),
      );
      await agents.refreshList();
      page.detect();
      expect(page.button("import-provider-button")).not.toBeNull();
      expect(page.text()).toContain("/tmp/openclaw-research");
      expect(
        request.mock.calls.filter(([method]) => method === "migrations.memory.plan"),
      ).toHaveLength(1);

      request.mockImplementation((method) =>
        Promise.resolve(method === "agents.list" ? agentsOf("writer") : memoryPlan("writer")),
      );
      page.refresh().click();
      await page.eventually(() => expect(page.text()).toContain("/tmp/openclaw-writer"));
      expect(listCalls()).toHaveLength(4);
      expect(request).toHaveBeenLastCalledWith(
        "migrations.memory.plan",
        { agentId: "writer", overwrite: false },
        expect.anything(),
      );
      expect(page.text()).not.toContain("Agent roster unavailable");
      expect(page.text()).not.toContain("/tmp/openclaw-research");
    } finally {
      page.destroy();
      agents.dispose();
    }
  });

  it("does not plan memory import without admin access", async () => {
    const request = vi.fn();
    const context = createContext(request);
    context.gateway.snapshot.hello = gatewayHelloForMethods(
      ["migrations.memory.plan", "memory.sessionBackfill.preview.markdown"],
      ["operator.read", "operator.write"],
    );
    const page = await mountPage(context);

    expect(request).not.toHaveBeenCalled();
    expect(page.text()).toContain("You need admin access to import memory.");
    expect(page.root.querySelector("[data-test-id='memory-session-backfill']")).toBeNull();

    // The reason stays while the connection is away, because the gateway has said it already.
    context.gateway.snapshot.phase = "reconnecting";
    context.notify();
    page.detect();
    expect(page.text()).toContain("You need admin access to import memory.");
    expect(page.text()).not.toContain("Reconnect to import memory.");
  });

  it.each([
    {
      catalog: "legacy staging only",
      methods: [
        "migrations.memory.plan",
        "memory.sessionBackfill.preview",
        "memory.sessionBackfill.apply",
        "memory.sessionBackfill.rollback",
      ],
      showNotice: true,
    },
    { catalog: "explicitly absent", methods: ["migrations.memory.plan"], showNotice: true },
    { catalog: "unknown", methods: undefined, showNotice: false },
    {
      catalog: "advertised",
      methods: ["migrations.memory.plan", "memory.sessionBackfill.preview.markdown"],
      showNotice: false,
    },
  ])("renders past-session import when Preview is $catalog", async ({ methods, showNotice }) => {
    const request = createRequest({ "migrations.memory.plan": () => memoryPlan() });
    const context = createContext(request);
    const hello = gatewayHelloForMethods(methods ?? []);
    context.gateway.snapshot.hello = methods
      ? hello
      : // SAFETY: an old gateway that does not say what it can do.
        ({ ...hello, features: {} } as ApplicationGatewaySnapshot["hello"]);
    const page = await mountPage(context);
    const section = page.root.querySelector("[data-test-id='memory-session-backfill']");
    expect(section?.textContent).toContain("From past sessions");
    const unavailable = "Importing from past sessions isn’t available on this Gateway.";
    if (showNotice) {
      expect(section?.textContent).toContain(unavailable);
      for (const operation of ["preview", "apply", "rollback"]) {
        expect(page.button(`backfill-${operation}`)).toBeNull();
      }
    } else {
      expect(section?.textContent).not.toContain(unavailable);
      expect(page.button("backfill-preview")?.disabled).toBe(false);
    }
    expect(request.mock.calls.map(([method]) => method)).toEqual(["migrations.memory.plan"]);
  });

  it("keeps a failed plan stable until the operator explicitly refreshes", async () => {
    const request = vi.fn(async () => {
      throw new Error("planning unavailable: OPENAI_API_KEY=sk-1234567890abcdef");
    });
    const context = createContext(request);
    const page = await mountPage(context);

    await page.eventually(() => expect(request).toHaveBeenCalledTimes(1));
    context.notify();
    page.detect();
    expect(request).toHaveBeenCalledTimes(1);
    expect(page.text()).toContain("planning unavailable: OPENAI_API_KEY=sk-123...cdef");
    expect(page.text()).not.toContain("sk-1234567890abcdef");
    expect(page.root.querySelectorAll("[role='alert']")).toHaveLength(1);

    page.refresh().click();
    await page.eventually(() => expect(request).toHaveBeenCalledTimes(2));
  });

  it("keeps apply recovery results visible when the follow-up plan fails", async () => {
    let planRequests = 0;
    const request = createRequest({
      "migrations.memory.plan": () => {
        planRequests += 1;
        if (planRequests > 1) {
          throw new Error("post-apply planning unavailable");
        }
        return memoryPlan();
      },
      "migrations.memory.apply": () => ({
        providerId: "codex",
        source: "/tmp/codex",
        summary: { ...emptySummary, errors: 1 },
        items: [
          {
            id: "memory:codex:MEMORY.md",
            status: "error",
            reason: "replacement interrupted",
            details: { recoveryRecordPath: "/tmp/migration-report/recovery-required.json" },
          },
        ],
        reportDir: "/tmp/migration-report",
      }),
    });
    const page = await mountPage(createContext(request));

    await page.openImportConfirmation();
    page.button("import-confirm")!.click();

    await page.eventually(() => expect(request).toHaveBeenCalledTimes(3));
    await page.eventually(() => expect(page.text()).toContain("post-apply planning unavailable"));
    expect(page.text()).toContain("replacement interrupted");
    expect(page.text()).toContain("/tmp/migration-report");
    expect(page.button("import-provider-button")?.disabled).toBe(true);
  });

  it("admits one same-turn import and unlocks after its successful refresh", async () => {
    const request = createRequest({
      "migrations.memory.plan": () => memoryPlan(),
      "migrations.memory.apply": () => ({ ...applyResult(), reportDir: "/tmp/migration-report" }),
    });
    const page = await mountPage(createContext(request));

    await page.openImportConfirmation();
    const confirm = page.button("import-confirm")!;
    confirm.click();
    confirm.click();
    expect(request).toHaveBeenCalledTimes(2);

    await page.eventually(() => expect(request).toHaveBeenCalledTimes(3));
    await page.waitForButton("import-provider-button", false);
    expect(page.button("import-confirm")).toBeNull();
    expect(page.root.querySelector(".memory-import__result")?.getAttribute("role")).toBe("status");
    expect(page.text()).toContain("1 files imported");
  });

  it("reports an unconfirmed import once and keeps the frozen idempotency key", async () => {
    const toasts = installToasts();
    let applyRequests = 0;
    const request = createRequest({
      "migrations.memory.plan": () => memoryPlan(),
      "migrations.memory.apply": () => {
        applyRequests += 1;
        if (applyRequests === 1) {
          throw new Error("response lost");
        }
        return applyResult();
      },
    });
    const page = await mountPage(createContext(request));

    await page.openImportConfirmation();
    page.button("import-confirm")!.click();
    await page.eventually(() =>
      expect(toasts()).toMatchObject([
        {
          severity: "error",
          message: "Couldn’t confirm the memory import.",
          description:
            "Check the destination workspace or migration report before starting another import.",
        },
      ]),
    );
    expect(page.root.querySelector("[role='alert']")).toBeNull();
    await page.waitForButton("import-confirm", false);
    page.button("import-confirm")!.click();

    await page.eventually(() => expect(request).toHaveBeenCalledTimes(4));
    const [, first, retry] = request.mock.calls;
    expect(first?.[1]).toMatchObject({ idempotencyKey: expect.stringMatching(/\S/u) });
    expect(retry?.[1]).toEqual(first?.[1]);
  });

  it("retains selections, dates, previews and confirmation across a same-client reconnect", async () => {
    const plan = memoryPlan();
    const [provider] = plan.providers;
    provider!.items.push({
      ...provider!.items[0]!,
      id: "memory:codex:other.md",
      details: { collectionId: "other", collectionLabel: "Other", relativePath: "other.md" },
    });
    const request = createRequest({
      "migrations.memory.plan": (params) => ({ ...plan, agentId: params.agentId ?? "research" }),
      "memory.sessionBackfill.preview.markdown": () => ({
        days: 1,
        candidates: 1,
        staged: 0,
        perDay: [{ day: "2026-07-01", candidateCount: 1, sample: ["Retained preview"] }],
      }),
    });
    const context = createContext(request);
    const { snapshot } = context.gateway;
    const page = await mountPage(context);
    await page.eventually(() => expect(checked(page)).toEqual([true, true]));
    check(page.boxes()[1]!, false);
    setDate(page.dates()[0]!);
    page.detect();
    page.button("backfill-preview")!.click();
    await page.eventually(() => expect(page.text()).toContain("Retained preview"));
    await page.openImportConfirmation();

    snapshot.phase = "stopped";
    snapshot.hello = null;
    context.notify();
    page.detect();
    expect(page.button("import-confirm")?.disabled).toBe(true);
    expect(page.dates()[0]?.value).toBe("2026-07-01");
    expect(page.text()).toContain("Retained preview");

    snapshot.phase = "connected";
    context.notify();
    await page.eventually(() => expect(request).toHaveBeenCalledTimes(3));
    await page.waitForButton("import-confirm", false);
    expect(checked(page)).toEqual([true, false]);
    expect(page.dates()[0]?.value).toBe("2026-07-01");
    expect(page.text()).toContain("Retained preview");

    page.root
      .querySelector<HTMLButtonElement>(".memory-import__confirm .oc-dialog__footer button")!
      .click();
    page.button("backfill-rollback")!.click();
    page.detect();
    snapshot.phase = "reconnecting";
    context.notify();
    page.detect();
    expect(page.button("backfill-rollback-confirm")?.disabled).toBe(true);
    snapshot.phase = "connected";
    context.notify();
    await page.eventually(() => expect(request).toHaveBeenCalledTimes(4));
    expect(page.button("backfill-rollback-confirm")).not.toBeNull();

    snapshot.client = clientOf(request);
    context.notify();
    await page.eventually(() => expect(request).toHaveBeenCalledTimes(5));
    page.detect();
    expect(page.button("import-confirm")).toBeNull();
    expect(page.button("backfill-rollback-confirm")).toBeNull();
    expect(page.dates()[0]?.value).toBe("");
    expect(page.text()).not.toContain("Retained preview");

    snapshot.hello = gatewayHelloForMethods([], ["operator.read"]);
    context.notify();
    await page.eventually(() => expect(page.root.querySelector(".memory-import")).toBeNull());
    expect(page.text()).not.toContain("/tmp/openclaw-research");
  });

  it("keeps excluded collections unchecked across overwrite replans", async () => {
    const details = { collectionId: "p", collectionLabel: "Personal", relativePath: "p.md" };
    const request = vi.fn(
      async (method: string, params: { agentId?: string; overwrite?: boolean }) => {
        const plan = memoryPlan(params.agentId);
        const { items } = plan.providers[0]!;
        const base = items[0]!;
        const status = params.overwrite ? "planned" : "conflict";
        items.push({ ...base, id: "c:old", status }, { ...base, id: "p:a", details });
        items.push({ ...base, id: "p:old", status, details });
        return method === "migrations.memory.apply" ? applyResult() : plan;
      },
    );
    const context = createContext(request);
    context.agents.state.agentsList = agentRoster("research", "writer");
    const page = await mountPage(context);
    await page.eventually(() => expect(checked(page)).toEqual([true, true]));
    check(page.boxes()[1]!, false);
    replaceExisting(page, true);
    await page.eventually(() => expect(checked(page)).toEqual([true, false]));
    await page.openImportConfirmation();
    page.button("import-confirm")!.click();
    await page.eventually(() => expect(request).toHaveBeenCalledTimes(4));
    expect(request.mock.calls[2]?.[1]).toMatchObject({
      overwrite: true,
      itemIds: ["memory:codex:MEMORY.md", "c:old"],
    });
    context.agentSelection.state.selectedId = "writer";
    context.notify();
    await page.eventually(() => expect(checked(page)).toEqual([true, true]));
  });

  it.each(["account", "recovery"] as const)(
    "retires protected plans and drafts when the same client's %s identity changes",
    async (identity) => {
      const replacementPlan = createDeferred<ReturnType<typeof memoryPlan>>();
      let planRequests = 0;
      const request = createRequest({
        "migrations.memory.plan": () => {
          planRequests += 1;
          return planRequests === 1 ? memoryPlan() : replacementPlan.promise;
        },
      });
      const context = createContext(request);
      const { snapshot } = context.gateway;
      snapshot.selfUser = { id: "first", name: "First" };
      const hello = gatewayHelloForMethods(["memory.sessionBackfill.preview.markdown"]);
      snapshot.hello = { ...hello, auth: { ...hello.auth, recoveryScope: "first" } };
      const page = await mountPage(context);
      await page.openImportConfirmation();
      setDate(page.dates()[0]!);
      page.detect();
      const confirm = page.button("import-confirm")!;

      if (identity === "account") {
        snapshot.selfUser = { id: "second", name: "Second" };
      } else {
        snapshot.hello = { ...hello, auth: { ...hello.auth, recoveryScope: "second" } };
      }
      context.notify();
      confirm.click();
      expect(request.mock.calls.every(([method]) => method === "migrations.memory.plan")).toBe(
        true,
      );
      await page.eventually(() => expect(planRequests).toBe(2));
      page.detect();
      expect(page.button("import-confirm")).toBeNull();
      expect(page.dates()[0]?.value).toBe("");
      expect(page.text()).not.toContain("/tmp/openclaw-research");
      replacementPlan.resolve(memoryPlan());
      await page.waitForButton("import-provider-button");
    },
  );

  it.each(["disconnect", "roster loss"] as const)(
    "preserves an attempted import key across %s",
    async (interruption) => {
      const firstApply = createDeferred<unknown>();
      let applyRequests = 0;
      const request = createRequest({
        "migrations.memory.plan": () => memoryPlan(),
        "migrations.memory.apply": () => {
          applyRequests += 1;
          return applyRequests === 1 ? firstApply.promise : applyResult();
        },
      });
      const context = createContext(request);
      const { state } = context.agents;
      const roster = state.agentsList;
      const page = await mountPage(context);

      await page.openImportConfirmation();
      page.button("import-confirm")!.click();
      await page.eventually(() => expect(request).toHaveBeenCalledTimes(2));

      if (interruption === "disconnect") {
        context.gateway.snapshot.phase = "stopped";
      } else {
        state.agentsList = null;
        state.agentsError = "Agent roster unavailable";
      }
      context.notify();
      page.detect();
      expect(page.button("import-confirm")?.disabled ?? true).toBe(true);
      firstApply.resolve(applyResult());
      await Promise.resolve();

      if (interruption === "disconnect") {
        context.gateway.snapshot.phase = "connected";
      } else {
        state.agentsList = roster;
        state.agentsError = null;
      }
      context.notify();
      await page.eventually(() => expect(request).toHaveBeenCalledTimes(3));
      await page.waitForButton("import-confirm", false);
      page.button("import-confirm")!.click();
      await page.eventually(() => expect(request).toHaveBeenCalledTimes(4));

      const first = request.mock.calls[1]?.[1];
      expect(first).toMatchObject({ idempotencyKey: expect.stringMatching(/\S/u) });
      expect(request.mock.calls[3]?.[1]).toEqual(first);
    },
  );

  it.each(["import", "rollback"] as const)(
    "retires %s confirmation when the shared agent changes and its next plan fails",
    async (operation) => {
      const nextPlan = createDeferred<unknown>();
      const request = createRequest({
        "migrations.memory.plan": (params) =>
          params.agentId === "writer" ? nextPlan.promise : memoryPlan(),
      });
      const context = createContext(request);
      context.agents.state.agentsList = agentRoster("research", "writer");
      const selection = createAgentSelectionCapability(context.gateway, context.agents);
      const page = await mountPage(Object.assign(context, { agentSelection: selection }));
      const id = operation === "import" ? "import-confirm" : "backfill-rollback-confirm";
      try {
        await page.waitForButton("import-provider-button");
        if (operation === "import") {
          await page.openImportConfirmation();
        } else {
          page.button("backfill-rollback")!.click();
        }
        await page.waitForButton(id);
        const confirm = page.button(id)!;

        selection.set("writer");
        confirm.click();
        expect(request).toHaveBeenCalledTimes(2);
        expect(request.mock.calls[1]?.[1]).toMatchObject({ agentId: "writer" });
        page.detect();
        expect(page.button(id)).toBeNull();
        nextPlan.reject(new Error("Writer plan unavailable"));
        await page.eventually(() => expect(page.text()).toContain("Writer plan unavailable"));
        expect(page.button(id)).toBeNull();
        expect(request.mock.calls.every(([method]) => method === "migrations.memory.plan")).toBe(
          true,
        );
      } finally {
        page.destroy();
        selection.dispose();
      }
    },
  );

  it.each(["import", "backfill"] as const)(
    "shows the next agent while the retired %s request is still pending",
    async (operation) => {
      const toasts = installToasts();
      const pending = createDeferred<unknown>();
      const request = createRequest({
        "migrations.memory.plan": (params) => memoryPlan(params.agentId),
        "migrations.memory.apply": () => pending.promise,
        "memory.sessionBackfill.apply.markdown": () => pending.promise,
      });
      const context = createContext(request);
      context.agents.state.agentsList = agentRoster("research", "writer");
      const page = await mountPage(context);
      if (operation === "import") {
        await page.openImportConfirmation();
        page.button("import-confirm")!.click();
        await page.waitForButton("import-confirm", true);
      } else {
        await page.waitForButton("backfill-apply", false);
        page.button("backfill-apply")!.click();
        await page.waitForButton("backfill-apply", true);
      }

      context.agentSelection.state.selectedId = "writer";
      context.notify();
      await page.eventually(() => {
        expect(page.text()).toContain("/tmp/openclaw-writer");
        expect(page.text()).not.toContain("/tmp/openclaw-research");
        expect(page.button("import-confirm")).toBeNull();
      });
      await page.waitForButton("import-provider-button", false);
      pending.reject(new Error("Too late"));
      await pending.promise.catch(() => undefined);
      page.detect();
      expect(page.text()).toContain("/tmp/openclaw-writer");
      expect(toasts()).toEqual([]);
    },
  );

  it.each([
    { from: "2026-07-01", to: "2026-07-31" },
    { from: "2026-07-01", to: "" },
    { from: "", to: "2026-07-31" },
  ])("previews past-session candidates from $from to $to", async ({ from, to }) => {
    const request = createRequest({
      "migrations.memory.plan": () => memoryPlan(),
      "memory.sessionBackfill.preview.markdown": () => ({
        days: 1,
        candidates: 2,
        staged: 0,
        truncated: true,
        perDay: [
          { day: "2026-07-01", candidateCount: 2, sample: ["First memory", "Second memory"] },
        ],
      }),
    });
    const page = await mountPage(createContext(request));
    await page.waitForButton("backfill-preview");
    expect(page.text()).toContain("Leave both dates blank to scan the full available range.");
    setDate(page.dates()[0]!, from);
    setDate(page.dates()[1]!, to);
    page.button("backfill-preview")!.click();

    await page.eventually(() => expect(page.text()).toContain("First memory"));
    expect(page.text()).toContain("preview shows the first bounded batch");
    expect(page.text()).toContain("Candidates: 2 · Days: 1");
    expect(request.mock.calls.at(-1)).toEqual([
      "memory.sessionBackfill.preview.markdown",
      { agentId: "research", ...(from ? { from } : {}), ...(to ? { to } : {}), limitDays: 14 },
    ]);
  });

  it("keeps the last preview in its place until the next one, and shows why it failed", async () => {
    const next = createDeferred<unknown>();
    let previews = 0;
    const request = createRequest({
      "migrations.memory.plan": () => memoryPlan(),
      "memory.sessionBackfill.preview.markdown": () => {
        previews += 1;
        return previews === 1
          ? {
              days: 1,
              candidates: 1,
              staged: 0,
              perDay: [{ day: "2026-07-01", candidateCount: 1, sample: ["First memory"] }],
            }
          : next.promise;
      },
    });
    const page = await mountPage(createContext(request));
    page.button("backfill-preview")!.click();
    await page.eventually(() => expect(page.text()).toContain("First memory"));
    page.button("backfill-preview")!.click();
    page.detect();
    expect(page.text()).toContain("First memory");
    expect(page.button("backfill-preview")?.getAttribute("aria-label")).toBe("Previewing…");
    expect(page.button("backfill-apply")?.disabled).toBe(true);
    next.reject(new Error("Session store is locked"));
    await page.eventually(() => expect(page.text()).toContain("Session store is locked"));
    expect(page.text()).not.toContain("First memory");
    setDate(page.dates()[0]!);
    page.detect();
    expect(page.text()).not.toContain("Session store is locked");
  });

  it("applies backfill chunks until a call returns zero new candidates", async () => {
    const day = (candidateCount: number) => [{ day: "2026-07-01", candidateCount, sample: [] }];
    const chunks = [
      {
        days: 2,
        candidates: 3,
        staged: 2,
        perDay: day(3),
        legacyProgress: [{ source: "older-session", firstLine: 1, count: 1 }],
        cursor: { advanced: true, exhausted: false, hasMore: true },
      },
      {
        days: 1,
        candidates: 1,
        staged: 1,
        perDay: day(1),
        cursor: { advanced: true, exhausted: false, hasMore: false },
      },
      {
        days: 0,
        candidates: 0,
        staged: 0,
        perDay: [],
        cursor: { advanced: false, exhausted: true, hasMore: false },
      },
    ];
    let applyCalls = 0;
    const request = createRequest({
      "migrations.memory.plan": () => memoryPlan(),
      "memory.sessionBackfill.apply.markdown": () => chunks[applyCalls++],
    });
    const page = await mountPage(createContext(request));
    await page.waitForButton("backfill-apply");
    page.button("backfill-apply")!.click();

    await page.eventually(() => expect(page.text()).toContain("Imported to workspace files: 3"));
    expect(page.text()).toContain("left out some messages to avoid duplicates");
    expect(applyCalls).toBe(3);
    expect(page.text()).toContain("4 session candidates processed");
    expect(page.text()).toContain("1 day processed");

    setDate(page.dates()[0]!);
    page.detect();
    expect(page.text()).not.toContain("Imported to workspace files: 3");
  });

  it("guides a rejected file import back to the current plan without losing its selection", async () => {
    const toasts = installToasts();
    const request = createRequest({
      "migrations.memory.plan": () => memoryPlan(),
      "migrations.memory.apply": () => {
        throw rejection("INVALID_REQUEST");
      },
    });
    const page = await mountPage(createContext(request));
    await page.openImportConfirmation();
    page.button("import-confirm")!.click();
    await page.eventually(() =>
      expect(toasts()).toMatchObject([
        {
          severity: "error",
          message: "The Gateway rejected the memory import request.",
          description:
            "Cancel, choose Refresh, and review the destination agent and selected files.",
        },
      ]),
    );
    await page.waitForButton("import-confirm", false);
    page.root
      .querySelector<HTMLButtonElement>(".memory-import__confirm .oc-dialog__footer button")!
      .click();
    await page.eventually(() => expect(page.button("import-confirm")).toBeNull());
    expect(page.text()).toContain("1 selected");
    expect(page.root.querySelector("[role='alert']")).toBeNull();
  });

  it.each([
    [
      "apply",
      "INVALID_REQUEST",
      false,
      "The Gateway rejected the session memory import request.",
      "Review the destination agent and session date range.",
    ],
    [
      "apply",
      "INVALID_REQUEST",
      true,
      "Session memory import stopped.",
      "Earlier batches were processed. Review the destination agent and session date range.",
    ],
    [
      "apply",
      "FORBIDDEN",
      true,
      "Session memory import stopped.",
      "Earlier batches were processed. Ask a Gateway admin to check your access.",
    ],
    [
      "rollback",
      "FORBIDDEN",
      false,
      "You don’t have permission to roll back session memory.",
      "Ask a Gateway admin to check your access.",
    ],
    [
      "rollback",
      "UNAVAILABLE",
      false,
      "Couldn’t confirm the session memory rollback.",
      "Check this agent’s imported memory files before making more changes.",
    ],
  ] as const)(
    "shows one toast for backfill %s returning %s (earlier batch: %s)",
    async (operation, code, earlierBatch, message, description) => {
      const toasts = installToasts();
      const method = `memory.sessionBackfill.${operation}.markdown`;
      let calls = 0;
      const request = createRequest({
        "migrations.memory.plan": () => memoryPlan(),
        [method]: () => {
          calls += 1;
          if (calls === 1 && earlierBatch) {
            return {
              days: 1,
              candidates: 1,
              staged: 1,
              perDay: [{ day: "2026-07-01", candidateCount: 1, sample: [] }],
              cursor: { advanced: true, exhausted: false, hasMore: true },
            };
          }
          throw rejection(code);
        },
      });
      const page = await mountPage(createContext(request));
      await page.waitForButton(`backfill-${operation}`);
      page.button(`backfill-${operation}`)!.click();
      if (operation === "rollback") {
        await page.waitForButton("backfill-rollback-confirm");
        expect(request).not.toHaveBeenCalledWith(method, expect.anything());
        page.button("backfill-rollback-confirm")!.click();
      }

      await page.eventually(() =>
        expect(toasts()).toMatchObject([{ severity: "error", message, description }]),
      );
      expect(page.root.querySelector("[role='alert']")).toBeNull();
      expect(calls).toBe(earlierBatch ? 2 : 1);
      if (earlierBatch) {
        expect(page.text()).toContain("1 written to workspace files");
      }
      expect(request.mock.calls.at(-1)).toEqual([
        method,
        { agentId: "research", ...(operation === "apply" && { limitDays: 14 }) },
      ]);
    },
  );

  it.each([
    [1, "Session memory import stopped making progress."],
    [0, "Couldn’t verify that the session memory import finished."],
  ] as const)(
    "shows the cursor outcome for a batch reporting %s candidates",
    async (candidates, message) => {
      const toasts = installToasts();
      const request = createRequest({
        "migrations.memory.plan": () => memoryPlan(),
        "memory.sessionBackfill.apply.markdown": () => ({
          days: candidates,
          candidates,
          staged: candidates,
          perDay: candidates ? [{ day: "2026-07-01", candidateCount: 1, sample: [] }] : [],
          cursor: { advanced: false, exhausted: false, hasMore: true },
        }),
      });
      const page = await mountPage(createContext(request));
      await page.waitForButton("backfill-apply");
      page.button("backfill-apply")!.click();

      await page.eventually(() =>
        expect(toasts()).toMatchObject([
          {
            severity: "error",
            message,
            description: "Check this agent’s imported memory files before making more changes.",
          },
        ]),
      );
      await page.waitForButton("backfill-apply", false);
      expect(
        request.mock.calls.filter(([method]) => method === "memory.sessionBackfill.apply.markdown"),
      ).toHaveLength(1);
      expect(page.root.querySelector("[role='alert']")).toBeNull();
      const progress = page.root.querySelector(".memory-import__backfill-progress");
      if (candidates > 0) {
        expect(progress?.textContent).toContain("1 written to workspace files");
      } else {
        expect(progress).toBeNull();
      }
    },
  );
});
