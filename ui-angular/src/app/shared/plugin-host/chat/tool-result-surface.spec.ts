import type {
  ControlUiSurfaceProps,
  ControlUiViewContext,
} from "@openclaw-src/plugin-sdk/control-ui.ts";
import type { ToolCard } from "@ui/lib/chat/chat-types.ts";
import { chatRunPresentation } from "@ui/pages/chat/chat-run-presentation.ts";
import { buildToolStreamIdentity } from "@ui/pages/chat/tool-stream-identity.ts";
import { publishedToolMessage } from "@ui/pages/chat/tool-stream.test-helpers.ts";
import {
  createInertViewHost,
  createViewRuntime,
} from "@ui/plugins/control-ui-view.test-support.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { flush, settle, waitFor } from "../../../chat/tools/cards/testing/settle";
import { ChatToolCard } from "../../../chat/tools/cards/tool-card";
import type { ToolCardOptions } from "../../../chat/tools/cards/tool-card-types";
import { mountView } from "../../../chat/tools/rich-cards/testing/mount-view";
import { provideContext } from "../testing/plugin-host";

type Context = ControlUiViewContext<ControlUiSurfaceProps["tool-result"]>;

const args = { id: "web_search", args: { query: "OpenClaw release notes" } };
const card: ToolCard = {
  id: "search-release",
  callId: "search-release",
  runId: "plugin-run",
  name: "tool_call",
  args,
  outputText: "Found the release notes.",
  live: true,
  completed: false,
};
const keys = [buildToolStreamIdentity("plugin-run", "search-release")];
const message = (output: string) =>
  publishedToolMessage({
    runId: "plugin-run",
    toolCallId: "search-release",
    name: card.name,
    args,
    output,
    liveOutput: { text: "Rolling tail", omittedChars: 100 },
  });

afterEach(() => document.body.replaceChildren());

function mountResult(options: Partial<ToolCardOptions> = {}) {
  const received: Context[] = [];
  const dispose = vi.fn();
  const runtime = createViewRuntime();
  const registration = {
    key: "fixture/raw-tool",
    pluginId: "fixture",
    signal: new AbortController().signal,
    host: createInertViewHost(new AbortController().signal),
    value: {
      id: "raw-tool",
      label: "Raw tool",
      surface: "tool-result",
      mount(container: HTMLElement, view: Context) {
        received.push(view);
        container.textContent = "Raw tool replacement";
        return { update: (next: Context) => void received.push(next), dispose };
      },
    },
  };
  Object.assign(runtime.context.plugins, {
    selectedReplacement: (surface: string) =>
      surface === "tool-result" ? registration : undefined,
  });
  provideContext(runtime.context);
  const source = chatRunPresentation({ chatToolMessages: [message(card.outputText!)] });
  const view = mountView(ChatToolCard, {
    card,
    options: {
      messageKey: "raw-tool",
      expanded: false,
      onToggleExpanded: vi.fn(),
      toolMessageSource: source,
      ...options,
    },
  });
  const props = () => received.at(-1)?.props;
  return { ...view, ...runtime, received, dispose, source, props };
}

describe("a tool result that a plugin draws", () => {
  it.each([false, true])(
    "gets the raw identity with the live and then the final output (expanded: %s)",
    async (expanded) => {
      const { host, set, source, props, received, reportError } = mountResult({ expanded });
      await waitFor(() => expect(host.textContent).toBe("Raw tool replacement"));
      expect(received).toHaveLength(1);
      const identity = { toolName: "tool_call", toolCallId: "search-release", input: args };
      expect(props()).toMatchObject({
        ...identity,
        expanded,
        output: { text: "Found the release notes." },
      });
      source.publishToolMessages([message("Updated captured output.")], false, keys);
      await waitFor(() =>
        expect(props()).toMatchObject({
          ...identity,
          output: { text: "Updated captured output.", completed: false },
        }),
      );
      set({ card: { ...card, completed: true, outputText: "Final output." } });
      await waitFor(() =>
        expect(props()?.output).toMatchObject({ text: "Final output.", completed: true }),
      );
      source.publishToolMessages([message("Stale output.")], false, keys);
      await settle();
      expect(props()?.output).toMatchObject({ text: "Final output.", completed: true });
      expect(reportError).not.toHaveBeenCalled();
    },
  );

  it("stays with us where the person may not read media, and ends with the card", async () => {
    const { host, set, received, dispose, unmount } = mountResult({ mediaReadAllowed: false });
    await settle();
    flush();
    expect(received).toHaveLength(0);
    expect(host.querySelector(".chat-tool-msg-collapse")).not.toBeNull();
    set({ options: { messageKey: "raw-tool", expanded: false, onToggleExpanded: vi.fn() } });
    await waitFor(() => expect(host.textContent).toBe("Raw tool replacement"));
    expect(host.querySelector(".chat-tool-msg-collapse")).toBeNull();
    unmount();
    expect(dispose).toHaveBeenCalledOnce();
  });
});
