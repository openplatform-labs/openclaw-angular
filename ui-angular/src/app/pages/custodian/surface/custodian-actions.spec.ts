import type { SystemAgentChatResult } from "@openclaw/gateway-protocol";
import { createDeferredCore } from "@openclaw-src/shared/deferred.ts";
import type { SetupAutoResult } from "@ui/pages/custodian/custodian-auto-setup.ts";
import { CustodianSessionStore } from "@ui/pages/custodian/custodian-session-store.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import {
  chatReply,
  createCustodianContext,
  mountSurface,
  visibleText,
} from "./testing/custodian-fixture";

beforeEach(() => void vi.spyOn(window, "open").mockReturnValue(null));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("retires a held send when the store changes and permits a new turn", async () => {
  const previous = createDeferredCore<SystemAgentChatResult>();
  const request = vi
    .fn()
    .mockResolvedValueOnce(chatReply("First session ready"))
    .mockReturnValueOnce(previous.promise)
    .mockResolvedValueOnce(chatReply("Replacement session ready"))
    .mockResolvedValueOnce(chatReply("Replacement turn complete"));
  const { context } = createCustodianContext(request);
  const { surface, inputs } = mountSurface(context);
  const { sending } = surface.actions().session;
  await waitForSettled(() => expect(visibleText(surface)).toContain("First session ready"));
  surface.setInput("Old session turn");
  surface.send();
  expect(sending()).toBe(true);
  inputs.store.set(new CustodianSessionStore());
  await waitForSettled(() => expect(visibleText(surface)).toContain("Replacement session ready"));
  expect(sending()).toBe(false);
  surface.setInput("New session turn");
  surface.send();
  await waitForSettled(() => expect(visibleText(surface)).toContain("Replacement turn complete"));
  previous.resolve(chatReply("Retired turn complete"));
  await previous.promise;
  expect(visibleText(surface)).not.toContain("Retired turn complete");
});

describe("Setup", () => {
  const candidate = (kind: string, label: string, modelRef: string) => ({
    kind,
    label,
    modelRef,
    detail: "Available",
  });
  const selected = candidate("codex", "ChatGPT", "openai/gpt-5.5");
  const alternative = candidate("ollama", "Local model", "ollama/qwen3");
  const result = (patch: Partial<SetupAutoResult> = {}): SetupAutoResult => ({
    status: "activated",
    selected,
    alternatives: [alternative],
    attempts: [],
    installedPlugins: [],
    ...patch,
  });
  const methods = ["chat", "setup.auto", "setup.activate", "setup.auth.start"].map(
    (method) => `openclaw.${method}`,
  );
  type Handlers = Record<string, (params?: { answer?: unknown }) => unknown>;

  function mountSetup(handlers: Handlers) {
    const request = vi.fn(async (method: string, params?: { answer?: unknown }) => {
      const handler = handlers[method];
      return handler ? handler(params) : chatReply("Welcome.");
    });
    const harness = createCustodianContext(request, methods);
    const mounted = mountSurface(harness.context, { onboarding: true });
    const calls = (method: string) => request.mock.calls.filter(([called]) => called === method);
    return { ...harness, ...mounted, calls, setup: mounted.surface.actions().setup };
  }

  it.each([true, false])("shows a held check of a model and its outcome (%s)", async (ok) => {
    const activation = createDeferredCore<unknown>();
    const { store, setup, calls } = mountSetup({
      "openclaw.setup.auto": () => result(),
      "openclaw.setup.activate": () => activation.promise,
    });
    await waitForSettled(() => expect(store().autoSetup.ready).toBe(true));
    expect(setup.verifying()).toBe(false);
    setup.activate(alternative);
    setup.activate(alternative);
    expect(setup.verifying()).toBe(true);
    expect(calls("openclaw.setup.activate").map(([, params]) => params)).toEqual([
      { kind: "ollama" },
    ]);
    activation.resolve(ok ? { ok } : { ok, error: "Local model is offline" });
    await waitForSettled(() => expect(setup.verifying()).toBe(false));
    expect(store().autoSetup.result?.selected).toEqual(
      expect.objectContaining({ label: ok ? "Local model" : "ChatGPT" }),
    );
  });

  it("retires a held check when the store is replaced", async () => {
    const activation = createDeferredCore<unknown>();
    const { store, inputs, setup } = mountSetup({
      "openclaw.setup.auto": () => result(),
      "openclaw.setup.activate": () => activation.promise,
    });
    await waitForSettled(() => expect(store().autoSetup.ready).toBe(true));
    setup.activate(alternative);
    expect(setup.verifying()).toBe(true);
    inputs.store.set(new CustodianSessionStore());
    await waitForSettled(() => expect(store().autoSetup.ready).toBe(true));
    expect(setup.verifying()).toBe(false);
    activation.resolve({ ok: false, error: "Retired activation failed" });
    await activation.promise;
    flush();
    expect(JSON.stringify(store().autoSetup.result)).not.toContain("Retired activation failed");
  });

  it("retires a retry when another operator takes over the connection", async () => {
    const retry = createDeferredCore<SetupAutoResult>();
    let reads = 0;
    const { store, setup, surface, setGatewayToken, setGatewaySnapshot } = mountSetup({
      "openclaw.setup.auto": () => {
        reads += 1;
        if (reads === 1) {
          throw new Error("Try again");
        }
        return reads === 2 ? retry.promise : result({ selected: alternative });
      },
    });
    await waitForSettled(() => expect(reads).toBe(1));
    await waitForSettled(() => expect(store().autoSetup.pending).toBe(false));
    expect(surface.mode()).toBe("setup");
    expect(surface.modelRequired()).toBe(false);
    setup.retry();
    expect(setup.verifying()).toBe(true);
    setGatewayToken("synthetic-replacement-owner");
    setGatewaySnapshot({});
    await waitForSettled(() =>
      expect(store().autoSetup.result?.selected?.label).toBe("Local model"),
    );
    await waitForSettled(() => expect(setup.verifying()).toBe(false));
    retry.reject(new Error("Retired retry failed"));
    await retry.promise.catch(() => {});
    flush();
    expect(visibleText(surface)).not.toContain("Retired retry failed");
  });

  it("can cancel a sign-in while its answer is pending", async () => {
    const answer = createDeferredCore<unknown>();
    const cancellation = createDeferredCore<unknown>();
    const { store, setup } = mountSetup({
      "openclaw.setup.auto": () =>
        result({
          status: "needs-sign-in",
          selected: undefined,
          alternatives: [],
          signIn: { authOptionId: "codex-sign-in", label: "ChatGPT" },
        } as Partial<SetupAutoResult>),
      "openclaw.setup.auth.start": () => ({ done: false }),
      "wizard.next": (params) =>
        params?.answer
          ? answer.promise
          : { done: false, step: { id: "confirm", type: "confirm", message: "Continue?" } },
      "wizard.cancel": () => cancellation.promise,
    });
    const step = () => {
      const { state } = store().autoSetup.wizard;
      return state.phase === "step" && !state.busy ? state.step.id : null;
    };
    await waitForSettled(() => expect(store().autoSetup.pending).toBe(false));
    setup.signIn();
    expect(setup.answering()).toBe(true);
    await waitForSettled(() => expect(step()).toBe("confirm"));
    await waitForSettled(() => expect(setup.answering()).toBe(false));
    setup.answer(true);
    expect([setup.answering(), setup.cancelling()]).toEqual([true, false]);
    setup.cancel();
    expect(setup.cancelling()).toBe(true);
    cancellation.resolve({ status: "running" });
    await waitForSettled(() => expect(setup.cancelling()).toBe(false));
    answer.resolve({
      done: false,
      step: { id: "confirm-again", type: "confirm", message: "Ready now?" },
    });
    await waitForSettled(() => expect(step()).toBe("confirm-again"));
    await waitForSettled(() => expect(setup.answering()).toBe(false));
  });

  const needsSignIn = () =>
    result({
      status: "needs-sign-in",
      selected: undefined,
      alternatives: [],
      signIn: { authOptionId: "codex-sign-in", label: "ChatGPT" },
    } as Partial<SetupAutoResult>);

  it("asks for the models again after a sign-in, and greets only then", async () => {
    let reads = 0;
    const { store, setup, calls } = mountSetup({
      "openclaw.setup.auto": () => (reads++ ? result() : needsSignIn()),
      "openclaw.setup.auth.start": () => ({ sessionId: "auth-session", done: false }),
      "wizard.next": (params) =>
        params?.answer
          ? { done: true, status: "done" }
          : {
              done: false,
              step: { id: "confirm", type: "confirm", message: "Finish signing in?" },
            },
    });
    await waitForSettled(() => expect(store().autoSetup.pending).toBe(false));
    expect(calls("openclaw.chat")).toEqual([]);
    setup.signIn();
    await waitForSettled(() => expect(store().autoSetup.wizard.state.phase).toBe("step"));
    expect(calls("openclaw.setup.auth.start")[0]?.[1]).toMatchObject({
      authChoice: "codex-sign-in",
    });
    await waitForSettled(() => expect(setup.answering()).toBe(false));
    setup.answer(true);
    await waitForSettled(() => expect(store().autoSetup.ready).toBe(true));
    expect(reads).toBe(2);
    await waitForSettled(() => expect(calls("openclaw.chat")).toHaveLength(1));
  });

  it.each(["cancelled", ""])(
    "explains a sign-in that the gateway cancelled (%j)",
    async (error) => {
      const { store, setup } = mountSetup({
        "openclaw.setup.auto": needsSignIn,
        "openclaw.setup.auth.start": () => ({ sessionId: "auth-session", done: false }),
        "wizard.next": () => ({ done: true, status: "cancelled", error }),
      });
      await waitForSettled(() => expect(store().autoSetup.pending).toBe(false));
      setup.signIn();
      await waitForSettled(() =>
        expect(store().autoSetup.wizard.state).toMatchObject({
          phase: "cancelled",
          message: "Sign-in canceled",
        }),
      );
      await waitForSettled(() => expect(setup.answering()).toBe(false));
    },
  );

  it("stays dismissed for the next conversation on the same gateway", async () => {
    vi.stubGlobal("localStorage", createStorageMock());
    const handlers = { "openclaw.setup.auto": () => result() };
    const { context, store, unmount } = mountSetup(handlers);
    await waitForSettled(() => expect(store().autoSetup.ready).toBe(true));
    store().autoSetup.dismiss();
    unmount();
    const next = mountSurface(context, { onboarding: true });
    await waitForSettled(() => expect(visibleText(next.surface)).toContain("Welcome."));
    expect(next.store().autoSetup.dismissed).toBe(true);
  });

  it("ignores the result for a connection that another operator replaced", async () => {
    const pending = createDeferredCore<SetupAutoResult>();
    const { store, setGatewaySnapshot, createClient } = mountSetup({
      "openclaw.setup.auto": () => pending.promise,
    });
    setGatewaySnapshot({
      client: createClient(
        vi.fn(async (method: string) =>
          method === "openclaw.setup.auto" ? result({ selected: alternative }) : chatReply("Hi."),
        ),
      ),
      hello: {
        type: "hello-ok",
        protocol: 1,
        auth: {
          role: "operator",
          scopes: ["operator.admin"],
          deviceToken: "synthetic-new-owner",
        },
        features: { methods },
      },
    });
    await waitForSettled(() =>
      expect(store().autoSetup.result?.selected?.label).toBe("Local model"),
    );
    pending.resolve(result());
    await pending.promise;
    flush();
    expect(store().autoSetup.result?.selected?.label).toBe("Local model");
  });
});
