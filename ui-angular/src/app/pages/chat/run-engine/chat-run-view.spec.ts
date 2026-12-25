import { computed, effect } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { handleChatGatewayEvent, type ChatEventPayload } from "@ui/pages/chat/chat-gateway.ts";
import { chatRunPresentation } from "@ui/pages/chat/chat-run-presentation.ts";
import { handleAgentEvent } from "@ui/pages/chat/tool-stream.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { createChatRunView, trackChatRunFields } from "./chat-run-view";
import { createRunHost } from "./testing/chat-run-host";

function setup() {
  const { host } = createRunHost(null);
  const injector = createPageInjector();
  const view = injector.runInContext(() => {
    trackChatRunFields(host);
    return createChatRunView(host);
  });
  const text = (state: ChatEventPayload["state"], value: string) =>
    handleChatGatewayEvent(host, {
      sessionKey: host.sessionKey,
      runId: "run",
      state,
      message: { role: "assistant", content: [{ type: "text", text: value }] },
    });
  const tool = (seq: number, toolCallId: string, phase: string, more: object = {}) =>
    handleAgentEvent(host, {
      runId: "run",
      sessionKey: host.sessionKey,
      seq,
      ts: seq,
      stream: "tool",
      data: { toolCallId, name: "exec", phase, ...more },
    });
  const count = (read: () => unknown) => {
    let runs = 0;
    injector.runInContext(() =>
      effect(() => {
        read();
        runs += 1;
      }),
    );
    TestBed.tick();
    runs = 0;
    return () => {
      TestBed.tick();
      const seen = runs;
      runs = 0;
      return seen;
    };
  };
  return { host, injector, view, text, tool, count };
}

afterEach(() => vi.useRealTimers());

describe("chat run view", () => {
  it("streams text without touching the rest of the run", () => {
    const { host, view, text, count } = setup();
    text("delta", "Hello");
    const all = count(view.run);
    const nonText = count(view.nonText);
    const stream = count(view.stream);

    text("delta", "Hello there");
    expect([all(), nonText(), stream()]).toEqual([1, 0, 1]);
    expect(view.stream()).toBe("Hello there");
    expect(view.run().chatRunId).toBe("run");

    text("final", "Hello there.");
    expect(nonText()).toBe(1);
    expect(stream()).toBe(1);
    expect(view.stream()).toBeNull();
    expect(view.nonText().chatRunId).toBeNull();
    expect(view.nonText().chatMessages).toHaveLength(1);
    expect(host.chatMessages).toEqual(view.run().chatMessages);
  });

  it("updates only the tool message that made progress", () => {
    vi.useFakeTimers();
    const { view, tool, count, injector } = setup();
    tool(1, "a", "start");
    tool(2, "b", "start");
    vi.advanceTimersByTime(1_000);
    const [a, b] = injector.runInContext(() => [
      view.toolMessage("run", "a"),
      view.toolMessage("run", "b"),
    ]);
    const counts = [count(view.nonText), count(a!), count(b!)];

    tool(3, "a", "update", { partialResult: "half" });
    vi.advanceTimersByTime(1_000);
    expect(counts.map((read) => read())).toEqual([0, 1, 0]);
    expect(JSON.stringify(a!())).toContain("half");
  });

  it("tracks run fields read from the pane state", () => {
    const { host, injector, text } = setup();
    const label = injector.runInContext(() =>
      computed(() => `${host.chatRunId}:${host.chatStream}`),
    );
    expect(label()).toBe("null:null");
    text("delta", "Hi");
    expect(label()).toBe("run:Hi");
    text("delta", "Hi you");
    expect(label()).toBe("run:Hi you");
  });

  it("releases its subscriptions with the pane and with a tool row", () => {
    const { host, injector, view } = setup();
    const row = createPageInjector();
    const release = vi.fn();
    const subscribe = vi
      .spyOn(chatRunPresentation(host), "subscribeToolMessage")
      .mockReturnValue(release);
    row.runInContext(() => view.toolMessage("run", "a"));
    expect(subscribe).toHaveBeenCalledOnce();
    row.destroy();
    expect(release).toHaveBeenCalledOnce();

    injector.destroy();
    host.chatStream = "late";
    expect(view.stream()).toBeNull();
    expect(host.chatStream).toBe("late");
  });
});
