import { TestBed } from "@angular/core/testing";
import { ConnectErrorDetailCodes as Codes } from "@openclaw/gateway-protocol/connect-error-details";
import { registerControlUiReloadGuard } from "@ui/app/document-reload-guard.ts";
import {
  retryStaleChunkReloadWhenReachable,
  scheduleStaleChunkReload,
} from "@ui/app/stale-chunk-reload.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { RELOAD_WHEN_REACHABLE } from "./login-refresh";
import { mountGate, type MountedGate } from "./testing/mount-gate";

const reload = vi.fn<() => void>();
const probe = vi.fn<() => Promise<Response>>();
const attempt = vi.fn<(canReload: () => boolean) => Promise<boolean>>();

const mismatch = () =>
  mountGate({ lastError: "protocol mismatch", lastErrorCode: Codes.PROTOCOL_MISMATCH });
const button = (gate: MountedGate) =>
  gate.part("failure-refresh") as HTMLElement & {
    disabled: boolean;
    updateComplete: Promise<unknown>;
  };

function heldProbe() {
  const { promise, resolve } = Promise.withResolvers<Response>();
  probe.mockReturnValueOnce(promise);
  return () => resolve(new Response());
}

function pending() {
  const finish = heldProbe();
  const gate = mismatch();
  button(gate).click();
  TestBed.tick();
  return { gate, finish };
}

async function expectCancelled() {
  await vi.waitFor(() => expect(attempt).toHaveResolvedWith(false));
  expect(reload).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.stubGlobal("sessionStorage", createStorageMock());
  reload.mockReset();
  probe.mockReset().mockResolvedValue(new Response(null, { status: 503 }));
  vi.stubGlobal("fetch", probe);
  attempt
    .mockReset()
    .mockImplementation((canReload) => retryStaleChunkReloadWhenReachable({ canReload, reload }));
  TestBed.configureTestingModule({
    providers: [{ provide: RELOAD_WHEN_REACHABLE, useValue: attempt }],
  });
});

afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the refresh of the login page", () => {
  it("waits through a failed document probe and admits only one click", async () => {
    vi.useFakeTimers();
    probe
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response());
    const gate = mismatch();
    expect(button(gate).textContent).toBe("Refresh page");
    button(gate).click();
    button(gate).click();
    TestBed.tick();
    expect(attempt).toHaveBeenCalledOnce();
    expect(button(gate).disabled).toBe(true);
    expect(button(gate).textContent).toBe("Refreshing…");
    expect(reload).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(probe).toHaveBeenCalledTimes(2);
    expect(probe).toHaveBeenCalledWith(
      new URL("/index.html", window.location.href).href,
      expect.objectContaining({
        cache: "no-store",
        headers: { "X-OpenClaw-Reachability-Probe": "1" },
      }),
    );
    expect(reload).toHaveBeenCalledOnce();
  });

  it.each(["bounded wait", "rejected retry"])("returns to Retry after a %s", async (failure) => {
    vi.useFakeTimers();
    if (failure === "rejected retry") {
      attempt.mockRejectedValueOnce(new Error("synthetic"));
    }
    const gate = mismatch();
    const refresh = button(gate);
    refresh.click();
    await vi.advanceTimersByTimeAsync(failure === "bounded wait" ? 30_000 : 0);
    TestBed.tick();
    expect(reload).not.toHaveBeenCalled();
    expect(button(gate)).toBe(refresh);
    expect(refresh.disabled).toBe(false);
    expect(refresh.textContent).toBe("Retry");

    const finish = heldProbe();
    refresh.click();
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);
    expect(button(gate)).toBe(refresh);
    expect(refresh.disabled).toBe(true);
    expect(refresh.textContent).toBe("Refreshing…");
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(reload).toHaveBeenCalledOnce();
  });

  it.each([
    ["returns", () => document.body, true],
    ["leaves", (gate: MountedGate) => gate.find("#login-gate-url")!, false],
  ])("%s the focus that the disabled button lost", async (_name, elsewhere, returns) => {
    attempt.mockResolvedValueOnce(false);
    const gate = mismatch();
    const refresh = button(gate);
    refresh.click();
    TestBed.tick();
    // What a browser does with the focus of a button that gets disabled.
    refresh.blur();
    elsewhere(gate).focus();
    const focused = vi.spyOn(refresh, "focus");
    await vi.waitFor(() => {
      TestBed.tick();
      expect(refresh.textContent).toBe("Retry");
    });
    await refresh.updateComplete;
    await Promise.resolve();
    expect(focused).toHaveBeenCalledTimes(returns ? 1 : 0);
  });

  it.each([
    ["connected", { connected: true }],
    ["dismissed failure", { lastError: null, lastErrorCode: null }],
    ["replacement failure", { lastError: "replacement protocol mismatch" }],
    ["replacement code", { lastErrorCode: Codes.AUTH_REQUIRED }],
    ["replacement auth reason", { lastErrorAuthReason: "replacement-reason" }],
    ["reconnect", { reconnectPending: true }],
    ["target", { gatewayUrl: "ws://another.example" }],
    ["credential", { secret: "replacement-secret" }],
  ])("cancels a pending probe on %s", async (_name, change) => {
    const { gate, finish } = pending();
    gate.patch(change);
    finish();
    await expectCancelled();
  });

  it("cancels a pending probe on another resource base", async () => {
    const { gate, finish } = pending();
    gate.fixture.componentRef.setInput("resourceBasePath", "/replacement-ui");
    TestBed.tick();
    finish();
    await expectCancelled();
  });

  it("does not wait for a rendering to see that the page connected", async () => {
    const { gate, finish } = pending();
    // Without patch(), which also renders.
    const { connection } = gate.fixture.componentInstance;
    connection().setSecret("replacement-secret");
    finish();
    await expectCancelled();
  });

  it.each(["Connect", "Enter", "target input", "credential input", "removal"])(
    "retires the attempt at once on %s",
    async (action) => {
      const { gate, finish } = pending();
      if (action === "Connect") {
        gate.part("connect").click();
        expect(gate.calls.connect).toHaveBeenCalledOnce();
      } else if (action === "removal") {
        gate.fixture.destroy();
      } else if (action === "Enter") {
        gate
          .find("#login-gate-url")!
          .dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
        expect(gate.calls.connect).toHaveBeenCalledOnce();
      } else {
        const field = gate.find<HTMLInputElement>(
          action === "target input" ? "#login-gate-url" : "#login-gate-credential",
        )!;
        field.value = "new-value";
        field.dispatchEvent(new Event("input", { bubbles: true }));
      }
      finish();
      await expectCancelled();
      if (action === "Connect") {
        TestBed.tick();
        expect(button(gate).textContent).toBe("Refresh page");
      }
    },
  );

  it("keeps the same attempt through unrelated changes", async () => {
    const { gate, finish } = pending();
    gate.patch({ secretShown: true, connected: false, reconnectPending: false });
    expect(button(gate).disabled).toBe(true);
    expect(button(gate).textContent).toBe("Refreshing…");
    expect(attempt).toHaveBeenCalledOnce();
    finish();
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
  });

  it("retires an attempt when its failure changes and then returns", async () => {
    const { gate, finish } = pending();
    gate.patch({ lastError: "replacement protocol mismatch" });
    gate.patch({ lastError: "protocol mismatch" });
    expect(button(gate).disabled).toBe(false);
    finish();
    await expectCancelled();
  });

  it("keeps a replacement attempt when the previous probe settles", async () => {
    const { gate, finish } = pending();
    gate.patch({ lastError: "replacement protocol mismatch" });
    button(gate).click();
    TestBed.tick();
    expect(attempt).toHaveBeenCalledTimes(2);
    expect(button(gate).disabled).toBe(true);
    expect(probe).toHaveBeenCalledOnce();
    finish();
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(attempt).toHaveResolvedWith(false);
    expect(attempt).toHaveResolvedWith(true);
    expect(probe).toHaveBeenCalledOnce();
  });

  it.each(["automatic first", "manual first"])("navigates once with %s", async (order) => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const finish = heldProbe();
    const gate = mismatch();
    const automatic = () =>
      scheduleStaleChunkReload({ storage: sessionStorage, buildId: "new-build", reload });
    const first = order === "automatic first" ? automatic() : undefined;
    button(gate).click();
    const scheduled = first ?? automatic();
    finish();
    await scheduled;
    await vi.waitFor(() => expect(attempt).toHaveResolved());
    expect(probe).toHaveBeenCalledOnce();
    expect(reload).toHaveBeenCalledOnce();
  });

  it("asks about unsaved input again after the probe", async () => {
    let unsaved = false;
    const explain = vi.fn();
    const release = registerControlUiReloadGuard(() => !unsaved, explain);
    try {
      const { finish } = pending();
      unsaved = true;
      finish();
      await expectCancelled();
      expect(explain).toHaveBeenCalled();
    } finally {
      release();
    }
  });
});
