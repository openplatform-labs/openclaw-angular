import {
  ChangeDetectionStrategy,
  Component,
  CUSTOM_ELEMENTS_SCHEMA,
  input,
  signal,
} from "@angular/core";
import type { ToolCard } from "@ui/lib/chat/chat-types.ts";
import { prepareChatMessageRender } from "@ui/lib/chat/message-display.ts";
import type { ToolCardOutput } from "@ui/lib/chat/tool-cards.ts";
import { inlineCommandPresentation } from "@ui/pages/chat/chat-inline-command-presentation.ts";
import { chatRunPresentation } from "@ui/pages/chat/chat-run-presentation.ts";
import type { GroupedMessageOptions } from "@ui/pages/chat/components/chat-message-bubble-options.ts";
import {
  prepareGroupedMessage,
  type GroupedMessagePresentation,
} from "@ui/pages/chat/components/chat-message-bubble-presentation.ts";
import { buildToolStreamIdentity } from "@ui/pages/chat/tool-stream-identity.ts";
import { publishedToolMessage } from "@ui/pages/chat/tool-stream.test-helpers.ts";
import { expect, it, vi } from "vitest";
import { BubbleToolCards } from "./bubble-tool-cards";
import { ExpandedToolCardContent } from "./expanded-tool-card-content";
import { mountCard, mountIn, query, textOf } from "./testing/mount-card";
import { flush, settle, spokenText, waitFor } from "./testing/settle";
import { ChatToolCard } from "./tool-card";
import type { ToolCardOptions, ToolRenderOptions } from "./tool-card-types";

const outcomes = [
  [{ itemId: "search", kind: "tool", title: "Search", phase: "end", status: "blocked" }, "Blocked"],
  [{ itemId: "search", kind: "tool", title: "Search", phase: "end" }, "Outcome unknown"],
  [undefined, "No result recorded"],
] as const;
const webArgs = { query: "API docs" };
const webLabel = "web_searchSearchthewebfor“APIdocs”";
const rows = [
  ["web_search", webArgs, false, webLabel],
  ["tool_call", { id: "web_search", args: webArgs }, true, webLabel],
  ["grep", { pattern: "release" }, true, "grepSearchrelease"],
] as const;

it.each(rows)(
  "says the outcome once in the name of the %s disclosure",
  async (name, args, inline, label) => {
    const inlineCommands = inline ? await inlineCommandPresentation() : undefined;
    const container = document.createElement("div");
    for (const [activity, outcome] of outcomes) {
      await mountCard(
        { id: name, name, args, activity },
        { expanded: false, inlineCommands, interrupted: Boolean(activity) },
        container,
      );
      const row = query(container, "button.chat-tool-row");
      expect(row && spokenText(row)).toBe(label + outcome.replace(/\s/gu, ""));
      expect(row?.getAttribute("aria-expanded")).toBe("false");
      expect(query(container, ".chat-tool-row__toggle")).toBeNull();
      row?.focus();
      expect(document.activeElement).toBe(row);
    }
  },
);

it.each(rows)(
  "keeps one visible cause when an interrupted %s disclosure opens",
  async (name, args, inline, label) => {
    const onToggleExpanded = vi.fn();
    const inlineCommands = inline ? await inlineCommandPresentation() : undefined;
    const options = { interrupted: true, inlineCommands, onToggleExpanded };
    const card = { id: name, name, args };
    const container = await mountCard(card, { ...options, expanded: false });
    const row = query(container, "button.chat-tool-row");
    row?.focus();
    row?.click();
    expect(onToggleExpanded).toHaveBeenCalledWith(name);
    await mountCard(card, { ...options, expanded: true }, container);
    expect(row && spokenText(row)).toBe(`${label}interrupted`);
    expect(row?.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(row);
    expect(textOf(container, ".chat-tool-card__outcome")).toBe("No result available.");
  },
);

it("unwraps provider output in the compact trail without reformatting captured JSON", async () => {
  const text = '{"id":9007199254740993,"state":"before","state":"after"}';
  const outputText = JSON.stringify([
    { type: "input_text", text: "Script completed\nWall time 0.8 seconds\nOutput:\n" },
    {
      type: "input_text",
      text: JSON.stringify({ wall_time_seconds: 0.7, exit_code: 1, output: text }),
    },
  ]);
  const container = await mountCard(
    {
      id: "literal-preview",
      name: "exec",
      args: { input: "inspect()" },
      outputText,
      toolOutput: { source: "provider-response", modelInput: "unverified" },
      completed: true,
    },
    { inlineCommands: await inlineCommandPresentation(), runActive: true, expanded: false },
  );
  expect(textOf(container, ".chat-command-trail__preview pre")).toBe(`Exit code 1\n${text}`);
});

it("names the timed-out review and its reviewer in tool details", async () => {
  const rationale = "The automatic review did not finish before its deadline.";
  const container = await mountCard({
    id: "recorded-review",
    name: "exec",
    completed: true,
    details: {
      approvalReviews: [{ id: "review", label: "Guardian", status: "timed_out", rationale }],
    },
  });
  expect(textOf(container, ".chat-tool-review__label")).toBe("Review by Guardian timed out");
  expect(container.textContent).toContain(rationale);
});

it.each(["command", "generic"] as const)(
  "advances expanded %s output without enumerating static input again",
  async (kind) => {
    let reads = 0;
    const args = {
      ...(kind === "command" ? { command: "printf progress" } : {}),
      get extra() {
        reads += 1;
        return "Retain this input";
      },
    };
    const card: ToolCard = {
      id: "live-input",
      name: kind === "command" ? "exec" : "tool_call",
      args: kind === "command" ? args : { id: "inspect", args },
      inputText: JSON.stringify(args),
      outputText: "Original captured output",
      live: true,
      completed: false,
    };
    const onOpenSidebar = vi.fn();
    const output = signal<ToolCardOutput>({ outputText: "First output" });
    const options: ToolRenderOptions = { messageKey: "live-input", runActive: true, onOpenSidebar };
    const { container } = mountIn(ExpandedToolCardContent, {
      card: () => card,
      output,
      options: () => options,
    });
    await settle();
    expect(container.textContent).toContain("First output");
    expect(container.textContent).toContain("Retain this input");
    const before = reads;
    const values = query(container, ".chat-tool-kv");
    output.set({ outputText: "Latest output" });
    flush();
    expect(container.textContent).toContain("Latest output");
    expect(query(container, ".chat-tool-kv")).toBe(values);
    expect(reads).toBe(before);
    query(container, ".chat-tool-card__actions button")?.click();
    expect(onOpenSidebar).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: "tool-output",
        card: expect.objectContaining({
          id: card.id,
          name: card.name,
          args: card.args,
          outputText: "Latest output",
          completed: false,
        }),
      }),
    );
    output.set({ outputText: "" });
    flush();
    expect(container.textContent).not.toContain("Latest output");
    expect(reads).toBe(before);
    expect(container.textContent).toContain("Retain this input");
  },
);

it("measures the content of a disclosure again on pointer and focus", async () => {
  const container = document.createElement("div");
  const show = (id: string) =>
    mountCard(
      { id, name: "exec", args: { command: `${id} command` } },
      { expanded: false },
      container.appendChild(document.createElement("div")),
    );
  document.body.append(container);
  const parts = [await show("first"), await show("second")];
  const [first, second] = parts.map((part) => query(part, ".chat-tool-row"));
  let firstWidth = 80;
  for (const [row, width] of [
    [first, () => firstWidth],
    [second, () => 20],
  ] as const) {
    Object.defineProperties(query(row, ".chat-tool-disclosure__content")!, {
      scrollWidth: { get: width },
      clientWidth: { value: 50 },
    });
    row?.dispatchEvent(new Event("pointerenter"));
  }
  const overflows = (row: HTMLElement | null | undefined) =>
    row?.classList.contains("chat-tool-disclosure--overflowing");
  expect(overflows(first)).toBe(true);
  expect(overflows(second)).toBe(false);
  firstWidth = 20;
  first?.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  expect(overflows(first)).toBe(false);
  container.remove();
});

it("keeps the rows of a bubble while options and disclosures change", async () => {
  const inlineCommands = await inlineCommandPresentation();
  const initialToggle = vi.fn();
  const latestToggle = vi.fn();
  const options: GroupedMessageOptions & { showApprovalReviews: boolean } = {
    isStreaming: false,
    showReasoning: false,
    inlineCommands,
    runActive: true,
    showApprovalReviews: false,
    onToggleToolExpanded: initialToggle,
  };
  const prepared = prepareGroupedMessage(
    prepareChatMessageRender({
      role: "assistant",
      content: ["first", "second"].map((id) => ({
        type: "toolcall",
        id,
        name: "exec",
        arguments: { command: `printf ${id}` },
      })),
    }),
    "bubble-options",
    options,
  );
  prepared.toolCards = prepared.toolCards.map((card) => ({
    ...card,
    live: true,
    outputText: `${card.id} output`,
    details: { approvalReviews: [{ id: "review", label: "Reviewer", status: "timed_out" }] },
  }));
  const state = signal<GroupedMessagePresentation>(prepared);
  const { container } = mountIn(BubbleToolCards, { state });
  await settle();
  const all = (selector: string) => [...container.querySelectorAll<HTMLElement>(selector)];
  const rowElements = all(".chat-tool-row:not([aria-busy])");
  expect(rowElements.map((row) => textOf(row, ".chat-tool-row__cmd"))).toEqual([
    "printf first",
    "printf second",
  ]);
  expect(all(".chat-command-trail__preview")).toHaveLength(2);
  expect(all(".chat-tool-review__label").map((label) => label.textContent)).toEqual([
    "Review by Reviewer timed out",
    "Review by Reviewer timed out",
  ]);
  rowElements[0]?.click();
  expect(initialToggle).toHaveBeenLastCalledWith("bubble-options:toolcard:0", false);

  type ToolOptions = GroupedMessagePresentation["toolRenderOptions"];
  const replaceOptions = async (standalone: boolean, overrides: Partial<ToolOptions>) => {
    state.update((current) => ({
      ...current,
      isStandaloneToolMessage: standalone,
      toolRenderOptions: { ...current.toolRenderOptions, ...overrides },
    }));
    await settle();
  };
  await replaceOptions(true, {
    inlineCommands: undefined,
    runActive: false,
    onToggleToolExpanded: latestToggle,
  });
  expect(all(".chat-command-trail__preview")).toHaveLength(0);
  expect(all(".chat-tool-review, .chat-tool-row--running")).toHaveLength(0);
  rowElements[1]?.click();
  expect(latestToggle).toHaveBeenLastCalledWith("bubble-options:toolcard:1", false);

  await replaceOptions(false, { inlineCommands, runActive: true, isToolExpanded: () => true });
  expect(all(".chat-tool-term__out code")).toHaveLength(2);
  expect(all(".chat-tool-review, .chat-tool-row--running")).toHaveLength(4);
  expect(all(".chat-tool-row")).toEqual(rowElements);
  rowElements[0]?.click();
  expect(latestToggle).toHaveBeenLastCalledWith("bubble-options:toolcard:0", true);
});

const connected = vi.fn();
customElements.define(
  "openclaw-test-lazy-tool-child",
  class extends HTMLElement {
    connectedCallback(): void {
      connected();
    }
  },
);

@Component({
  imports: [ChatToolCard],
  template: `
    <openclaw-chat-tool-card
      [card]="card"
      [options]="options()"
      [children]="nested"
      [hasChildren]="hasChildren()"
    />
    <ng-template #nested>
      <openclaw-test-lazy-tool-child>Child</openclaw-test-lazy-tool-child>
    </ng-template>
  `,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ParentCard {
  readonly options = input.required<ToolCardOptions>();
  readonly hasChildren = input<boolean>();
  protected readonly card = { id: "parent", name: "exec", args: { command: "check" } };
}

it.each([undefined, true])(
  "connects nested calls only after their parent opens (hasChildren: %s)",
  async (hasChildren) => {
    connected.mockClear();
    const options = signal<ToolCardOptions>({
      messageKey: "parent-message",
      expanded: false,
      onToggleExpanded: vi.fn(),
    });
    const { container } = mountIn(ParentCard, { options, hasChildren: () => hasChildren });
    await settle();
    expect(connected).not.toHaveBeenCalled();
    options.update((current) => ({ ...current, expanded: true }));
    await settle();
    expect(connected).toHaveBeenCalledOnce();
    expect(textOf(container, ".chat-tool-children")).toContain("Child");
    expect(textOf(container, ".chat-tool-children summary")).toBe("Tool input");
  },
);

const args = { id: "web_search", args: { query: "OpenClaw release notes" } };
const liveCard: ToolCard = {
  id: "search-release",
  callId: "search-release",
  runId: "live-run",
  name: "tool_call",
  args,
  outputText: "Found the release notes.",
  live: true,
  completed: false,
};
const liveMessage = (output: string) =>
  publishedToolMessage({
    runId: "live-run",
    toolCallId: "search-release",
    name: liveCard.name,
    args,
    output,
    liveOutput: { text: "Rolling tail", omittedChars: 100 },
  });
const liveKeys = [buildToolStreamIdentity("live-run", "search-release")];

it.each([false, true])(
  "gives a plugin the raw identity with the live and then the final output (expanded: %s)",
  async (expanded) => {
    const source = chatRunPresentation({
      chatToolMessages: [liveMessage("Found the release notes.")],
    });
    const card = signal(liveCard);
    const { fixture } = mountIn(ChatToolCard, {
      card,
      options: () => ({
        messageKey: "raw-tool",
        expanded,
        onToggleExpanded: vi.fn(),
        toolMessageSource: source,
      }),
    });
    await settle();
    const props = () => fixture.componentInstance.surfaceProps();
    expect(props()).toMatchObject({
      toolName: "tool_call",
      toolCallId: "search-release",
      input: args,
      expanded,
      output: { text: "Found the release notes." },
    });
    source.publishToolMessages([liveMessage("Updated captured output.")], false, liveKeys);
    await waitFor(() =>
      expect(props().output).toMatchObject({ text: "Updated captured output.", completed: false }),
    );
    card.set({ ...liveCard, completed: true, outputText: "Final output." });
    flush();
    expect(props().output).toMatchObject({ text: "Final output.", completed: true });
    source.publishToolMessages([liveMessage("Stale output.")], false, liveKeys);
    await settle();
    expect(props().output).toMatchObject({ text: "Final output.", completed: true });
  },
);

it("keeps the output of a running call only while its card is open and shown", async () => {
  const release = vi.fn();
  const retainGroupedToolOutput = vi.fn(() => release);
  const source = chatRunPresentation({ chatToolMessages: [liveMessage("First")] });
  const base: ToolCardOptions = {
    messageKey: "retained",
    expanded: false,
    runActive: true,
    onToggleExpanded: vi.fn(),
    toolMessageSource: source,
    retainGroupedToolOutput,
  };
  const options = signal(base);
  const card = signal(liveCard);
  const { container, fixture } = mountIn(ChatToolCard, { card, options });
  await settle();
  expect(retainGroupedToolOutput).not.toHaveBeenCalled();
  options.set({ ...base, expanded: true });
  await settle();
  expect(retainGroupedToolOutput).toHaveBeenCalledOnce();
  expect(textOf(container, ".chat-tool-msg-body")).toContain("First");

  options.set({ ...base, expanded: true, presented: false });
  await settle();
  expect(release).toHaveBeenCalledOnce();
  source.publishToolMessages([liveMessage("Hidden update")], false, liveKeys);
  await settle();
  expect(fixture.componentInstance.surfaceProps().output).toMatchObject({ text: "First" });

  options.set({ ...base, expanded: true });
  await settle();
  expect(retainGroupedToolOutput).toHaveBeenCalledTimes(2);
  expect(fixture.componentInstance.surfaceProps().output).toMatchObject({ text: "Hidden update" });
  card.set({ ...liveCard, completed: true });
  await settle();
  expect(release).toHaveBeenCalledTimes(2);
  fixture.destroy();
  expect(release).toHaveBeenCalledTimes(2);
});
