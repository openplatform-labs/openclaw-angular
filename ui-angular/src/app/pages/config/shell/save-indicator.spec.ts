import { signal } from "@angular/core";
import { createRouter } from "@openclaw/uirouter";
import { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { configSnapshot } from "@ui/lib/config/config-snapshot.test-support.ts";
import { createGatewayHarness } from "@ui/lib/config/config-test-harness.ts";
import { createRuntimeConfigCapability } from "@ui/lib/config/runtime-config-capability.ts";
import {
  createTestGatewayClient,
  type GatewayRequestHandler,
} from "@ui/test-helpers/gateway-client.ts";
import {
  createRoot,
  flush,
  installDialogs,
  waitForSettled,
} from "../../agents/state/testing/page-root";
import {
  createSaveIndicator,
  createSaveIndicatorInput,
  type SaveIndicator,
  type SaveIndicatorCommand,
  type SaveIndicatorInput,
} from "./save-indicator";
import { completeConfigContext } from "./testing/config-page-fixture";

const activePresentation = new Promise<void>(() => {});

type Overrides = Partial<Omit<SaveIndicatorInput, "run">> & {
  run?: Partial<SaveIndicatorInput["run"]>;
};

function indicatorInput({ run, ...overrides }: Overrides = {}) {
  return {
    status: "idle",
    lastError: null,
    needsApply: false,
    pending: false,
    savedNotice: false,
    saving: false,
    applying: false,
    applyDisabled: false,
    presentationRetired: () => activePresentation,
    retryBlockedByGateway: false,
    run: {
      retry: vi.fn(async () => false),
      save: vi.fn(async () => false),
      reload: vi.fn(async () => undefined),
      refresh: vi.fn(async () => undefined),
      apply: vi.fn(async () => false),
      ...run,
    },
    ...overrides,
  } satisfies SaveIndicatorInput;
}

const confirm = vi.fn(async (_options: object) => true);

const action = ({ view }: SaveIndicator, name: SaveIndicatorCommand | "discard") =>
  view()?.actions.find((candidate) => candidate.name === name);
const names = ({ view }: SaveIndicator) => view()?.actions.map(({ name }) => name);

function mount(overrides: Overrides = {}) {
  const input = signal<SaveIndicatorInput>(indicatorInput(overrides));
  const indicator = createRoot((dispose) => {
    onTestFinished(dispose);
    return createSaveIndicator(input);
  });
  return {
    indicator,
    view: indicator.view,
    get run() {
      return input().run;
    },
    update(this: void, next: Overrides = {}) {
      input.set(indicatorInput(next));
      flush();
    },
  };
}

beforeEach(() => {
  confirm.mockReset().mockResolvedValue(true);
  installDialogs({ confirm });
});

describe("settings save indicator", () => {
  it("offers a read-only reload and a confirmed discard for an unknown outcome", async () => {
    const { indicator, view, run } = mount({ status: "unconfirmed" });
    expect(view()).toMatchObject({ kind: "unconfirmed", text: null, reason: null });
    expect(names(indicator)).toEqual(["refresh", "discard"]);
    action(indicator, "refresh")?.run();
    expect(run.refresh).toHaveBeenCalledOnce();
    expect(run.retry).not.toHaveBeenCalled();
    expect(run.reload).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
  });

  it("stays empty while idle and reports an autosave through a brief Saved", () => {
    const { view, update } = mount();
    expect(view()).toBeNull();
    update({ pending: true });
    expect(view()?.text).toBe("Saving…");
    update({ status: "saving" });
    expect(view()?.text).toBe("Saving…");
    update({ status: "saved", savedNotice: true });
    expect(view()?.text).toBe("Saved");
    update({ status: "saved" });
    expect(view()).toBeNull();
  });

  it("lets Saved finish before offering the restart and reports it while it runs", () => {
    const { indicator, view, update } = mount({ status: "saving", needsApply: true });
    expect(names(indicator)).toEqual([]);
    update({ status: "saved", savedNotice: true, needsApply: true });
    expect(names(indicator)).toEqual([]);
    update({ needsApply: true, applyDisabled: true });
    expect(action(indicator, "apply")?.disabled).toBe(true);

    const apply = vi.fn(async () => true);
    update({ status: "saved", needsApply: true, run: { apply } });
    expect(action(indicator, "apply")).toMatchObject({ label: "Apply changes", disabled: false });
    action(indicator, "apply")?.run();
    expect(apply).toHaveBeenCalledOnce();
    expect(view()).toMatchObject({ kind: "applying", text: "Applying…", actions: [] });
  });

  it.each([true, false])("discards a failure only when confirmed: %s", async (confirmed) => {
    confirm.mockResolvedValueOnce(confirmed);
    const { indicator, view, run } = mount({
      status: "error",
      lastError: "permission denied",
      pending: true,
      savedNotice: true,
    });
    const card = {
      kind: "failure",
      text: "Settings save needs attention",
      reason: "permission denied",
    };
    expect(view()).toMatchObject(card);
    action(indicator, "discard")?.run();
    await waitForSettled(() => expect(confirm).toHaveBeenCalledOnce());
    await Promise.resolve();
    expect(run.reload).toHaveBeenCalledTimes(confirmed ? 1 : 0);
    expect(view()).toMatchObject(card);
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Discard unsaved changes?", danger: true }),
    );
    expect(run.retry).not.toHaveBeenCalled();
  });

  it("offers only Discard when the gateway could not restore the settings", () => {
    const lastError = "Settings could not be restored. Your draft is kept.";
    const { indicator, view } = mount({ status: "recovery", lastError });
    expect(view()).toMatchObject({ text: "Settings save needs attention", reason: lastError });
    expect(names(indicator)).toEqual(["discard"]);
  });

  it("offers no retry on another gateway than the one the edits belong to", () => {
    const { indicator } = mount({
      status: "error",
      lastError: "a different Gateway",
      retryBlockedByGateway: true,
    });
    expect(names(indicator)).toEqual(["discard"]);
  });

  it.each([
    ["conflict", "discard", "reload", 1],
    ["paused", "save", "save", 0],
  ] as const)("recovers from %s through %s, not Retry", async (status, name, called, dialogs) => {
    const { indicator, run } = mount({ status });
    expect(names(indicator)).toEqual([name]);
    action(indicator, name)?.run();
    await waitForSettled(() => expect(run[called]).toHaveBeenCalledOnce());
    expect(confirm).toHaveBeenCalledTimes(dialogs);
    expect(run.retry).not.toHaveBeenCalled();
  });

  it.each([
    ["error", "The change could not be confirmed.", "Settings save needs attention"],
    ["rejected", "logging.level: Invalid option", "Couldn’t apply settings. Review your changes."],
    ["deferred", "permission denied", "Saved; waiting to apply"],
  ] as const)(
    "explains %s and keeps its card while a retry runs",
    async (status, reason, title) => {
      const held = Promise.withResolvers<boolean>();
      const { indicator, view, update } = mount();
      const retry = vi.fn(() => {
        update({ status: "saving", saving: true, run: { retry } });
        return held.promise;
      });
      update({ status, lastError: reason, run: { retry } });
      expect(view()).toMatchObject({ kind: "failure", text: title, reason, retrying: false });
      expect(names(indicator)).toEqual(status === "deferred" ? ["retry"] : ["retry", "discard"]);

      action(indicator, "retry")?.run();
      expect(view()).toMatchObject({ text: "Saving…", reason, retrying: true, busy: true });
      expect(view()?.actions.every(({ disabled }) => disabled)).toBe(true);
      action(indicator, "retry")?.run();
      expect(retry).toHaveBeenCalledOnce();

      held.reject(new Error("Synthetic retry transport failed"));
      await waitForSettled(() =>
        expect(indicator.commandError()).toContain("Synthetic retry transport failed"),
      );
      update({ status, run: { retry: async () => false } });
      action(indicator, "retry")?.run();
      expect(indicator.commandError()).toBeNull();
      await waitForSettled(() => expect(view()?.busy).toBe(false));
      expect(view()?.text).toBe(title);
    },
  );

  it("retires a held retry without carrying its failure into the next workspace", async () => {
    const held = Promise.withResolvers<boolean>();
    const lifetime = Promise.withResolvers<void>();
    const { indicator, view, update } = mount({
      status: "error",
      lastError: "old failure",
      presentationRetired: () => lifetime.promise,
      run: { retry: () => held.promise },
    });
    action(indicator, "retry")?.run();
    expect(view()?.retrying).toBe(true);
    lifetime.resolve();
    update({ status: "paused" });
    await waitForSettled(() => expect(action(indicator, "save")?.disabled).toBe(false));
    expect(view()?.reason).toBeNull();
    held.reject(new Error("retired failure"));
    await held.promise.catch(() => undefined);
    expect(indicator.commandError()).toBeNull();
  });

  it("retires the failure during a manual save and shows the same error again", () => {
    const failed = { status: "error", lastError: "permission denied" } as const;
    const { view, update } = mount(failed);
    expect(view()?.kind).toBe("failure");
    update({ status: "error", saving: true });
    expect(view()).toMatchObject({ kind: "saving", text: "Saving…" });
    update(failed);
    expect(view()).toMatchObject({ kind: "failure", reason: "permission denied" });
  });

  it("does not claim that an unsuccessful Save was saved", async () => {
    const held = Promise.withResolvers<boolean>();
    const { indicator, view } = mount({ status: "paused", run: { save: () => held.promise } });
    action(indicator, "save")?.run();
    expect(view()?.kind).toBe("saving");
    held.resolve(false);
    await waitForSettled(() => expect(action(indicator, "save")?.disabled).toBe(false));
    expect(view()?.text).toBe("Autosave paused after reconnect");
  });
});

describe("save state of the runtime configuration", () => {
  async function setup() {
    const held = Promise.withResolvers<unknown>();
    const request = vi.fn<GatewayRequestHandler>(async (method) =>
      method === "config.set"
        ? held.promise
        : configSnapshot({ count: 1 }, "initial", '{"count":1}'),
    );
    const { gateway, publish } = createGatewayHarness(createTestGatewayClient(request));
    const runtimeConfig = createRuntimeConfigCapability(gateway);
    await runtimeConfig.ensureLoaded();
    runtimeConfig.patchForm(["count"], 2);
    runtimeConfig.state.configAutoSaveStatus = "paused";
    const lifecycle = new AbortController();
    const router = createRouter({
      routes: ["appearance", "advanced"].map((id) => ({
        id,
        path: `/settings/${id}`,
        component: () => ({}),
      })),
    });
    const context = completeConfigContext({
      gateway,
      runtimeConfig,
      router,
      lifecycleAbortSignal: lifecycle.signal,
    });
    await router.navigate("appearance", context);
    const indicator = createRoot((dispose) => {
      onTestFinished(dispose);
      return createSaveIndicator(createSaveIndicatorInput(context));
    });
    flush();
    onTestFinished(() => {
      lifecycle.abort();
      held.resolve({ config: { count: 2 }, hash: "saved" });
      router.stop();
      runtimeConfig.dispose();
    });
    action(indicator, "save")?.run();
    await waitForSettled(() =>
      expect(request).toHaveBeenCalledWith("config.set", expect.anything()),
    );
    expect(indicator.view()?.busy).toBe(true);
    return { indicator, held, publish, router, context, lifecycle, runtimeConfig, request };
  }

  it("submits the draft against the hash it was based on", async () => {
    const { request } = await setup();
    expect(request).toHaveBeenCalledWith(
      "config.set",
      expect.objectContaining({ baseHash: "initial" }),
    );
  });

  it("offers Retry only on the gateway that owns the unconfirmed save", async () => {
    const { indicator, publish, runtimeConfig } = await setup();
    const other = new GatewayBrowserClient({ url: "ws://other.test.invalid" });
    const otherRequest = vi.fn<GatewayRequestHandler>(async () =>
      configSnapshot({ count: 9 }, "other", '{"count":9}'),
    );
    const stub = createTestGatewayClient(otherRequest);
    other.request = stub.request.bind(stub);
    publish(true, other);
    await waitForSettled(() => expect(indicator.view()?.reason).toContain("a different Gateway"));
    expect(runtimeConfig.state.configForm).toEqual({ count: 2 });
    expect(names(indicator)).toEqual(["discard"]);
    expect(otherRequest).not.toHaveBeenCalledWith("config.set", expect.anything());

    publish(true);
    await waitForSettled(() => expect(action(indicator, "retry")?.disabled).toBe(false));
    expect(indicator.view()?.reason ?? "").not.toContain("a different Gateway");
    expect(runtimeConfig.state.configForm).toEqual({ count: 2 });
  });

  it.each(["route", "connection", "shutdown"] as const)(
    "releases a held Save on %s retirement and ignores its late failure",
    async (retirement) => {
      const { indicator, held, publish, router, context, lifecycle } = await setup();
      if (retirement === "route") {
        await router.navigate("advanced", context);
      } else if (retirement === "connection") {
        publish(false);
      } else {
        lifecycle.abort();
      }
      await waitForSettled(() => expect(indicator.view()?.busy ?? false).toBe(false));
      held.reject(new Error("Synthetic retired settings save failed"));
      await held.promise.catch(() => undefined);
      flush();
      expect(indicator.commandError()).toBeNull();
    },
  );
});
