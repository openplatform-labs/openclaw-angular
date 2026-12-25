import {
  computed,
  createEnvironmentInjector,
  effect,
  EnvironmentInjector,
  signal,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationContext, ApplicationGatewaySnapshot } from "@ui/app/context.ts";
import type { ExecApprovalRequest } from "@ui/app/exec-approval.ts";
import { createQuestionPromptState } from "@ui/app/question-prompt.ts";
import { isSessionSnoozed } from "@ui/lib/sessions/session-snooze.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { createSessionAttention, type SessionAttention } from "./session-attention";

// The first cases are those of ui/src/components/session-attention.test.tsx.

function store<T>(value: T) {
  const listeners = new Set<(value: T) => void>();
  return {
    value,
    subscribe(listener: (value: T) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    publish(patch: Partial<T>) {
      this.value = { ...this.value, ...patch };
      listeners.forEach((listener) => listener(this.value));
    },
  };
}

function setup(request = vi.fn().mockResolvedValue({ questions: [] })) {
  const gateway = store<Partial<ApplicationGatewaySnapshot>>({
    client: createTestGatewayClient(request),
    phase: "connected",
    hello: gatewayHelloForMethods([]),
  });
  const events = new Set<(event: { event: string; payload: unknown }) => void>();
  const overlays = store<{ approvalQueue: ExecApprovalRequest[] }>({ approvalQueue: [] });
  const agents = store({ agentsList: null });
  // SAFETY: attention reads only these stores.
  const context = {
    gateway: {
      get snapshot() {
        return gateway.value;
      },
      subscribe: gateway.subscribe,
      subscribeEvents(listener: (event: { event: string; payload: unknown }) => void) {
        events.add(listener);
        return () => events.delete(listener);
      },
    },
    overlays: {
      get snapshot() {
        return overlays.value;
      },
      subscribe: overlays.subscribe,
    },
    agents: {
      get state() {
        return agents.value;
      },
      subscribe: agents.subscribe,
    },
  } as unknown as ApplicationContext;
  const host = document.body.appendChild(document.createElement("section"));
  const presented = signal(true);
  const wakes = vi.fn();
  const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  let destroyed = false;
  const destroy = () => {
    if (!destroyed) {
      destroyed = true;
      injector.destroy();
    }
  };
  const attention = createSessionAttention({
    context,
    questions: createQuestionPromptState(() => {}),
    host,
    presented,
    onSnoozeWake: wakes,
    injector,
  });
  attention.connect();
  onTestFinished(() => {
    destroy();
    host.remove();
    vi.useRealTimers();
  });
  return {
    agents,
    attention,
    destroy,
    emit: (event: string, payload: unknown) =>
      events.forEach((listener) => listener({ event, payload })),
    gateway,
    injector,
    kind: (key = "agent:main:main") => attention.resolve()({ key }).kind,
    overlays,
    presented,
    wakes,
  };
}

it("refreshes questions only for a changed client and retires the Gateway subscription", async () => {
  const first = vi.fn().mockResolvedValue({ questions: [] });
  const second = vi.fn().mockResolvedValue({ questions: [] });
  const third = vi.fn().mockResolvedValue({ questions: [] });
  const { destroy, gateway } = setup(first);
  gateway.publish({ hello: gatewayHelloForMethods(["question.list"]) });
  await vi.waitFor(() => expect(first).toHaveBeenCalledOnce());
  gateway.publish({ lastError: "Synthetic unrelated notification" });
  expect(first).toHaveBeenCalledOnce();
  gateway.publish({ client: createTestGatewayClient(second), lastError: null });
  await vi.waitFor(() => expect(second).toHaveBeenCalledOnce());
  expect(first).toHaveBeenCalledOnce();
  destroy();
  gateway.publish({ client: createTestGatewayClient(third) });
  expect(third).not.toHaveBeenCalled();
});

function mountSnoozedSession(deadline: number) {
  vi.useFakeTimers();
  vi.setSystemTime(100);
  const fixture = setup();
  const row = signal({ snoozedUntil: deadline });
  const visible = computed(() => {
    fixture.attention.resolve();
    return !isSessionSnoozed(row(), Date.now());
  });
  effect(
    () => {
      fixture.attention.resolve();
      visible();
      fixture.attention.scheduleSessionSnoozeWake([row()]);
    },
    { injector: fixture.injector },
  );
  TestBed.tick();
  const advance = (milliseconds: number) => {
    vi.advanceTimersByTime(milliseconds);
    TestBed.tick();
  };
  return { ...fixture, advance, row, visible };
}

it.each([200, 2_147_483_847])("keeps the wake at %d armed across unrelated events", (deadline) => {
  const { advance, row, visible, wakes } = mountSnoozedSession(deadline);
  for (let index = 0; index < 24; index += 1) {
    row.update((value) => ({ ...value }));
    TestBed.tick();
  }
  if (deadline > 2_147_483_647) {
    advance(2_147_483_647);
    expect(visible()).toBe(false);
  }
  advance(100);
  expect(visible()).toBe(false);
  advance(1);
  expect(visible()).toBe(true);
  // A timer cannot wait longer than 2^31 ms, so a later deadline wakes on the way too.
  expect(wakes).toHaveBeenCalledTimes(deadline > 2_147_483_647 ? 2 : 1);
  expect(vi.getTimerCount()).toBe(0);
});

it("replaces the old deadline and retires pending work with its owner", () => {
  const { advance, destroy, row, visible, wakes } = mountSnoozedSession(200);
  row.set({ snoozedUntil: 300 });
  TestBed.tick();
  advance(101);
  expect(visible()).toBe(false);
  destroy();
  expect(vi.getTimerCount()).toBe(0);
  vi.advanceTimersByTime(200);
  expect(wakes).not.toHaveBeenCalled();
});

const approval: ExecApprovalRequest = {
  id: "approval-1",
  kind: "exec",
  request: { command: "ls", sessionKey: "agent:main:main" },
  createdAtMs: 1,
  expiresAtMs: Date.now() + 60_000,
} as ExecApprovalRequest;

it("shows an approval at its session and holds the last state while hidden", () => {
  const { attention, kind, overlays, presented } = setup();
  expect(kind()).toBe("none");
  const resolver = attention.resolve();
  overlays.publish({ approvalQueue: [approval] });
  expect(kind()).toBe("approval");
  expect(kind("agent:main:other")).toBe("none");
  expect(attention.resolve()).not.toBe(resolver);
  expect(attention.readResolver()).toBe(attention.resolve());

  presented.set(false);
  expect(kind()).toBe("approval");
  overlays.publish({ approvalQueue: [] });
  expect(kind()).toBe("approval");
  presented.set(true);
  expect(kind()).toBe("none");
});

it("keeps a question during a reconnect and forgets it on another client", async () => {
  const { emit, gateway, kind } = setup();
  gateway.publish({ hello: gatewayHelloForMethods(["question.list", "question.resolve"]) });
  emit("question.requested", {
    id: "question-1",
    sessionKey: "agent:main:main",
    createdAtMs: Date.now(),
    expiresAtMs: Date.now() + 60_000,
    status: "pending",
    questions: [
      {
        questionId: "q",
        header: "Continue",
        question: "Continue?",
        options: [{ label: "Yes" }, { label: "No" }],
        isOther: false,
        multiSelect: false,
      },
    ],
  });
  expect(kind()).toBe("question");
  gateway.publish({ phase: "reconnecting" });
  expect(kind()).toBe("question");
  gateway.publish({
    phase: "connected",
    client: createTestGatewayClient(vi.fn().mockResolvedValue({ questions: [] })),
  });
  expect(kind()).toBe("none");
});

it("ends an agent status at its deadline", () => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000);
  const { attention } = setup();
  const row = {
    key: "agent:main:main",
    agentStatus: { state: "blocked", note: "Waiting", expiresAt: 2_000, updatedAt: 900 },
  } as Parameters<SessionAttention["resolveSessionAgentStatus"]>[0] & { key: string };
  const active = computed(() => {
    attention.resolve();
    return attention.resolveSessionAgentStatus(row) !== undefined;
  });
  expect(active()).toBe(true);
  vi.advanceTimersByTime(999);
  expect(active()).toBe(true);
  vi.advanceTimersByTime(3);
  expect(active()).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});
