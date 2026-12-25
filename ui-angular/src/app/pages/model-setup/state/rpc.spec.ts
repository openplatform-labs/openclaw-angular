/** Port of ui/src/pages/model-setup/rpc.test.ts. */
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import {
  createEnvironmentInjector,
  EnvironmentInjector,
  runInInjectionContext,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { beforeEach, expect, it, vi } from "vitest";
import { HealthRespondingWebSocket, wsInstances } from "@ui/api/gateway-socket.test-support.ts";
import { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { useMockCleanup } from "@ui/test-helpers/mock-cleanup.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { createModelSetupDetectRequest, createModelSetupVerifyRequest } from "./rpc";

/** What a component has: `stop` is its end. */
function owned<T>(create: () => T): { value: T; stop: () => void } {
  const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  return {
    value: runInInjectionContext(injector, create),
    stop: () => {
      if (!injector.destroyed) {
        injector.destroy();
      }
    },
  };
}

type RequestFrame = { id: string; method: string; params?: unknown };

beforeEach(() => {
  vi.useFakeTimers();
  wsInstances.length = 0;
  vi.stubGlobal("localStorage", createStorageMock());
  vi.stubGlobal("WebSocket", HealthRespondingWebSocket);
});

useMockCleanup({ realTimers: true, unstubGlobals: true });

it.each([
  { outcome: "reply", modelTarget: "utility" },
  { outcome: "abort", modelTarget: "utility" },
  { outcome: "deadline", modelTarget: undefined },
] as const)(
  "keeps verification through a healthy slow model response while preserving $outcome settlement for target $modelTarget",
  async ({ outcome, modelTarget }) => {
    const client = new GatewayBrowserClient({ url: "ws://localhost", token: "test-token" });
    let stop: (() => void) | undefined;
    try {
      client.start();
      const socket = wsInstances[0]!;
      const frames = () => socket.sent.map((raw): RequestFrame => JSON.parse(raw));
      socket.emitOpen();
      socket.emitConnectChallenge({ nonce: "test-nonce", ts: Date.now() });
      // The identity of the device is real, and takes real time.
      await vi.waitFor(() =>
        expect(frames().some((frame) => frame.method === "connect")).toBe(true),
      );
      const connect = frames().find((frame) => frame.method === "connect")!;
      socket.emitMessage({
        type: "res",
        id: connect.id,
        ok: true,
        payload: {
          type: "hello-ok",
          protocol: 4,
          auth: { role: "operator", scopes: ["operator.admin"] },
          policy: { tickIntervalMs: 10_000 },
        },
      });
      await vi.advanceTimersByTimeAsync(0);
      const owner = owned(createModelSetupVerifyRequest);
      stop = owner.stop;
      const runVerification = owner.value;
      const settled = vi.fn();
      const verification = runVerification([client, "main", modelTarget]);
      void verification.then(settled, settled);
      const request: RequestFrame = JSON.parse(socket.sent.at(-1)!);
      expect(request.method).toBe("openclaw.setup.verify");
      expect(request.params).toEqual(
        modelTarget ? { agentId: "main", modelTarget: "utility" } : { agentId: "main" },
      );
      let tick = 0;
      const advanceHealthy = async (durationMs: number) => {
        for (let remaining = durationMs; remaining > 0; remaining -= 5_000) {
          await vi.advanceTimersByTimeAsync(Math.min(remaining, 5_000));
          socket.emitMessage({ type: "event", event: "tick", seq: ++tick, payload: {} });
        }
      };
      await advanceHealthy(45_000);
      expect(client.connected).toBe(true);
      expect(settled).not.toHaveBeenCalled();
      const result = { ok: true, modelRef: "provider/local-model", latencyMs: 45_000 };
      if (outcome === "abort") {
        await runVerification([null, null, undefined]);
        await expect(verification).resolves.toBeUndefined();
      } else if (outcome === "deadline") {
        await advanceHealthy(105_000);
        await expect(verification).resolves.toEqual({
          client,
          error: expect.objectContaining({ message: expect.stringContaining("timed out") }),
        });
      }
      socket.emitMessage({ type: "res", id: request.id, ok: true, payload: result });
      if (outcome === "reply") {
        await expect(verification).resolves.toEqual({ client, value: result });
      }
      await vi.advanceTimersByTimeAsync(0);
      expect(settled).toHaveBeenCalledOnce();
    } finally {
      stop?.();
      client.stop();
    }
  },
);

it.each(["disconnected", "owner-rejected"])(
  "retires a %s detection before returning its transport response",
  async (reason) => {
    const response = createDeferred<import("@ui/api/types.ts").SystemAgentSetupDetectResult>();
    const onComplete = vi.fn(() => (reason === "owner-rejected" ? false : undefined));
    const client = { request: () => response.promise } as unknown as GatewayBrowserClient;
    const { value: runDetection, stop } = owned(() =>
      createModelSetupDetectRequest({ getHello: () => null, onOptions: () => {}, onComplete }),
    );
    const running = runDetection([client, "main", {}]);
    if (reason === "disconnected") {
      stop();
    }
    response.resolve({
      candidates: [],
      manualProviders: [],
      workspace: "/tmp/setup",
      setupComplete: false,
    });
    await expect(running).resolves.toBeUndefined();
    expect(onComplete).toHaveBeenCalledTimes(reason === "disconnected" ? 0 : 1);
    stop();
  },
);
