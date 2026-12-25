import { signal } from "@angular/core";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import type { ToolCard } from "@ui/lib/chat/chat-types.ts";
import { formatToolOutput } from "@ui/lib/chat/tool-output.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import type {
  SidebarFullMessageLoader,
  ToolOutputSidebarContent,
} from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mountIn } from "./testing/mount-card";
import { button, flush, waitFor } from "./testing/settle";
import { ChatToolOutput } from "./tool-output-view";

const contentText = (...texts: string[]) =>
  JSON.stringify(
    texts.map((text) => ({ type: "input_text", text })),
    null,
    2,
  );
const toolOutput = { source: "provider-response", modelInput: "unverified" } as const;
const execution = (output: string, fields: Record<string, unknown> = {}) =>
  contentText(
    JSON.stringify({ output, chunk_id: "chunk", wall_time_seconds: 0.7, exit_code: 0, ...fields }),
  );
const truncationMarker =
  "...(OpenClaw truncated Codex native tool output: original 20000 chars, showing 10000; rerun with narrower args.)";

function outputCard(overrides: Partial<ToolCard> = {}): ToolCard {
  return {
    id: "b",
    callId: "b",
    resultMessageId: "result-b",
    name: "exec",
    args: { input: "text(await tools.exec_command({cmd: 'check-service'}));" },
    outputText: "preview",
    toolOutput,
    completed: true,
    ...overrides,
  };
}

function mount(card: ToolCard, load: SidebarFullMessageLoader) {
  const content = signal<ToolOutputSidebarContent>({
    kind: "tool-output",
    card,
    sessionKey: "global",
    agentId: "work",
  });
  const loadFullMessage = signal(load);
  const connectionEpoch = signal<number | undefined>(undefined);
  const { container } = mountIn(ChatToolOutput, { content, loadFullMessage, connectionEpoch });
  flush();
  return { container, content, loadFullMessage, connectionEpoch };
}

function result(text: string) {
  return {
    ok: true,
    message: {
      role: "assistant",
      __openclaw: { id: "result-b" },
      content: [
        { type: "toolResult", id: "a", name: "exec", text: "wrong sibling" },
        {
          type: "toolResult",
          id: "b",
          name: "exec",
          text,
          __openclaw: { toolOutput },
        },
      ],
    },
  };
}

const textOf = (root: ParentNode) => root.querySelector(".chat-tool-output__text")?.textContent;
const busy = (root: ParentNode) => root.querySelector("[aria-busy]")?.getAttribute("aria-busy");
const actions = (root: ParentNode) => root.querySelector(".chat-tool-output__actions");
const expectText = (root: ParentNode, text: string) =>
  waitFor(() => expect(textOf(root)).toBe(text));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("tool output inspection", () => {
  it.each([
    { name: "lookup", args: { query: "input_text" } },
    { name: "exec", args: { code: "return result" } },
    { name: "exec", args: undefined },
  ])("keeps non-native content literal: %o", (overrides) => {
    const outputText = contentText("literal value");
    expect(formatToolOutput(outputCard({ ...overrides, outputText }))).toBe(outputText);
  });

  it.each([
    ['[{"type":"input_text","text":"partial'],
    ['[{"type":"input_text","text":"caption"},{"type":"input_image","omitted":true}]'],
    ['{"output":"data","state":"before","state":"after"}'],
  ])("does not unwrap non-text envelopes: %s", (outputText) => {
    expect(formatToolOutput(outputCard({ outputText }))).toBe(outputText);
  });

  it.each([{ session_id: 321, exit_code: undefined }, { extra: "keep this field" }])(
    "retains nonterminal or extended execution fields: %o",
    (fields) => {
      const shown = formatToolOutput(outputCard({ outputText: execution("done", fields) }))!;
      expect(JSON.parse(shown)).toEqual({
        output: "done",
        chunk_id: "chunk",
        wall_time_seconds: 0.7,
        exit_code: 0,
        ...fields,
      });
    },
  );

  it("formats native JSON without changing number lexemes or duplicate members", () => {
    const output =
      '{"id":9007199254740993,"overflow":1e400,"zero":-0,"state":"before","state":"after"}';
    const shown = formatToolOutput(outputCard({ outputText: execution(output) }))!;
    expect(shown).toBe(
      '{\n  "id": 9007199254740993,\n  "overflow": 1e400,\n  "zero": -0,\n  "state": "before",\n  "state": "after"\n}',
    );
  });

  it("only draws raw details while expanded", async () => {
    const output =
      "<script>danger()</script>\n**literal**\n" +
      Array.from({ length: 5_000 }, (_, index) => `terminal output line ${index}`).join("\n");
    const raw = contentText(
      "Script completed\nWall time 0.8 seconds\nOutput:\n",
      JSON.stringify({ wall_time_seconds: 0.7, exit_code: 1, output }),
    );
    const panel = mount(
      outputCard(),
      vi.fn<SidebarFullMessageLoader>().mockResolvedValue(result(raw)),
    );
    await expectText(panel.container, `Exit code 1\n${output}`);
    expect(panel.container.querySelector("script, strong")).toBeNull();
    const rawBody = panel.container.querySelector<HTMLElement>(".chat-tool-card__raw-body")!;
    expect(rawBody.hidden).toBe(true);
    expect(rawBody.querySelector("code")).toBeNull();
    button(panel.container, t("chat.toolCards.rawDetails")).click();
    await waitFor(() => expect(rawBody.hidden).toBe(false));
    expect(rawBody.querySelector("code")?.textContent).toBe(raw);
    button(panel.container, t("chat.toolCards.rawDetails")).click();
    await waitFor(() => expect(rawBody.hidden).toBe(true));
    expect(rawBody.querySelector("code")).toBeNull();
    vi.spyOn(URL, "createObjectURL").mockImplementation(() => {
      throw new Error("Download unavailable");
    });
    button(panel.container, t("chat.toolCards.downloadOutput")).click();
    await waitFor(() =>
      expect(panel.container.querySelector('[role="alert"]')?.textContent).toBe(
        t("chat.toolCards.outputDownloadFailed"),
      ),
    );
    expect(textOf(panel.container)).toBe(`Exit code 1\n${output}`);
    const copy = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText: copy } });
    button(panel.container, t("chat.toolCards.copyOutput")).click();
    expect(copy).toHaveBeenCalledWith(raw);
  });

  it.each([
    { name: "inline output", length: 600_000, outputTruncated: false, maxChars: 2_000_000 },
    { name: "referenced output", length: 5_000_000, outputTruncated: true, maxChars: 8_000_000 },
  ])(
    "retrieves and exports exact $name beyond the detail and Markdown caps",
    async ({ length, outputTruncated, maxChars }) => {
      const text =
        "  \r\n" + "x".repeat(length) + "\r\n\x60\x60\x60\n<strong>literal</strong> 🦞 TAIL\r\n";
      const pending = createDeferred();
      const request = vi.fn<SidebarFullMessageLoader>(async () => {
        await pending.promise;
        return result(text);
      });
      const panel = mount(outputCard({ outputTruncated }), request);
      try {
        flush();
        expect(busy(panel.container)).toBe("true");
        expect(actions(panel.container)).toBeNull();
      } finally {
        pending.resolve();
      }
      await expectText(panel.container, text);
      expect(request).toHaveBeenCalledWith({
        sessionKey: "global",
        agentId: "work",
        messageId: "result-b",
        maxChars,
      });

      vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:output-fixture");
      const revoke = vi.spyOn(URL, "revokeObjectURL").mockReturnValue(undefined);
      vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
      button(panel.container, t("chat.toolCards.downloadOutput")).click();
      expect(revoke).toHaveBeenCalledWith("blob:output-fixture");
    },
  );

  it("keeps Download available when the same chat refreshes", async () => {
    const load = (): SidebarFullMessageLoader => async () => ({
      ok: false,
      unavailableReason: "oversized",
    });
    const panel = mount(outputCard({ outputTruncated: true }), load());
    await waitFor(() => expect(busy(panel.container)).toBe("false"));
    panel.loadFullMessage.set(load());
    await waitFor(() => expect(busy(panel.container)).toBe("false"));
    button(panel.container, t("chat.toolCards.downloadOutput"));
  });

  it.each(["legacy capture", "recorded capture", "oversized"] as const)(
    "keeps available output when full output is unavailable: %s",
    async (reason) => {
      const load = vi.fn<SidebarFullMessageLoader>();
      const retrieved = reason === "oversized";
      if (retrieved) {
        load.mockResolvedValue({ ok: false, unavailableReason: reason });
      }
      const card = retrieved
        ? outputCard()
        : outputCard({
            toolOutput:
              reason === "legacy capture"
                ? undefined
                : {
                    source: "execution",
                    modelInput: "unverified",
                    captureTruncated: true,
                  },
            outputText: `prefix\n${truncationMarker}`,
          });
      const panel = mount(card, load);
      await waitFor(() =>
        expect(panel.container.textContent).toContain(t("chat.toolCards.fullOutputUnavailable")),
      );
      if (!retrieved) {
        expect(load).not.toHaveBeenCalled();
      }
      expect(textOf(panel.container)).toBe(card.outputText);
    },
  );

  it("fetches a recorded preview before interpreting a truncation suffix", async () => {
    const marker = `literal\n${truncationMarker}`;
    const load = vi.fn<SidebarFullMessageLoader>().mockResolvedValue(result(marker));
    const panel = mount(
      outputCard({
        outputText: marker,
        outputTruncated: true,
        toolOutput: { source: "execution", modelInput: "unverified" },
      }),
      load,
    );
    await waitFor(() => expect(load).toHaveBeenCalledOnce());
    await waitFor(() =>
      expect(panel.container.getAttribute("aria-busy") ?? busy(panel.container)).toBe("false"),
    );
    expect(panel.container.textContent).not.toContain(t("chat.toolCards.fullOutputUnavailable"));
    expect(textOf(panel.container)).toBe(marker);
  });

  it.each(["selection", "connection"])(
    "ignores old full-output responses after a new %s",
    async (change) => {
      const pending = createDeferred<ReturnType<typeof result>>();
      const load = vi
        .fn<SidebarFullMessageLoader>()
        .mockImplementationOnce(() => pending.promise)
        .mockResolvedValueOnce(result("new selection"));
      const panel = mount(outputCard(), load);
      await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
      if (change === "selection") {
        panel.content.set({
          kind: "tool-output",
          card: outputCard(),
          sessionKey: "agent:other:main",
          agentId: "other",
        });
      } else {
        panel.connectionEpoch.set(2);
      }
      await waitFor(() => expect(textOf(panel.container)).toBe("new selection"));
      pending.resolve(result("stale response"));
      await Promise.resolve();
      flush();
      expect(textOf(panel.container)).toBe("new selection");
    },
  );

  it("keeps the preview visible while retrying a failed full-output read", async () => {
    const retried = createDeferred<ReturnType<typeof result>>();
    const load = vi
      .fn<SidebarFullMessageLoader>()
      .mockRejectedValueOnce(new Error("Read failed"))
      .mockImplementationOnce(() => retried.promise);
    const panel = mount(outputCard(), load);
    await waitFor(() =>
      expect(panel.container.querySelector('[role="alert"]')?.textContent).toContain(
        t("chat.toolCards.outputLoadFailed"),
      ),
    );

    button(panel.container, t("common.retry")).click();
    await waitFor(() => expect(busy(panel.container)).toBe("true"));
    expect(panel.container.querySelector('[role="alert"]')).toBeNull();
    expect(textOf(panel.container)).toBe("preview");
    expect(actions(panel.container)).toBeNull();

    retried.resolve(result("complete output"));
    await expectText(panel.container, "complete output");
    expect(busy(panel.container)).toBe("false");
    expect(actions(panel.container)).not.toBeNull();
  });
});
