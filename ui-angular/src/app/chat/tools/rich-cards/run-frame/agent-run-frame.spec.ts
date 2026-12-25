import type { AgentRunFrameRenderItem } from "@ui/pages/chat/chat-agent-run-grouping.ts";
import type {
  StreamRunRenderItem,
  WorkGroupRenderItem,
} from "@ui/pages/chat/chat-turn-presentation.ts";
import { describe, expect, it, vi } from "vitest";
import type { TranscriptFrameOptions } from "../../../transcript/engine/transcript-props";
import { provideTestMessageViews } from "../testing/message-views";
import { mountView } from "../testing/mount-view";
import { byRole } from "../testing/roles";
import { continuationOf, frameOptions, messageGroup, runFrame } from "../testing/run-frames";
import { AgentRunFrame } from "./agent-run-frame";
import { prepareRunFrame } from "./prepare-run-frame";

const mount = (frame: AgentRunFrameRenderItem, options: TranscriptFrameOptions = frameOptions()) =>
  mountView(AgentRunFrame, { frame, options }, { providers: [provideTestMessageViews()] });
const bubbles = (host: HTMLElement) =>
  [...host.querySelectorAll<HTMLElement>(".chat-bubble")].map((bubble) => bubble.dataset["group"]);

const streamPart = (key: string, text: string) =>
  ({
    kind: "stream",
    key,
    text,
    thinking: "",
    startedAt: 2,
    isStreaming: true,
  }) as const;
const reading = { kind: "reading-indicator", key: "reading", startedAt: 1 } as const;
const streams = (...parts: StreamRunRenderItem["parts"]): StreamRunRenderItem => ({
  kind: "stream-run",
  key: "streams",
  parts,
});
const work = (groups: WorkGroupRenderItem["groups"]) =>
  ({ kind: "work-group", key: "work-1", groups, durationMs: 4_000 }) as const;

describe("The frame around a run", () => {
  it("shows only the state of a run that has said nothing", () => {
    const { host, set } = mount(runFrame([streams(reading)], { outcome: { kind: "active" } }));
    expect(host.querySelector(".chat-stream-group")?.textContent).toBe("1 parts");
    expect(host.querySelector(".chat-group")).toBeNull();

    set({
      frame: runFrame([streams(streamPart("s1", "The first words"), reading)], {
        outcome: { kind: "active" },
      }),
    });
    expect(host.querySelector(".chat-stream-group")).toBeNull();
    expect(host.querySelector<HTMLElement>(".chat-group")?.dataset["streaming"]).toBe("true");
    expect(host.querySelector('[data-part="s1"]')?.textContent).toBe("The first words");
  });

  it("keeps the text of a running reply in place and draws only the part that changed", () => {
    const dependencies = vi.fn((part: unknown) => [part]);
    const options = frameOptions({ partDependencies: dependencies });
    const first = streamPart("s1", "First");
    const second = streamPart("s2", "Second");
    const active = { outcome: { kind: "active" } } as const;
    const { host, set } = mount(runFrame([streams(first, second)], active), options);
    const elements = () => [...host.querySelectorAll(".chat-stream-part")];
    const [one, two] = elements();

    set({ frame: runFrame([streams(first, { ...second, text: "Second and more" })], active) });
    expect(elements()).toEqual([one, two]);
    expect(two!.textContent).toBe("Second and more");

    set({ frame: runFrame([streams({ ...second, text: "Second and more" })], active) });
    expect(elements()).toEqual([two]);
  });

  it("puts every part in its order under one header", () => {
    const answer = messageGroup("answer", { timestamp: 9_000 });
    const { host } = mount(
      runFrame(
        [
          messageGroup("opening"),
          { kind: "activity-run", key: "steps", groups: [messageGroup("a", { role: "tool" })] },
          work([messageGroup("hidden")]),
          answer,
        ] as AgentRunFrameRenderItem["parts"],
        { outcome: { kind: "completed", actionOwner: answer.messages[0]! } },
      ),
    );
    expect(host.querySelectorAll(".chat-group")).toHaveLength(1);
    const body = host.querySelector(".chat-agent-run-body")!;
    expect([...body.children].map((child) => child.localName)).toEqual([
      "app-test-message-group-content",
      "app-test-activity-group",
      "app-work-group-summary",
      "app-test-message-group-content",
    ]);
    expect(bubbles(host)).toEqual(["group:opening", "group:answer"]);
    const [opening] = host.querySelectorAll<HTMLElement>(".chat-bubble");
    expect(opening!.dataset["firstBubble"]).toBe("opening");
    expect(opening!.dataset["footerReactions"]).toBe("answer");
    expect(host.querySelector<HTMLElement>(".chat-group")?.dataset["actionOwner"]).toBe("answer");
    expect(host.querySelector(".chat-turn-recap")).toBeNull();
  });

  it("opens the work of a run and tells its owner", () => {
    const onToggleWork = vi.fn();
    const frame = runFrame([work([messageGroup("detail")])]);
    const { host, set } = mount(frame, frameOptions({ onToggleWork }));
    const toggle = byRole(host, "button");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(bubbles(host)).toEqual([]);
    toggle.click();
    expect(onToggleWork).toHaveBeenCalledExactlyOnceWith("work-1", false);

    set({
      options: frameOptions({
        onToggleWork,
        isWorkExpanded: () => true,
        partDependencies: (part) => [part, true],
      }),
    });
    expect(bubbles(host)).toEqual(["group:detail"]);
    expect(byRole(host, "button")).toBe(toggle);
    toggle.click();
    expect(onToggleWork).toHaveBeenLastCalledWith("work-1", true);
  });

  it("says that a run was interrupted", () => {
    const { host, set } = mount(
      runFrame([messageGroup("opening")], { outcome: { kind: "interrupted" } }),
    );
    expect(host.querySelector(".chat-turn-recap--continuation")?.getAttribute("role")).toBe(
      "status",
    );
    set({ frame: runFrame([messageGroup("opening")], { outcome: { kind: "failed" } }) });
    expect(host.querySelector(".chat-turn-recap--continuation")).toBeNull();
  });

  it("offers the sign-in to a server once, when the run is over", () => {
    const url = "https://calendar.example/authorize?state=1";
    const tool = messageGroup("tool", {
      role: "toolResult",
      toolCallId: "call-1",
      toolName: "calendar",
      content: [{ type: "text", text: "Sign in first" }],
      details: { mcpConnect: { serverName: "Calendar", authorizationUrl: url } },
    });
    const parts = [tool, { ...tool, key: "group:again" }];
    const { host, set } = mount(runFrame(parts, { outcome: { kind: "active" } }));
    expect(host.querySelector(`a[href="${url}"]`)).toBeNull();
    set({ frame: runFrame(parts) });
    expect(host.querySelectorAll(`a[href="${url}"]`)).toHaveLength(1);
    expect(host.textContent).toContain("Calendar");
    expect(host.textContent).toContain("calendar.example");
    expect(byRole(host, "link").getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("leaves the header and the footer to the first and the last piece of a long run", () => {
    const answer = messageGroup("answer");
    const source = runFrame([messageGroup("opening"), answer], {
      outcome: { kind: "completed", actionOwner: answer.messages[0]! },
    });
    const piece = (parts: AgentRunFrameRenderItem["parts"], first: boolean, last: boolean) =>
      runFrame(parts, {
        outcome: source.outcome,
        fragment: {
          source,
          first,
          last,
          firstAssistant: source.parts[0] as ReturnType<typeof messageGroup>,
          representative: undefined,
          firstBubbleKey: "opening",
          work: undefined,
        },
      });
    const { host, set } = mount(piece([source.parts[0]!], true, false));
    const shell = () => host.querySelector<HTMLElement>(".chat-group")!.dataset;
    expect(shell()).toMatchObject({ header: "true", footer: "false" });
    expect(shell()["actionOwner"]).toBeUndefined();
    expect(host.querySelector(".chat-agent-run-body")).toBeNull();
    expect(bubbles(host)).toEqual(["group:opening"]);

    set({ frame: piece([answer], false, true) });
    expect(shell()).toMatchObject({ header: "false", footer: "true", actionOwner: "answer" });
    expect(host.querySelector(".chat-agent-run-body")).not.toBeNull();
    expect(host.querySelector<HTMLElement>(".chat-bubble")?.dataset["firstBubble"]).toBe("opening");
  });
});

describe("What woke a run again", () => {
  const stopped = messageGroup("stopped", { timestamp: 1_000 });
  const resumed = (source: string, fields: Record<string, unknown> = {}) =>
    messageGroup("resumed", { timestamp: 43_000, ...continuationOf(source), ...fields });

  it("tells the source and the time above the part", () => {
    const { host } = mount(runFrame([stopped, resumed("subagent")]));
    const line = host.querySelector(".chat-continuation-activity")!;
    expect(line.getAttribute("data-source")).toBe("subagent");
    expect(line.textContent).toContain("42s");
    expect(
      line.compareDocumentPosition(host.querySelector('[data-group="group:resumed"]')!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).not.toBe(0);
  });

  it("leaves a finished command to the steps, unless tool calls are hidden", () => {
    const steps = {
      kind: "activity-run",
      key: "steps",
      groups: [resumed("exec")],
    } as unknown as AgentRunFrameRenderItem["parts"][number];
    const { host, set } = mount(runFrame([stopped, steps]));
    expect(host.querySelector(".chat-continuation-activity")).toBeNull();
    set({
      options: frameOptions({
        renderGroupOptions: () => ({ showReasoning: false, showToolCalls: false }),
      }),
    });
    expect(host.querySelector('.chat-continuation-activity[data-source="exec"]')).not.toBeNull();
  });

  it("needs two times in the right order", () => {
    const options = frameOptions();
    expect(prepareRunFrame(runFrame([stopped, resumed("exec")]), options).resumes.size).toBe(1);
    expect(prepareRunFrame(runFrame([resumed("exec")]), options).resumes.size).toBe(0);
    expect(
      prepareRunFrame(runFrame([stopped, resumed("exec", { timestamp: 500 })]), options).resumes
        .size,
    ).toBe(0);
    expect(prepareRunFrame(runFrame([stopped, resumed("elsewhere")]), options).resumes.size).toBe(
      0,
    );
  });
});
