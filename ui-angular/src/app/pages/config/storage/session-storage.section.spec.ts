import type { SessionsStorageStatusResult } from "@openclaw/gateway-protocol";
import { createDeferred, withinTest } from "@ui/../../test/helpers/promise.ts";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { configSnapshot } from "@ui/lib/config/config-snapshot.test-support.ts";
import { mockDocumentVisibility } from "@ui/test-helpers/mock-cleanup.ts";
import { flush, installToasts, waitForSettled } from "../../agents/state/testing/page-root";
import { isBusy, renderLiveSection, use, waitForText } from "../security/testing/live-config";
import {
  buttonNamed,
  buttonsNamed,
  controlText,
  flip,
  found,
  rowTitled,
  switchIn,
} from "../security/testing/settings-rows";
import { SessionStorageSection } from "./session-storage.section";

type Status = SessionsStorageStatusResult;

function inventory(count: number, maintenance: Partial<Status["maintenance"]> = {}): Status {
  return {
    agents: [
      {
        agentId: "main",
        storePath: "/synthetic/agent.sqlite",
        hotTranscripts: count,
        coldTranscripts: 0,
        databaseBytes: 4096,
        walBytes: 0,
        archiveBytes: 0,
        embeddedArchiveBytes: 0,
      },
    ],
    maintenance: {
      running: false,
      lastStartedAt: null,
      lastCompletedAt: null,
      lastError: null,
      archivedTranscripts: 0,
      externalizedTranscripts: 0,
      ...maintenance,
    },
  };
}

async function mount(initial = inventory(7)) {
  const config = { session: { maintenance: { coldStorage: { enabled: true, afterDays: 30 } } } };
  const respond = async (method: string): Promise<unknown> =>
    method === "sessions.storage.status"
      ? initial
      : method === "backup.status"
        ? { targets: [], schedules: [], locations: [] }
        : {
            ...configSnapshot(config, "raw-one"),
            configRevisionHash: "revision-one",
            appliedConfigHash: "revision-one",
          };
  const request = vi.fn(respond);
  /** The usual answers, and another one for `method`. */
  const reply =
    (method: string, read: () => Promise<unknown>) =>
    (called: string, _params?: unknown, options?: { signal?: AbortSignal }) => {
      const response = called === method ? read() : respond(called);
      return options?.signal ? withinTest(response, options.signal) : response;
    };
  const mounted = await renderLiveSection(
    SessionStorageSection,
    { request } as unknown as GatewayBrowserClient,
    { pageId: "ai-agents", address: "?section=session" },
  );
  const page = mounted.element;
  const hot = initial.agents.reduce((sum, agent) => sum + agent.hotTranscripts, 0);
  await waitForText(page, `${hot} uncompressed`);
  return { ...mounted, page, request, respond, reply };
}

const runButton = (page: Element) => buttonNamed(page, "Run now");
const enabledToRun = (page: Element) =>
  waitForSettled(() => {
    expect(isBusy(runButton(page))).toBe(false);
    expect(runButton(page)).toHaveProperty("disabled", false);
  });
const daysField = (page: Element) =>
  found(page.querySelector<HTMLInputElement>('input[type="number"]'), "days");
const worker = (page: Element) => controlText(rowTitled(page, "Background maintenance"));
const callsOf = (request: ReturnType<typeof vi.fn>, method: string) =>
  request.mock.calls.filter(([called]) => called === method);

async function expectIdle(request: ReturnType<typeof vi.fn>) {
  const calls = request.mock.calls.length;
  await vi.advanceTimersByTimeAsync(10_000);
  expect(request.mock.calls).toHaveLength(calls);
}

function draft(page: Element, value: string) {
  const input = daysField(page);
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  flush();
  return input;
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("SessionStorageSection", () => {
  it("shows a limit warning and clears it when the store is under budget again", async () => {
    const warning =
      "main: 12 MiB on disk / budget 8 MiB (4 MiB over). Enforce attempts to reclaim space.";
    const { page, request, reply } = await mount({
      ...inventory(7),
      sessionMaintenanceWarnings: [warning],
    });
    await waitForText(page, warning);
    request.mockImplementation(reply("sessions.storage.status", async () => inventory(8)));
    use(page, "Refresh");
    await waitForText(page, "8 uncompressed");
    expect(page.textContent).not.toContain(warning);
  });

  it("retains the opened rows of agents through a refresh in another order", async () => {
    const initial = inventory(7);
    initial.agents.push({ ...initial.agents[0]!, agentId: "research", hotTranscripts: 3 });
    const { page, request, reply } = await mount(initial);
    const details = found(
      page.querySelector('[id="aiAgents.sessionStorageByAgent"]')?.closest("details"),
      "agents",
    );
    details.open = true;
    const agents = () => [...details.querySelectorAll(".settings-subrows .settings-row")];
    const rows = agents();
    expect(rows).toHaveLength(2);

    const updated = structuredClone(initial);
    updated.agents[0]!.hotTranscripts = 11;
    updated.agents.reverse();
    request.mockImplementation(reply("sessions.storage.status", async () => updated));
    use(page, "Refresh");
    await waitForText(page, "14 uncompressed");
    expect(agents()).toEqual([rows[1], rows[0]]);
    expect(rows[0]?.textContent).toContain("11 uncompressed");
    expect(details.open).toBe(true);
  });

  it("edits the policy, and goes back to the default days", async () => {
    const { page, runtimeConfig } = await mount();
    const policy = () => runtimeConfig.state.configForm?.["session"];
    const input = draft(page, "14");
    expect(runtimeConfig.state.configFormDirty).toBe(false);
    input.dispatchEvent(new Event("change", { bubbles: true }));
    flush();
    expect(policy()).toEqual({ maintenance: { coldStorage: { enabled: true, afterDays: 14 } } });
    await waitForSettled(() => expect(runtimeConfig.state.configSaving).toBe(false));
    use(page, "Use default (30)");
    expect(policy()).toEqual({ maintenance: { coldStorage: { enabled: true } } });
    expect(input.value).toBe("30");
    expect(buttonsNamed(page, "Use default (30)")).toEqual([]);
    const row = found(
      page.querySelector('[id="session.maintenance.coldStorage.enabled"]'),
      "switch",
    );
    flip(switchIn(row));
    expect(policy()).toEqual({ maintenance: { coldStorage: { enabled: false } } });
  });

  it("does not start a batch while the policy is not applied", async () => {
    const { page, runtimeConfig, request } = await mount();
    await enabledToRun(page);
    draft(page, "14");
    expect(runButton(page)).toHaveProperty("disabled", true);
    draft(page, "30").dispatchEvent(new Event("blur"));
    flush();
    expect(runButton(page)).toHaveProperty("disabled", false);
    runtimeConfig.patchForm(["session", "maintenance", "coldStorage", "afterDays"], 14);
    flush();
    expect(runButton(page)).toHaveProperty("disabled", true);
    expect(callsOf(request, "sessions.storage.run")).toHaveLength(0);
  });

  it("checks the status after losing the reply, before another batch", async () => {
    const toasts = installToasts();
    const { page, request, reply, respond } = await mount();
    const run = runButton(page);
    const days = daysField(page);
    const failed = createDeferred<Status>();
    request.mockImplementation(reply("sessions.storage.run", () => failed.promise));
    await enabledToRun(page);
    use(page, "Run now");
    expect(isBusy(run)).toBe(true);
    expect(days.disabled).toBe(true);
    use(page, "Run now");

    const status = createDeferred<Status>();
    request.mockImplementation((method) =>
      method === "sessions.storage.status" ? status.promise : respond(method),
    );
    failed.reject(new Error("No reply received"));
    await waitForSettled(() => {
      expect(toasts()).toEqual([
        {
          severity: "error",
          message: "No reply received",
          description: "Refresh to check the current maintenance state.",
        },
      ]);
      expect(run).toHaveProperty("disabled", true);
    });
    expect(page.querySelector('[role="alert"]:not(:empty)')).toBeNull();
    expect(callsOf(request, "sessions.storage.run")).toHaveLength(1);
    status.resolve(inventory(7));
    await enabledToRun(page);

    const retry = createDeferred<Status>();
    request.mockImplementation(reply("sessions.storage.run", () => retry.promise));
    use(page, "Run now");
    expect(isBusy(run)).toBe(true);
    retry.resolve(inventory(7));
    await waitForText(page, "Maintenance batch completed. 0 chats archived.");
    await enabledToRun(page);
    expect(runButton(page)).toBe(run);
    expect(daysField(page)).toBe(days);
  });

  it("does not hold a new batch behind one of another client", async () => {
    const { page, request, reply, publish } = await mount();
    const retired = createDeferred<Status>();
    request.mockImplementation(reply("sessions.storage.run", () => retired.promise));
    await enabledToRun(page);
    use(page, "Run now");
    const current = createDeferred<Status>();
    const currentRequest = vi.fn(reply("sessions.storage.run", () => current.promise));
    publish(true, { request: currentRequest } as unknown as GatewayBrowserClient);
    await enabledToRun(page);
    use(page, "Run now");
    expect(isBusy(runButton(page))).toBe(true);
    current.resolve(inventory(7));
    await waitForText(page, "Maintenance batch completed. 0 chats archived.");

    retired.resolve(inventory(700, { archivedTranscripts: 693 }));
    await retired.promise;
    await enabledToRun(page);
    expect(page.textContent).not.toContain("693");
    expect(page.textContent).not.toContain("700 uncompressed");
  });

  it("keeps draft and inventory through a reconnect, but not for another client", async () => {
    const { page, runtimeConfig, request, reply, publish, client } = await mount();
    const input = draft(page, "14");
    request.mockImplementation(reply("sessions.storage.status", async () => inventory(42)));
    use(page, "Refresh");
    await waitForText(page, "42 uncompressed");
    expect(input.value).toBe("14");
    expect(runtimeConfig.state.configFormDirty).toBe(false);

    const retired = createDeferred<Status>();
    request.mockImplementationOnce(() => retired.promise);
    use(page, "Refresh");
    publish(false, client, null);
    expect(input).toMatchObject({ value: "14", disabled: true });
    expect(page.textContent).toContain("42 uncompressed");
    const reconnect = createDeferred<Status>();
    request.mockImplementation(reply("sessions.storage.status", () => reconnect.promise));
    publish(true, client);
    expect(input.value).toBe("14");
    expect(page.textContent).toContain("42 uncompressed");
    reconnect.resolve(inventory(21));
    await waitForText(page, "21 uncompressed");
    retired.resolve(inventory(700));
    await retired.promise;
    flush();
    expect(page.textContent).toContain("21 uncompressed");
    expect(page.textContent).not.toContain("700 uncompressed");
    expect(input.value).toBe("14");

    draft(page, "").dispatchEvent(new Event("change", { bubbles: true }));
    expect(runtimeConfig.state.configFormDirty).toBe(false);
    expect(callsOf(request, "config.set")).toHaveLength(0);

    const replacement = createDeferred<Status>();
    const replacementRequest = vi.fn(reply("sessions.storage.status", () => replacement.promise));
    publish(true, { request: replacementRequest } as unknown as GatewayBrowserClient);
    try {
      await waitForSettled(() => {
        expect(input.value).toBe("30");
        expect(page.textContent).not.toContain("21 uncompressed");
      });
    } finally {
      replacement.resolve(inventory(7));
    }
    await waitForText(page, "7 uncompressed");
    expect(input.value).toBe("30");
  });

  it("keeps the focused draft and Refresh through a failed read and a retry", async () => {
    const { page, request, respond } = await mount();
    const input = draft(page, "14");
    const failure = createDeferred<Status>();
    request.mockImplementationOnce(() => failure.promise);
    input.focus();
    const refresh = use(page, "Refresh");
    failure.reject(new Error("Inventory unavailable"));
    await waitForText(page, "Inventory unavailable");
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe("14");
    expect(page.textContent).not.toContain("7 uncompressed");

    request.mockImplementation(respond);
    expect(use(page, "Refresh")).toBe(refresh);
    await waitForText(page, "7 uncompressed");
    expect(page.textContent).not.toContain("Inventory unavailable");
    expect(input.value).toBe("14");
  });

  it("retires draft and inventory when admin access is removed", async () => {
    const { page, gateway, client, publish } = await mount();
    const input = draft(page, "14");
    const hello = gateway.snapshot.hello!;
    publish(true, client, { ...hello, auth: { ...hello.auth, scopes: [] } });
    flush();
    expect(input).toMatchObject({ value: "30", disabled: true });
    expect(page.textContent).not.toContain("7 uncompressed");
    expect(page.textContent).toContain("You need admin access to inspect session storage.");
  });
});

describe("a batch in the background", () => {
  async function start() {
    const mounted = await mount();
    await enabledToRun(mounted.page);
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const running = inventory(7, { running: true, lastStartedAt: 100 });
    const nextStatus = vi.fn<() => Promise<Status>>().mockResolvedValue(running);
    const readStatus = mounted.reply("sessions.storage.status", nextStatus);
    mounted.request.mockImplementation((method) =>
      method === "sessions.storage.run" ? Promise.resolve(running) : readStatus(method),
    );
    use(mounted.page, "Run now");
    await waitForText(mounted.page, "Maintenance batch started.");
    await waitForSettled(() => expect(nextStatus).toHaveBeenCalled());
    await waitForSettled(() => expect(isBusy(buttonNamed(mounted.page, "Refresh"))).toBe(false));
    return { ...mounted, running, nextStatus };
  }

  it.each(["visible", "hidden"] as const)(
    "is not followed while the page is hidden, after starting %s",
    async (initial) => {
      const show = mockDocumentVisibility(initial);
      const { page, request, nextStatus } = await start();
      show("hidden");
      await expectIdle(request);
      expect(callsOf(request, "sessions.storage.run")).toHaveLength(1);
      nextStatus.mockResolvedValue(inventory(5, { lastCompletedAt: 200, archivedTranscripts: 2 }));
      const reads = nextStatus.mock.calls.length;
      show("visible");
      await waitForText(page, "Maintenance batch completed. 2 chats archived.");
      expect(nextStatus).toHaveBeenCalledTimes(reads + 1);
      await expectIdle(request);
    },
  );

  it("is followed to its end after a reconnect", async () => {
    const { page, request, nextStatus, client, publish } = await start();
    publish(false, client, null);
    nextStatus.mockResolvedValue(
      inventory(5, { lastCompletedAt: 200, archivedTranscripts: 2, externalizedTranscripts: 3 }),
    );
    publish(true, client);
    await waitForText(page, "Maintenance batch completed. 2 chats archived.");
    expect(page.textContent).toContain("3 compressed archives moved from the database to files.");
    await expectIdle(request);
  });

  it("is not followed after a failed status until someone refreshes", async () => {
    const { page, request, running, nextStatus } = await start();
    nextStatus.mockRejectedValue(new Error("Worker status unavailable"));
    await vi.advanceTimersByTimeAsync(2_000);
    await waitForText(page, "Worker status unavailable");
    expect(page.textContent).toContain("Refresh to check the current maintenance state.");
    await expectIdle(request);
    nextStatus.mockResolvedValue(running);
    use(page, "Refresh");
    await waitForSettled(() => expect(worker(page)).toBe("Running"));
    nextStatus.mockResolvedValue(
      inventory(7, { lastCompletedAt: 200, lastError: "Archive publication failed" }),
    );
    await vi.advanceTimersByTimeAsync(2_000);
    await waitForText(page, "Archive publication failed");
    expect(worker(page)).toBe("Maintenance failed");
    expect(page.textContent).not.toContain("Maintenance batch completed");
    await expectIdle(request);
  });

  it.each(["detach", "disconnect", "replace"])("is not followed after %s", async (change) => {
    const { page, fixture, request, respond, publish } = await start();
    if (change === "detach") {
      fixture.destroy();
    } else if (change === "disconnect") {
      publish(false);
    } else {
      publish(true, { request: vi.fn(respond) } as unknown as GatewayBrowserClient);
    }
    flush();
    await expectIdle(request);
    if (change === "replace") {
      expect(page.textContent).not.toContain("Maintenance batch started.");
    } else if (change === "disconnect") {
      expect(page.textContent).toContain("Maintenance batch started.");
    }
  });

  it("is given up when the person leaves the page before the reply", async () => {
    const { page, fixture, request, reply } = await mount();
    const held = createDeferred<Status>();
    let signal: AbortSignal | undefined;
    request.mockImplementation(((method: string, params?: unknown, options?: object) => {
      if (method !== "sessions.storage.run") {
        return reply("none", async () => undefined)(method, params, options);
      }
      signal = (options as { signal?: AbortSignal }).signal;
      return held.promise;
    }) as typeof request);
    await enabledToRun(page);
    use(page, "Run now");
    expect(signal?.aborted).toBe(false);
    fixture.destroy();
    expect(signal?.aborted).toBe(true);
    const calls = request.mock.calls.length;
    held.resolve(inventory(7));
    await held.promise;
    await Promise.resolve();
    expect(request.mock.calls).toHaveLength(calls);
  });
});
