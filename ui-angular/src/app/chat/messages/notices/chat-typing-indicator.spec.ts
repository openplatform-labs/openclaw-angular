import { signal } from "@angular/core";
import type {
  ChatTypingActorView,
  ChatTypingOverflow,
} from "@ui/pages/chat/chat-typing-presence.ts";
import { describe, expect, it, vi } from "vitest";
import { mountIn, query } from "../../tools/cards/testing/mount-card";
import { flush } from "../../tools/cards/testing/settle";
import { ChatTypingIndicator, type TypingAvatarPlacement } from "./chat-typing-indicator";
import { MessageReasoning } from "./message-reasoning";
import { typingSentence } from "./typing-sentence";

/** Port of the views in ui/src/pages/chat/chat-pane-typing.test.ts. */
const person = (id: string, extra: Partial<ChatTypingActorView> = {}): ChatTypingActorView => ({
  id,
  label: id.charAt(0).toUpperCase() + id.slice(1),
  ...extra,
});

function mountTyping(...initial: ChatTypingActorView[]) {
  const actors = signal<readonly ChatTypingActorView[]>(initial);
  const avatarPlacement = signal<TypingAvatarPlacement | undefined>(undefined);
  const overflow = signal<ChatTypingOverflow | undefined>(undefined);
  const { container } = mountIn(ChatTypingIndicator, { actors, avatarPlacement, overflow });
  flush();
  return {
    container,
    avatarPlacement,
    overflow,
    draw(...next: ChatTypingActorView[]) {
      actors.set(next);
      flush();
    },
    rows: () => [
      ...container.querySelectorAll<HTMLElement>(
        ".agent-chat__typing-row:not(.agent-chat__typing-group)",
      ),
    ],
    status: () => query(container, "[role=status]")?.textContent,
  };
}

describe("who else types", () => {
  it("shows a shared draft with its caret, and dots without one", () => {
    const view = mountTyping(
      person("alice", { preview: "A shared  draft", cursor: 9 }),
      person("bob", { preview: "  " }),
    );
    const [alice, bob] = view.rows();
    const draft = query(alice!, ".agent-chat__typing-preview-text")!;
    expect(draft.textContent).toBe("A shared  draft");
    const beforeCaret = document.createRange();
    beforeCaret.setStart(draft, 0);
    beforeCaret.setEndBefore(query(draft, ".agent-chat__typing-caret")!);
    expect(beforeCaret.toString()).toBe("A shared ");
    expect(query(alice!, ".agent-chat__typing-preview-label")?.textContent).toBe("Alice");
    expect(bob!.querySelectorAll(".agent-chat__typing-bubble > span")).toHaveLength(3);
    expect(view.status()).toContain("Alice, Bob");
  });

  it("keeps the row of a person who pauses, goes on and leaves", () => {
    const view = mountTyping(person("alice", { preview: "Still" }));
    const [row] = view.rows();
    expect(query(row!, "[data-typing]")).not.toBeNull();
    view.draw(person("alice", { preview: "Still", paused: true }));
    expect(view.rows()).toEqual([row]);
    expect(query(row!, "[data-typing]")).toBeNull();
    expect(query(row!, ".agent-chat__typing-preview-text")?.hasAttribute("data-paused")).toBe(true);
    expect(view.status()).toBe("");
    view.draw(person("alice", { preview: "Still", exitDurationMs: 300 }));
    expect(view.rows()).toEqual([row]);
    expect(row!.hasAttribute("data-exiting")).toBe(true);
    expect(row!.getAttribute("style")).toContain("--chat-typing-exit-duration: 300ms");
    view.draw();
    expect(view.container.textContent.trim()).toBe("");
  });

  it("names five more on one line, and nobody when there are too many", () => {
    const names = ["ana", "ben", "cleo", "dan", "eve", "finn", "gus", "hana"];
    const view = mountTyping(...names.map((name) => person(name)));
    expect(view.rows()).toHaveLength(2);
    const group = query(view.container, "[role=group]")!;
    expect(group.querySelectorAll("openclaw-viewer-avatar")).toHaveLength(5);
    expect([...group.querySelectorAll("bdi")].map((name) => name.textContent)).toEqual([
      "Cleo",
      "Dan",
    ]);
    expect(group.textContent).toContain("3 others");
    view.avatarPlacement.set("none");
    flush();
    expect(view.container.querySelector("openclaw-viewer-avatar")).toBeNull();
    expect(group.getAttribute("aria-label")).toContain("Gus");
    view.overflow.set({ several: true } as ChatTypingOverflow);
    flush();
    expect(group.querySelector("bdi")).toBeNull();
    expect(view.status()).toBe(query(group, "[data-typing]")?.textContent.trim());
  });

  it("puts names into a sentence without joining them to it", () => {
    const { parts, text } = typingSentence(["Ana", "Ben"]);
    expect(parts.map((part) => part.text).join("")).toBe(text);
    expect(parts.filter((part) => part.name).map((part) => part.text)).toEqual(["Ana", "Ben"]);
  });
});

describe("reasoning", () => {
  it("is one line until it is opened, and shimmers only while the model thinks", () => {
    const expanded = signal(false);
    const bodyMarkdown = signal<string | null>(null);
    const onToggle = vi.fn(() => expanded.update((open) => !open));
    const { container } = mountIn(MessageReasoning, {
      state: () => ({ reasoningMarkdown: "First **think**", bodyMarkdown: bodyMarkdown() }),
      messageKey: () => "message-1",
      options: () => {
        const open = expanded();
        return {
          isStreaming: true,
          isUserMessageExpanded: () => open,
          onToggleUserMessageExpanded: onToggle,
        };
      },
    });
    flush();
    const toggle = query(container, "button")!;
    const text = query(container, ".chat-thinking")!;
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.getAttribute("aria-label")).toBe("Reasoning");
    expect(text.querySelector("strong")?.textContent).toBe("think");
    expect(text.hasAttribute("inert")).toBe(true);
    expect(text.classList).toContain("text-shimmer");
    toggle.click();
    flush();
    expect(onToggle).toHaveBeenCalledExactlyOnceWith("reasoning:message-1");
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(text.hasAttribute("inert")).toBe(false);
    expect(text.classList).not.toContain("text-shimmer");
    expanded.set(false);
    bodyMarkdown.set("The answer");
    flush();
    expect(text.classList).toContain("chat-thinking--preview");
    expect(text.classList).not.toContain("text-shimmer");
  });
});
