import type { ToolCard } from "@ui/lib/chat/chat-types.ts";
import type { DiffLine } from "@ui/lib/chat/tool-call-diff.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { inlineCommandPresentation } from "@ui/pages/chat/chat-inline-command-presentation.ts";
import { expect, it, onTestFinished, vi } from "vitest";
import { DiffBlock } from "./diff-block";
import { cardPart, mountCard, mountIn, mountTool, query, textOf } from "./testing/mount-card";
import { button, flush, settle, spokenText, waitFor } from "./testing/settle";

const change = (path: string, diff: string, type = "update") => ({ path, kind: { type }, diff });
const patchCard = (args: ToolCard["args"], extra: Partial<ToolCard>): ToolCard => ({
  id: "patch",
  name: "apply_patch",
  args,
  ...extra,
});
const canvasPreview = (viewId: string) => ({
  kind: "canvas" as const,
  surface: "assistant_message" as const,
  render: "url" as const,
  viewId,
  url: `/__openclaw__/canvas/documents/${viewId}/index.html`,
});
it.each(["image", "music", "video"])("labels an implicit %s generation call", async (kind) => {
  const container = await mountTool(
    `${kind}_generate`,
    { args: { prompt: "Private fixture prompt" }, live: true },
    { expanded: false, runActive: true },
  );
  expect(textOf(container, ".chat-tool-row__title")).toBe(`Generating ${kind}`);
});

it.each(["image", "music", "video"])(
  "distinguishes %s generation requests from generated media in direct and dispatched rows",
  async (kind) => {
    const name = `${kind}_generate`;
    const implicitArgs = { prompt: "Private fixture prompt" };
    const args = { ...implicitArgs, action: "generate" };
    const dispatchedArgs = { id: name, args: implicitArgs };
    const tool = { id: name, name, source: "openclaw" };
    const unit = kind === "music" ? "track" : kind;
    for (const [details, text, title] of [
      [
        { async: true, status: "started", taskId: "task-fixture" },
        `Background task started for ${kind} generation (task-fixture).`,
        `Requested ${kind} generation`,
      ],
      [
        { count: 1, attachments: [{ type: kind === "music" ? "audio" : kind, path: "/fixture" }] },
        `Generated 1 ${unit} with fixture/model.`,
        `Generated ${kind}`,
      ],
    ] as const) {
      const result = { content: [{ type: "text", text }] };
      const envelope = { tool, result: { ...result, details } };
      const outputText = JSON.stringify({ tool, result });
      for (const [toolName, card] of [
        [name, { args, details }],
        ["tool_call", { args: dispatchedArgs, details: envelope }],
        [name, { args, outputText: text }],
        ["tool_call", { args: dispatchedArgs, outputText }],
      ] as const) {
        const container = await mountTool(
          toolName,
          { ...card, completed: true },
          { expanded: false },
        );
        expect(textOf(container, ".chat-tool-row__title")).toBe(title);
      }
    }
  },
);

it("scans unnumbered diff lines once while rendering every row", () => {
  let numberReads = 0;
  const lines: DiffLine[] = Array.from({ length: 256 }, (_, index) => ({
    kind: "ctx",
    text: `line ${index}`,
    get lineNo() {
      numberReads += 1;
      return undefined;
    },
  }));
  const view = mountIn(DiffBlock, { lines: () => lines });
  flush();
  expect(view.container.querySelectorAll(".chat-diff__row")).toHaveLength(lines.length);
  expect(view.container.querySelector(".chat-diff__gutter")).toBeNull();
  expect(numberReads).toBeLessThanOrEqual(lines.length * 2);
});

it.each([
  [true, "Patch context did not match", undefined],
  [
    false,
    "Skipped to process an incoming message.",
    { status: "skipped", deniedReason: "steering" },
  ],
] as const)("prefers rejected edit output (%s)", async (isError, outputText, details) => {
  const container = await mountTool("edit", {
    args: { path: "src/a.ts", oldText: "before", newText: "after" },
    outputText,
    details,
    completed: true,
    isError,
  });

  const panel = query(container, '[role="tabpanel"]:not([hidden])');
  expect(panel?.getAttribute("aria-label")).toBe("Raw");
  expect(query(panel, "code")?.textContent).toBe(outputText);
  expect(query(container, ".chat-diff")).toBeNull();
});

function mountPatchSummary(id: string, args: ToolCard["args"]) {
  const onOpenWorkspaceFile = vi.fn();
  const onToggleExpanded = vi.fn();
  const mounted = mountCard(patchCard(args, { id, completed: true }), {
    expanded: false,
    onOpenWorkspaceFile,
    onToggleExpanded,
  });
  return { mounted, onOpenWorkspaceFile, onToggleExpanded };
}

it("labels a completed Codex file creation from its recorded operation", async () => {
  const { mounted, onOpenWorkspaceFile, onToggleExpanded } = mountPatchSummary("msg:patch:add", {
    changes: [change("src/new.ts", "export const created = true;\n", "add")],
  });
  const container = await mounted;

  expect(textOf(container, ".chat-tool-row__verb")).toBe("Created");
  expect(textOf(container, ".chat-tool-row__file-link")?.trim()).toBe("new.ts");
  query(container, ".chat-tool-row__file-link")?.click();
  expect(onOpenWorkspaceFile).toHaveBeenCalledWith({ path: "src/new.ts" });
  expect(onToggleExpanded).not.toHaveBeenCalled();

  const toggle = query(container, ".chat-tool-row__toggle")!;
  expect(toggle.tagName).toBe("BUTTON");
  expect(toggle.getAttribute("aria-label")).toBe("Created new.ts");
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  toggle.focus();
  expect(document.activeElement).toBe(toggle);
  toggle.click();
  expect(onToggleExpanded).toHaveBeenCalledWith("msg:patch:add");
  expect(onOpenWorkspaceFile).toHaveBeenCalledOnce();
});

it.each([
  ["*** Update File: src/a.ts\n@@\n-old\n+new\n*** Add File: src/b.ts\n+added", "2 files"],
  ["*** Update File: src/old.ts\n*** Move to: src/new.ts\n@@\n-old\n+new", "old.ts → new.ts"],
  ["*** Delete File: src/gone.ts", "gone.ts"],
])("keeps patch summaries non-navigable: %s", async (body, target) => {
  const { mounted, onOpenWorkspaceFile, onToggleExpanded } = mountPatchSummary(
    `msg:patch:${target}`,
    { patch: `*** Begin Patch\n${body}\n*** End Patch` },
  );
  const container = await mounted;

  expect(query(container, ".chat-tool-row--file")).toBeNull();
  expect(textOf(container, ".chat-tool-row__target")).toBe(target);
  query(container, ".chat-tool-msg-summary")?.click();
  expect(onToggleExpanded).toHaveBeenCalledOnce();
  expect(onOpenWorkspaceFile).not.toHaveBeenCalled();
});

it("renders edit and write rows from their result outcome", async () => {
  const mutations = [
    [
      "edit",
      { path: "/repo/src/a.ts", oldText: "old", newText: "new" },
      { running: "Editing", succeeded: "Edited", neutral: "Edit" },
    ],
    [
      "write",
      { path: "/repo/src/b.ts", content: "new file\n" },
      { running: "Writing", succeeded: "Wrote", neutral: "Write" },
    ],
  ] as const;
  const live = { live: true, liveDiffStat: { added: 12, removed: 3 } };
  const states = [
    [live, true, "running", "Attempted changes", true, false],
    [{ completed: true }, false, "succeeded", "File changes", true, false],
    [{ completed: true, isError: true }, false, "neutral", "Attempted changes", false, true],
    [{}, false, "neutral", "Attempted changes", false, false],
    [{ completed: true, outputText: "" }, false, "succeeded", "File changes", true, false],
  ] as const;
  for (const [name, args, verbs] of mutations) {
    for (const [card, runActive, verb, label, hasStat, failed] of states) {
      const container = await mountTool(name, { args, ...card }, { runActive });
      expect(textOf(container, ".chat-tool-row__verb")).toBe(verbs[verb]);
      expect(query(container, ".chat-diff")?.getAttribute("aria-label")).toBe(label);
      expect(query(container, ".chat-diffstat") !== null).toBe(hasStat);
      if (failed) {
        expect(textOf(container, ".chat-tool-card__outcome")).toBe("failed");
      }
      expect(query(container, ".chat-tool-msg-summary--error")).toBeNull();
    }
  }
});

it.each([false, true])("reports clipboard failure=%s when copying a patch", async (failed) => {
  const feedback = failed ? "Couldn’t copy. Try again." : "Copied";
  const writeText = failed
    ? vi.fn().mockRejectedValue(new DOMException("Clipboard access denied", "NotAllowedError"))
    : vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const container = document.body.appendChild(document.createElement("div"));
  const onOpenSidebar = vi.fn();
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  await mountCard(
    patchCard(
      {
        changes: [
          change(
            "src/patch.ts",
            "--- a/src/patch.ts\n+++ b/src/patch.ts\n@@ -1 +1 @@\n-old patch\n+new patch\n",
          ),
        ],
      },
      { id: "copy", completed: true },
    ),
    { onOpenSidebar },
    container,
  );
  const copyButton = query(container, '.chat-tool-card__actions button[aria-label="Copy"]');
  expect(copyButton).toBeInstanceOf(HTMLButtonElement);
  copyButton!.click();
  await vi.waitFor(() => expect(copyButton!.getAttribute("aria-label")).toBe(feedback));
  expect(writeText).toHaveBeenCalledWith(expect.stringContaining("new patch"));
  const status = copyButton!.parentElement?.querySelector<HTMLElement>('[role="status"]');
  expect(status).toMatchObject({ textContent: feedback, hidden: false });
  const sidebarButton = query(
    container,
    `.chat-tool-card__actions button[aria-label="${t("chat.toolCards.openDetails")}"]`,
  );
  expect(sidebarButton).toBeInstanceOf(HTMLButtonElement);
  sidebarButton!.click();
  expect(onOpenSidebar).toHaveBeenCalledOnce();
});

it("keeps read ranges visible and opens the unmodified file path", async () => {
  const args = { path: "/repo/src/a.ts", offset: 40, limit: 20 };
  const onOpenWorkspaceFile = vi.fn();
  const container = await mountCard(
    { id: "msg:read:range", name: "read", args, inputText: JSON.stringify(args) },
    { onOpenWorkspaceFile },
  );

  const pathButton = query(container, ".chat-tool-card__detail-link");
  expect(pathButton).toBeInstanceOf(HTMLButtonElement);
  pathButton!.click();
  expect(onOpenWorkspaceFile).toHaveBeenCalledWith({ path: args.path });
  expect(textOf(container, ".chat-tool-row__verb")).toBe("Read");
  const rows = Array.from(container.querySelectorAll(".chat-tool-kv__row"));
  expect(
    rows.map((row) => [textOf(row, ".chat-tool-kv__key"), textOf(row, ".chat-tool-kv__value")]),
  ).toEqual([
    ["offset:", "40"],
    ["limit:", "20"],
  ]);
});

it("marks expanded raw block-art output so QR whitespace uses block-art rendering", async () => {
  const blockArt = "  ▄▄▄▄▄▄▄  \n  █ ▄▄▄ █  \n  █▄▄▄▄▄█  ";
  const container = await mountTool("canvas_render", {
    outputText: blockArt,
    preview: canvasPreview("qr_preview"),
  });

  const rawToggle = query(container, ".chat-tool-card__raw-toggle");
  const rawBody = query(container, ".chat-tool-card__raw-body");
  expect(cardPart(container, "preview-frame")).toBeNull();
  expect(rawToggle?.getAttribute("aria-expanded")).toBe("false");
  expect(rawBody?.hidden).toBe(true);
  rawToggle!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  await waitFor(() => {
    expect(rawToggle?.getAttribute("aria-expanded")).toBe("true");
    expect(rawBody?.hidden).toBe(false);
  });

  const code = query(container, "code.markdown-block-art");
  expect(code?.textContent).toBe(blockArt);
});

it("opens assistant-surface canvas payloads in the sidebar when explicitly requested", async () => {
  const onOpenSidebar = vi.fn();
  const preview = canvasPreview("cv_sidebar");
  const { url } = preview;
  const container = await mountTool(
    "canvas_render",
    {
      outputText: JSON.stringify({
        kind: "canvas",
        view: { backend: "canvas", id: "cv_sidebar", url },
        presentation: { target: "assistant_message" },
      }),
      preview,
    },
    { onOpenSidebar },
  );

  const sidebarButton = query(container, ".chat-tool-card__actions button");
  expect(sidebarButton).toBeInstanceOf(HTMLButtonElement);
  sidebarButton!.click();

  expect(onOpenSidebar).toHaveBeenCalledWith(
    expect.objectContaining({
      kind: "canvas",
      docId: "cv_sidebar",
      entryUrl: url,
    }),
  );
});

it.each([
  { name: "write", args: { path: "/workspace/operation.json", content: "{}" } },
  { name: "progress_card", args: { markdown: "Preparing release" } },
  {
    name: "tool_call",
    args: { id: "web_search", args: { query: "OpenClaw release notes" } },
  },
])("shows skipped $name calls without claiming failure or success", async ({ name, args }) => {
  const container = document.createElement("div");
  const card: ToolCard = {
    id: "steering-skip",
    name,
    args,
    outputText: "Skipped to process an incoming message.",
    details: { status: "skipped", deniedReason: "steering" },
    isError: true,
    completed: true,
  };
  for (const expanded of [false, true]) {
    await mountCard(card, { expanded }, container);
    if (name === "tool_call") {
      expect(textOf(container, ".chat-tool-row__title")).toBe(
        "Search the web for “OpenClaw release notes”",
      );
    }
    expect(container.textContent?.toLowerCase()).toContain("skipped");
    expect(container.textContent).not.toMatch(/failed|Completed|updated|Tool error/);
    expect(query(container, ".chat-tool-card--error")).toBeNull();
  }
});

it("renders Tool Search like a direct call and retains the sidebar identity", async () => {
  const name = "web_search";
  const args = { query: "OpenClaw release notes", count: 5 };
  const input = { id: name, args };
  const card: ToolCard = {
    id: "search-release",
    callId: "search-release",
    name: "tool_call",
    args: input,
    inputText: JSON.stringify(input, null, 2),
    outputText: "Found the release notes.",
    completed: true,
  };
  const onOpenSidebar = vi.fn();
  for (const expanded of [false, true]) {
    const container = await mountCard(card, { expanded, onOpenSidebar });
    expect(textOf(container, ".chat-tool-row__title")).toBe(`Searched the web for “${args.query}”`);
    const direct = await mountCard(
      { ...card, name, args, inputText: JSON.stringify(args, null, 2) },
      { expanded, onOpenSidebar },
    );
    expect(textOf(container, ".chat-tool-msg-summary")).toBe(
      textOf(direct, ".chat-tool-msg-summary"),
    );
    expect(container.textContent).toBe(direct.textContent);
    expect(query(container, ".chat-tool-card")?.className).toBe(
      direct.querySelector(".chat-tool-card")?.className,
    );
    if (expanded) {
      expect(
        Array.from(container.querySelectorAll(".chat-tool-kv__row"), (row) => [
          textOf(row, ".chat-tool-kv__key"),
          textOf(row, ".chat-tool-kv__value"),
        ]),
      ).toEqual([
        ["query:", args.query],
        ["count:", "5"],
      ]);
      query(container, ".chat-tool-card__actions button")?.click();
      expect(onOpenSidebar.mock.calls[0]?.[0].card).toBe(card);
    }
  }
  expect([card.name, card.args]).toEqual(["tool_call", { id: name, args }]);
});

const incompleteSearch = { itemId: "search", kind: "tool", title: "Search", phase: "end" } as const;
it.each([
  ["blocked", { activity: { ...incompleteSearch, status: "blocked" } }, "Blocked", "Blocked"],
  ["unknown", { activity: incompleteSearch }, "Outcome unknown", "Outcome unknown"],
  ["unrecorded", {}, "No result recorded", "No result available."],
] as const)(
  "keeps a long %s web search and its outcome in separate slots",
  async (state, card, collapsed, expanded) => {
    const args = { query: "OpenClaw release notes · " + "history ".repeat(12).trim(), count: 5 };
    const call =
      state === "unknown"
        ? { name: "tool_call", args: { id: "web_search", args } }
        : { name: "web_search", args };
    const search = { id: "long-search", ...card, ...call, inputText: JSON.stringify(call.args) };
    const inlineCommands = await inlineCommandPresentation();
    const container = await mountCard(search, { expanded: false, inlineCommands });
    const row = query(container, ".chat-tool-row")!;
    const title = `Search the web for “${args.query}”`;
    const slot = ":scope > .chat-activity-group__outcome";
    expect.soft(textOf(row, ".chat-tool-row__title")).toBe(title);
    expect(row.querySelectorAll(slot)).toHaveLength(1);
    expect(textOf(row, slot)).toBe(collapsed);
    expect(row.textContent).toBe(title + collapsed);
    expect(query(row, ".chat-command-trail__status")).toBeNull();
    if (state === "unrecorded") {
      await mountCard(search, { expanded: false, inlineCommands, interrupted: true }, container);
      expect(textOf(row, ".chat-tool-row__title")).toBe(title);
      expect(textOf(row, slot)).toBe("interrupted");
      expect(row.textContent).toBe(title + "interrupted");
    }
    await mountCard(search, { expanded: true, inlineCommands }, container);
    expect(textOf(row, ".chat-tool-row__title")).toBe(title);
    expect(row.textContent).toBe(title);
    expect(textOf(container, ".chat-tool-card__outcome")).toBe(expanded);
    expect(textOf(container, ".chat-tool-kv__value")).toBe(args.query);

    const grep = { id: "inline-search", name: "grep", args: { pattern: "release" }, ...card };
    const inline = await mountCard(grep, { expanded: false, inlineCommands });
    expect(textOf(inline, ".chat-command-trail__status")).toBe(collapsed);
    expect(query(inline, ".chat-activity-group__outcome")).toBeNull();
    await mountCard(grep, { expanded: true, inlineCommands }, inline);
    expect(query(inline, ".chat-command-trail__status")).toBeNull();
    expect(textOf(inline, ".chat-tool-card__outcome")).toBe(expanded);
  },
);

it("bounds the literal web search title without changing the expanded query", async () => {
  const prefix = "with <b>{query}</b> ";
  const padding = "a".repeat(118 - prefix.length);
  const args = { query: `  with\n<b>{query}</b>\u202e${padding}🦞 more  ` };
  const container = await mountTool("web_search", { args, inputText: JSON.stringify(args) });
  const title = query(container, ".chat-tool-row__title");
  expect(title?.textContent).toBe(`Search the web for “${prefix}${padding}…”`);
  expect(title?.querySelector("b")).toBeNull();
  expect(textOf(container, ".chat-tool-kv__value")).toBe(args.query);
});

it("keeps command progress neutral across the row, expanded body, and sidebar until completion", async () => {
  const name = "exec";
  const container = document.createElement("div");
  const onOpenSidebar = vi.fn();
  const card: ToolCard = {
    id: "progress",
    name,
    args: { command: "diagnostic" },
    outputText: '{"error":"progress sample"}',
    live: true,
    completed: false,
  };
  const show = async () => await mountCard(card, { runActive: true, onOpenSidebar }, container);
  await show();
  expect(query(container, ".chat-tool-row--running")).not.toBeNull();
  expect(query(container, ".chat-tool-card--error")).toBeNull();
  expect(query(container, ".chat-tool-failure")).toBeNull();
  expect(cardPart(container, "outcome")).toMatchObject({ textContent: "Running" });
  expect(container.textContent).toContain(card.outputText);
  expect(textOf(container, ".chat-tool-row__cmd")).toBe("diagnostic");
  query(container, ".chat-tool-card__actions button")?.click();
  expect(onOpenSidebar).toHaveBeenCalledWith(
    expect.objectContaining({ kind: "tool-output", card }),
  );
  const sidebarCard = onOpenSidebar.mock.calls[0]?.[0].card;
  expect([sidebarCard.completed, sidebarCard.isError]).toEqual([false, undefined]);

  card.completed = true;
  card.isError = false;
  await show();
  expect(query(container, ".chat-tool-row--running")).toBeNull();
  expect(query(container, ".chat-tool-card--error")).toBeNull();
  expect(cardPart(container, "outcome")).toMatchObject({ textContent: "Completed" });
  card.isError = true;
  await show();
  expect(query(container, ".chat-tool-card--error")).not.toBeNull();
  expect(textOf(container, ".chat-tool-card__outcome")).toBe("failed");
});

it("keeps diagnostics inside expanded tool details", async () => {
  const diagnostic = "Cannot connect to the service";
  const output = JSON.stringify({ error: diagnostic });
  const outcome = "Exit code 1";

  const container = document.createElement("div");
  let expanded = false;
  const show = async () =>
    await mountTool(
      "exec",
      {
        id: "login-failure",
        isError: true,
        completed: true,
        args: { title: "Sign in to GitHub", command: "gh auth login" },
        outputText: output,
        exitCode: 1,
      },
      {
        messageKey: "login",
        expanded,
        onToggleExpanded: () => {
          expanded = !expanded;
          void show();
        },
      },
      container,
    );
  await show();
  expect(container.textContent).toContain("gh auth login");
  expect(container.textContent).not.toContain(diagnostic);
  expect(textOf(container, ".chat-tool-msg-summary")).toContain(outcome);
  expect(container.textContent).not.toContain(output);
  expect(container.textContent).not.toContain("Sign in to GitHub");
  expect(query(container, ".chat-tool-msg-body")).toBeNull();
  query(container, ".chat-tool-msg-summary")?.click();
  await settle();
  expect(textOf(container, ".chat-tool-msg-body")).toContain(output);
  expect(textOf(container, ".chat-tool-card__outcome")).toBe(outcome);
  query(container, ".chat-tool-msg-summary")?.click();
  await settle();
  expect(container.textContent).not.toContain(diagnostic);
});

it("renders a plain error detail when a failed tool has no output", async () => {
  const container = await mountTool("lookup", { isError: true });

  expect(cardPart(container, "status-badge")).toBeNull();
  expect(cardPart(container, "block-label")).toMatchObject({ textContent: "Tool error" });
  expect(cardPart(container, "block-content")).toMatchObject({
    textContent: "The tool failed without output.",
  });
});

it("previews live command output without inferring completion and retains detail disclosure", async () => {
  const container = document.createElement("div");
  const onToggleExpanded = vi.fn();
  const card: ToolCard = {
    id: "trail-command",
    name: "exec",
    args: { command: "npm test", title: "Run tests" },
    outputText: "first\nsecond\nthird\nfourth\nfifth",
    live: true,
    completed: false,
    outputTruncated: true,
  };
  const options = {
    inlineCommands: await inlineCommandPresentation(),
    expanded: false,
    runActive: true,
    onToggleExpanded,
  };
  await mountCard(card, options, container);
  await waitFor(() => {
    expect(textOf(container, ".chat-tool-row__cmd")).toBe("npm test");
    expect(textOf(container, ".chat-tool-row__prompt")).toBe("Running");
  });
  expect(textOf(container, ".chat-command-trail__preview pre")).toBe("third\nfourth\nfifth");
  expect(container.textContent).not.toContain("Earlier output omitted");
  expect(container.textContent).toContain("Captured output is truncated");
  query(container, ".chat-command-trail__more")!.click();
  expect(onToggleExpanded).toHaveBeenCalledWith("trail-command");

  await mountCard({ ...card, outputText: `${card.outputText}\nsixth` }, options, container);
  expect(textOf(container, ".chat-command-trail__preview pre")).toBe("fourth\nfifth\nsixth");

  await mountCard({ ...card, outputText: `prefix😀${"x".repeat(593)}latest` }, options, container);
  const longPreview = textOf(container, ".chat-command-trail__preview pre")!;
  expect(longPreview).toBe(`${"x".repeat(593)}latest`);

  await mountCard({ ...card, outputText: "\nshort output" }, options, container);
  expect(textOf(container, ".chat-command-trail__preview pre")).toBe("\nshort output");
  expect(container.textContent).toContain("Captured output is truncated");

  await mountCard({ ...card, completed: true, isError: true, exitCode: 2 }, options, container);
  expect(textOf(container, ".chat-tool-failure")).toBe("Exit code 2");
  expect(textOf(container, ".chat-command-trail__status")).not.toBe("Completed");
  await mountCard(
    { ...card, completed: true, isError: false },
    { ...options, expanded: true },
    container,
  );
  expect(query(container, ".chat-command-trail__preview")).toBeNull();
  expect(container.textContent).toContain("fifth");
  await mountCard(card, { ...options, inlineCommands: undefined }, container);
  expect(query(container, ".chat-command-trail__preview")).toBeNull();
});

it("opens the original execution receipt without repeating it in the expanded child", async () => {
  const execution: ToolCard = {
    id: "execution",
    name: "exec",
    args: { code: "return await exec({command: 'npm test'})" },
    outputText: "Original wrapper receipt",
    completed: true,
  };
  const onOpenSidebar = vi.fn();
  const card = { args: { command: "npm test" }, outputText: "Tests passed", completed: true };
  const container = await mountTool("exec", card, { executionCards: [execution], onOpenSidebar });
  expect(container.textContent).toContain("Tests passed");
  expect(container.textContent).not.toContain("Original wrapper receipt");
  button(container, "Execution details").click();
  expect(onOpenSidebar).toHaveBeenCalledWith(
    expect.objectContaining({ kind: "tool-output", card: execution }),
  );
});
