import type { GatewaySessionRow } from "@ui/api/types.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { gatewayHello } from "../../../core/adapters/testing/gateway-fixture";
import { SESSION_ID, SESSION_KEY, sessionRow } from "../live-events/testing/live-chat-fixture";
import { createPaneDouble, type PaneDoubleInit } from "./testing/pane-double";

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

const review = {
  id: "review-one",
  runId: "paused-run",
  canContinue: true,
  explanation: "The agent tried to change files outside the project.",
  continuationMessage: "Continue only inside the project.",
};

async function start(init: PaneDoubleInit = {}, patch: Partial<GatewaySessionRow> = {}) {
  const pane = createPaneDouble({
    rows: [sessionRow({ providerReview: review, ...patch })],
    methods: ["sessions.providerReview.continue"],
    ...init,
  });
  await pane.listSessions();
  vi.spyOn(pane.sessions, "reconcileMutation").mockResolvedValue({ status: "refreshed" });
  let updatedAt = 1;
  const publish = async (next: Partial<GatewaySessionRow>) => {
    updatedAt += 1;
    pane.setRows([sessionRow({ providerReview: review, updatedAt, ...next })]);
    await pane.listSessions();
  };
  return { ...pane, publish, review: pane.features.providerReview };
}
const attempts = (pane: Awaited<ReturnType<typeof start>>) =>
  pane.calls("sessions.providerReview.continue").map(([, params]) => params);

it("continues once, and only after the findings were opened", async () => {
  const answer = Promise.withResolvers<unknown>();
  const pane = await start({
    handlers: { "sessions.providerReview.continue": () => answer.promise },
  });
  expect(pane.review.view()).toMatchObject({
    review,
    hasFindings: true,
    canContinue: true,
    available: true,
    canWrite: true,
    open: false,
  });
  await pane.review.acknowledge();
  expect(attempts(pane)).toEqual([]);

  pane.review.open();
  const running = pane.review.acknowledge();
  expect(pane.review.view().pending).toBe(true);
  await pane.review.acknowledge();
  expect(attempts(pane)).toEqual([
    {
      sessionKey: SESSION_KEY,
      agentId: "main",
      sessionId: SESSION_ID,
      reviewId: "review-one",
      idempotencyKey: expect.any(String),
    },
  ]);
  answer.resolve({ runId: "resumed", status: "started" });
  await running;
  expect(pane.review.view()).toMatchObject({ pending: false, submitted: true, error: null });
  await pane.review.acknowledge();
  expect(attempts(pane)).toHaveLength(1);

  await pane.publish({ providerReview: undefined });
  await vi.waitFor(() =>
    expect(pane.review.view()).toMatchObject({ review: undefined, available: false, open: false }),
  );
});

it("checks an accepted continuation again without repeating it", async () => {
  const pane = await start({
    handlers: { "sessions.providerReview.continue": () => ({ runId: "r", status: "started" }) },
  });
  vi.mocked(pane.sessions.reconcileMutation).mockResolvedValueOnce({
    status: "failed",
    error: "offline",
  });
  pane.review.open();
  await pane.review.acknowledge();
  expect(pane.review.view().error).toBeTruthy();
  await pane.review.refresh();
  expect(pane.review.view()).toMatchObject({ submitted: true, error: null });
  expect(attempts(pane)).toHaveLength(1);
});

it("keeps the key after a lost answer, and takes a new one after a failed run", async () => {
  let answer: () => unknown = () => {
    throw new Error("connection lost");
  };
  const pane = await start({
    handlers: { "sessions.providerReview.continue": () => answer() },
  });
  pane.review.open();
  await pane.review.acknowledge();
  expect(pane.review.view()).toMatchObject({ pending: false, error: "connection lost" });
  answer = () => ({ runId: "resumed", status: "started" });
  await pane.review.acknowledge();
  const [first, second] = attempts(pane);
  expect(second).toEqual(first);

  await pane.publish({
    lastRunId: "resumed",
    status: "failed",
    hasActiveRun: false,
    activeRunIds: [],
    lastRunError: "Sign-in failed.",
  });
  await vi.waitFor(() => expect(pane.review.view().error).toContain("Sign-in failed."));
  expect(pane.review.view().submitted).toBe(false);
  await pane.review.acknowledge();
  expect(attempts(pane)).toHaveLength(3);
  expect(attempts(pane)[2]).not.toEqual(first);
});

it("needs the permission to write and a review that allows it", async () => {
  const pane = await start({
    snapshot: { hello: gatewayHello(["sessions.providerReview.continue"], ["operator.read"]) },
  });
  expect(pane.review.view().canWrite).toBe(false);
  pane.review.open();
  await pane.review.acknowledge();
  await pane.publish({ providerReview: { ...review, canContinue: false } });
  await vi.waitFor(() =>
    expect(pane.review.view()).toMatchObject({ canContinue: false, open: false }),
  );
  expect(attempts(pane)).toEqual([]);
});

it("starts from the beginning on another connection", async () => {
  const answer = Promise.withResolvers<unknown>();
  const pane = await start({
    handlers: { "sessions.providerReview.continue": () => answer.promise },
  });
  pane.review.open();
  const running = pane.review.acknowledge();
  pane.disconnect();
  expect(pane.review.view().available).toBe(false);
  pane.reconnect();
  answer.resolve({ runId: "resumed", status: "started" });
  await running;
  expect(pane.review.view()).toMatchObject({ available: true, open: false, submitted: false });
});
