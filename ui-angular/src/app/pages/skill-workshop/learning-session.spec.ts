import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { i18n } from "@ui/i18n/index.ts";
import type { SessionCreateOutcome } from "@ui/lib/sessions/create.ts";
import {
  createGatewayHarness,
  createTestSessionCapability,
  sessionsResult,
} from "@ui/lib/sessions/session-capability.test-support.ts";
import { createContext } from "@ui/pages/skill-workshop/skill-workshop-page.test-support.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { beforeEach, expect, it, vi } from "vitest";
import { installToasts } from "../agents/state/testing/page-root";
import { mount } from "./testing/workshop-fixture";

beforeEach(async () => {
  await i18n.setLocale("en");
});

const key = "agent:research:dashboard:7e93881c-0186-4d25-9e99-cdce85cac675";
const retainedRun = expect.objectContaining({ sessionKey: key, pendingRunId: "learning-run" });
const unresolved = () => new Promise<never>(() => {});

async function mountLearningPage(
  context = createContext(vi.fn(unresolved), { methods: ["sessions.create"] }),
) {
  const page = await mount(context);
  await page.click("Skill Workshop learning mode");
  const button = await page.eventually(() => {
    const match = page.button("Learn from history");
    expect(match).not.toBeNull();
    return match!;
  });
  return { ...page, learn: button };
}

it("starts one ordinary session and opens its acknowledged run", async () => {
  const page = await mountLearningPage();
  const { context, learn } = page;
  const creation = createDeferred<SessionCreateOutcome | null>();
  context.sessions.createResult = vi.fn(() => creation.promise);
  learn.click();
  learn.click();
  await page.eventually(() => expect(learn.getAttribute("aria-busy")).toBe("true"));
  expect(page.button("Opening learning session…")).toBe(learn);

  expect(context.sessions.createResult).toHaveBeenCalledExactlyOnceWith(
    {
      agentId: "research",
      displayName: "Learn from past conversations",
      message: expect.stringContaining("past conversations"),
      idempotencyKey: expect.any(String),
    },
    { reconciliation: "background", signal: expect.any(AbortSignal) },
  );
  expect(context.navigate).not.toHaveBeenCalled();
  creation.resolve({ key, initialRun: { status: "started", runId: "learning-run" } });
  await page.eventually(() => expect(context.navigate).toHaveBeenCalledOnce());
  await page.eventually(() => expect(learn.getAttribute("aria-busy")).toBeNull());
  expect(context.navigate).toHaveBeenCalledWith("chat", expect.any(Object));
  expect(context.chatSubmissions.retain).toHaveBeenCalledWith(retainedRun);
});

it("shows a failed creation without automatically retrying", async () => {
  const toasts = installToasts();
  const page = await mountLearningPage();
  const { context, learn } = page;
  context.sessions.state.error = "The Gateway refused this session.";
  context.sessions.createResult = vi.fn(async () => null);
  learn.click();
  await page.eventually(() =>
    expect(toasts()).toMatchObject([
      { severity: "error", message: "The Gateway refused this session." },
    ]),
  );
  expect(page.root.textContent).not.toContain("Gateway refused");
  expect(context.sessions.createResult).toHaveBeenCalledOnce();
  expect(context.navigate).not.toHaveBeenCalled();
});

it("retains an accepted run without redirecting a replaced Workshop page", async () => {
  const sent = createDeferred<AbortSignal | undefined>();
  const reply = createDeferred<unknown>();
  const request = vi.fn(
    (method: string, _params?: unknown, options?: { signal?: AbortSignal }): Promise<unknown> => {
      if (method === "sessions.create") {
        sent.resolve(options?.signal);
        return reply.promise;
      }
      return method === "sessions.list" ? Promise.resolve(sessionsResult([])) : unresolved();
    },
  );
  const client = createTestGatewayClient(request);
  const context = createContext(request, { methods: ["sessions.create"] });
  const { gateway } = createGatewayHarness(client, ["sessions.create"], {
    initial: { ...context.gateway.snapshot, client, phase: "connected" },
  });
  const sessions = createTestSessionCapability(gateway, "research");
  Object.assign(context, { gateway, sessions });
  const create = vi.spyOn(sessions, "createResult");
  let page = await mountLearningPage(context);
  page.learn.click();
  const signal = await sent.promise;
  page.destroy();
  expect(signal?.aborted).toBe(true);
  reply.resolve({ key, runStarted: true, runId: "learning-run" });
  await create.mock.results[0]?.value;
  expect(context.chatSubmissions.retain).toHaveBeenCalledExactlyOnceWith(retainedRun);
  page = await mountLearningPage(context);
  expect(page.learn.getAttribute("aria-busy")).toBeNull();
  expect(create).toHaveBeenCalledOnce();
  expect(request.mock.calls.filter(([method]) => method === "sessions.create")).toHaveLength(1);
  expect(context.navigate).not.toHaveBeenCalled();
});
