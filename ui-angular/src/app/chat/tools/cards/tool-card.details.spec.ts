import type { SidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { describe, expect, it, vi } from "vitest";
import { mountCard } from "./testing/mount-card";

describe("tool-card source fidelity", () => {
  it("keeps image paths in details without naming them in the tool row", async () => {
    const path = "/Users/alice/Pictures/base.png";
    const container = document.createElement("div");
    await mountCard(
      {
        id: "msg:image",
        name: "view_image",
        args: { path },
        inputText: JSON.stringify({ path }),
      },
      { messageKey: "test-message", expanded: true, onToggleExpanded: vi.fn() },
      container,
    );

    expect(container.querySelector("[role=img]")?.ariaLabel).toBe("view_image");
    expect(container.querySelector(".chat-tool-row")?.textContent).toBe("View image");
    expect(container.querySelector(".chat-tool-msg-body")?.textContent).toContain(path);
  });

  const publicUrl = "https://x.com/EliXPampa/status/2097727549400871286";
  const secret = "Ab9Q".repeat(10);
  const numericSlashSecret = "1234/" + "Ab9Q".repeat(8) + "Ab9";

  it.each([
    ["long URL hostname", `https://${secret}.example.test`],
    ["numeric URL port", `https://example.test:8080/path-${secret}`],
    [
      "base64 payload with key-shaped suffix",
      `data:application/octet-stream;base64,AAAA/${secret}@`,
    ],
    ["URL fragment", `https://example.test/#${secret}`],
    ["adjacent Markdown label", `https://example.test/[${secret}](target)`],
    ["at-sign beyond query cutoff", `https://example.test/path-${secret}?foo=@`],
    ["path ending in a version", `https://example.test/${secret}@latest`],
    ["compact URLs after a query", JSON.stringify([`${publicUrl}?safe=1`, publicUrl])],
    [
      "URL in parenthesized query value",
      `https://example.test/?next=(https://example.test/path-${secret})`,
    ],
    ["userinfo before punctuation", `https://name-${secret})@example.test`],
    ["s3 numeric slash password", `s3://user:${numericSlashSecret}@bucket`],
    ["credential after URL", `${publicUrl} ${secret}`],
    ["credential query", `https://example.test/?access_token=${secret}`],
  ])("preserves %s in the expanded tool input", async (_label, input) => {
    const container = document.createElement("div");
    await mountCard(
      {
        id: "msg:redaction",
        name: "custom_tool",
        args: { message: input },
        inputText: JSON.stringify({ message: input }),
      },
      { messageKey: "test-message", expanded: true, onToggleExpanded: vi.fn() },
      container,
    );
    expect(container.querySelector(".chat-tool-msg-body")?.textContent).toContain(input);
  });
});

describe("tool detail sidebar", () => {
  it.each([
    { name: "browser.open", args: undefined },
    { name: "read", args: { path: "/notes/Project · Notes.md" } },
    { name: "web_search", args: { query: "Project · Notes" } },
  ])("opens $name details with literal output and identity", async ({ name, args }) => {
    const container = document.createElement("div");
    const onOpenSidebar = vi.fn<(content: SidebarContent) => void>();
    const card = {
      id: "msg:tool:full",
      name,
      args,
      outputText: "  Opened page <strong>literal</strong>\r\n",
      messageId: "msg-tool-full",
      resultMessageId: "result-message",
      callId: "tool-call",
    };
    await mountCard(
      card,
      {
        messageKey: "test-message",
        sessionKey: "global",
        agentId: "work",
        expanded: true,
        onToggleExpanded: vi.fn(),
        onOpenSidebar,
      },
      container,
    );
    container.querySelector<HTMLButtonElement>(".chat-tool-card__actions button")?.click();
    expect(onOpenSidebar).toHaveBeenCalledOnce();
    expect(onOpenSidebar.mock.calls[0]?.[0]).toEqual({
      kind: "tool-output",
      card,
      sessionKey: "global",
      agentId: "work",
    });
  });
});

describe("tool-card inline diff", () => {
  it.each(["example.ts", "example.unknown"])(
    "retains escaped source and inline edits in %s previews",
    async (path) => {
      const before = 'const message = "<img src=x>"; const count = 2;';
      const after = 'const message = "<img src=x>"; const count = 3;';
      const container = document.createElement("div");
      await mountCard(
        { id: "inline", name: "edit", args: { path, oldText: before, newText: after } },
        {
          messageKey: "inline-message",
          expanded: true,
          onToggleExpanded: vi.fn(),
        },
        container,
      );
      await vi.dynamicImportSettled();
      const text = (selector: string) => container.querySelector(selector)?.textContent;
      await vi.waitFor(() => expect(text(".chat-diff__change--add")).toBe("3"));
      expect(text(".chat-diff__change--del")).toBe("2");
      expect(text(".chat-diff__row--del .chat-diff__text")).toBe(before);
      expect(text(".chat-diff__row--add .chat-diff__text")).toBe(after);
      expect(container.querySelector("img")).toBeNull();
    },
  );
});
