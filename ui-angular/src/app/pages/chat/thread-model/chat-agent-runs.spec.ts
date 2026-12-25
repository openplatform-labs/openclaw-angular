import { describe, expect, it } from "vitest";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { MessageGroup } from "@ui/lib/chat/chat-types.ts";
import {
  coalesceAgentRunFrames,
  type AgentRunFrameRenderItem,
} from "@ui/pages/chat/chat-agent-run-grouping.ts";
import {
  ownSessionLaunchCalls,
  resolveSpawnedSubagent,
} from "@ui/pages/chat/chat-spawned-subagent.ts";
import type {
  ActivityRunRenderItem,
  StreamRunRenderItem,
  WorkGroupRenderItem,
} from "@ui/pages/chat/chat-turn-presentation.ts";

const runId = "run-1";

function group(
  role: "assistant" | "tool" | "user",
  key: string,
  overrides: Record<string, unknown> = {},
): MessageGroup {
  const message = {
    role: role === "tool" ? "toolResult" : role,
    content: key,
    timestamp: 1,
    ...overrides,
  };
  return {
    kind: "group",
    key: `group:${key}`,
    role,
    visibleContent: "text",
    messages: [{ key, message, hasVisibleContent: true }],
    timestamp: 1,
    isStreaming: false,
    ...(role === "user" ? {} : { runId }),
  };
}

const boundary = group("user", "user:send-1", {
  __openclaw: { id: "user:send-1", idempotencyKey: "send-1:user" },
});

function frameAt(
  items: ReturnType<typeof coalesceAgentRunFrames>,
  index: number,
): AgentRunFrameRenderItem {
  const item = items[index];
  if (item?.kind !== "agent-run-frame") {
    throw new Error(`Expected a run frame, got ${item?.kind}`);
  }
  return item;
}

describe("run frames", () => {
  it("keep one key while streaming, using tools and after history replaces the live rows", () => {
    const boundaryId = "send:send-1";
    const part = { key: "stream:run-1", startedAt: 1, runId, boundaryId };
    const stream: StreamRunRenderItem = {
      kind: "stream-run",
      key: "stream-run:run-1",
      runId,
      boundaryId,
      parts: [{ kind: "stream", ...part, text: "Working on it.", isStreaming: true }],
    };
    const tool = group("tool", "tool:run-1");
    const activity: ActivityRunRenderItem = {
      kind: "activity-run",
      key: "activity:tool:run-1",
      groups: [tool],
    };
    const work: WorkGroupRenderItem = {
      kind: "work-group",
      key: "work:run-1",
      groups: [tool],
      durationMs: 1,
    };
    const final = group("assistant", "assistant:run-1");

    const streaming = frameAt(coalesceAgentRunFrames([boundary, stream]), 1);
    const tooling = frameAt(coalesceAgentRunFrames([boundary, stream, activity]), 1);
    const history = frameAt(coalesceAgentRunFrames([boundary, work, final]), 1);
    expect(tooling.key).toBe(streaming.key);
    expect(history.key).toBe(streaming.key);
    expect(tooling.parts.map(({ key }) => key)).toEqual([stream.key, activity.key]);
    expect(history.parts.map(({ key }) => key)).toEqual([work.key, final.key]);
  });

  it.each([
    [true, "active"],
    [false, "interrupted"],
  ])("report an aborted tool step (active: %s) as %s", (active, outcome) => {
    const work = group("assistant", "unfinished", { stopReason: "toolUse" });
    const frame = frameAt(
      coalesceAgentRunFrames([boundary, work, group("tool", "step")], {
        messages: [{ role: "assistant", content: "unfinished", stopReason: "toolUse", runId }],
        activeRunIds: active ? [runId] : [],
        session: { lastRunId: runId, abortedLastRun: true },
      }),
      1,
    );
    expect(frame.outcome.kind).toBe(outcome);
  });

  it("do not join across a message forwarded from another session", () => {
    const forwarded = group("assistant", "forwarded", {
      provenance: { kind: "inter_session", sourceTool: "sessions_send" },
    });
    const items = coalesceAgentRunFrames([
      boundary,
      group("assistant", "before"),
      forwarded,
      group("assistant", "after"),
    ]);
    expect(items[2]).toBe(forwarded);
    expect(frameAt(items, 1).key).not.toBe(frameAt(items, 3).key);
  });
});

describe("launched subagents", () => {
  const label = "Story writer";
  const launch = (callId: string, childSessionKey: string, args: object = {}) => ({
    id: callId,
    callId,
    name: "sessions_spawn",
    args: { label, task: "Write it.", ...args },
    completed: true,
    outputText: JSON.stringify({ status: "accepted", childSessionKey, runId: "child-run" }),
  });

  it("take their name from the launch and their session from the roster", () => {
    const key = "agent:main:subagent:story";
    const row: GatewaySessionRow = {
      key,
      kind: "direct",
      updatedAt: 1,
      status: "done",
      runtimeMs: 42_000,
    };
    expect(resolveSpawnedSubagent(launch("call", key), [])).toEqual({ label });
    expect(resolveSpawnedSubagent(launch("call", key), [row])).toEqual({
      label,
      session: { key, listed: true, running: false, runtimeMs: 42_000 },
    });
  });

  it("leave a launch that opened its own chat an ordinary operation", () => {
    const own = launch("own", "agent:main:dashboard:opened", { visible: true });
    const child = launch("child", "agent:main:subagent:story");
    expect(resolveSpawnedSubagent(own, [])).toBeNull();
    expect(ownSessionLaunchCalls([own, child])).toEqual(new Set(["own"]));
  });
});
