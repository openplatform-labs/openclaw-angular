import type { MessageGroup } from "@ui/lib/chat/chat-types.ts";
import { markdownFileLinkFromEvent } from "@ui/components/markdown-file-links.ts";
import { groupMessages } from "@ui/pages/chat/chat-thread-grouping.ts";
import { expect, it, vi } from "vitest";
import { settle, waitFor } from "../../tools/cards/testing/settle";
import { mountView } from "../../tools/rich-cards/testing/mount-view";
import { ForwardedAttribution } from "./forwarded-attribution";
import { createAssistantMessage, createMessageGroup } from "./testing/message-fixtures";
import { type GroupOptions, groupRow, mountMessages } from "./testing/mount-messages";

// Port of ui/src/pages/chat/components/chat-forwarded-attribution.test.ts and of the parts of
// chat-message.forwarded-attribution.test.ts that belong to groups.

const agentOptions = {
  agentId: "main",
  mainKey: "main",
  agents: [{ id: "main" }, { id: "research", identity: { name: "Research Agent" } }],
};
const words = (element: Element | null) => element?.textContent?.replace(/\s+/gu, " ").trim();

const forwarded = (
  senderSession: MessageGroup["senderSession"],
  options: Partial<GroupOptions> = {},
  message: Record<string, unknown> = {},
  role = "assistant",
) =>
  mountMessages([
    groupRow(
      createMessageGroup(
        createAssistantMessage("forwarded report", { role, timestamp: 1_000, ...message }),
        role,
        { senderSession },
      ),
      options,
    ),
  ]);

it.each([
  ["assistant", "agent:research:main", "Research Agent", null, true],
  ["user", "agent:main:main", "main", null, true],
  ["assistant", "agent:main:bench", "agent:main:bench", null, false],
  ["user", "agent:research:bench", "agent:research:bench", "Research Agent ·", false],
  ["assistant", "agent:main:subagent:audit", "agent:main:subagent:audit", null, false],
  ["user", "agent:research:subagent:audit", "agent:research:subagent:audit", null, false],
] as const)("names for %s the session %s", (role, key, label, prefix, titled) => {
  const { one } = forwarded(
    { sessionKey: key, agentId: key.split(":")[1] },
    {
      ...agentOptions,
      showToolCalls: false,
      avatarPlacement: "none",
      senderAgentAvatars: new Map([["research", "blob:research-avatar"]]),
    },
    {},
    role,
  );
  const chip = one<HTMLAnchorElement>(`a.markdown-session-link[data-session-key="${key}"]`)!;
  expect(words(chip)).toBe(label);
  expect(words(chip.querySelector(":scope > .session-label"))).toBe(label);
  expect(chip.classList.contains("markdown-session-link--titled")).toBe(titled);
  expect(one(".chat-reply-attribution img.chat-avatar")?.getAttribute("src") ?? null).toBe(
    key.startsWith("agent:research:") && !key.includes(":subagent:")
      ? "blob:research-avatar"
      : null,
  );
  expect(words(one(".chat-reply-attribution"))).toBe(`From ${prefix ? `${prefix} ` : ""}${label}`);
});

it("has no place for the picture of an agent that is not known", () => {
  const { host } = mountView(ForwardedAttribution, {
    group: createMessageGroup(createAssistantMessage("report"), "assistant", {
      senderSession: { sessionKey: "agent:research:main", label: "Research" },
    }),
    options: { agentId: "main", mainKey: "main", agents: [{ id: "main" }] },
  });
  expect(words(host.querySelector(".session-label"))).toBe("Research");
  expect(host.querySelector(".chat-reply-attribution__agent-avatar")).toBeNull();
});

it("keeps the title that was found for a session when the number of updates changes", () => {
  const group = createMessageGroup(createAssistantMessage("report"), "assistant", {
    senderSession: { sessionKey: "agent:main:bench", agentId: "main" },
  });
  const options = { agentId: "main", mainKey: "main" };
  const view = mountView(ForwardedAttribution, { group, options });
  const link = view.host.querySelector("a.markdown-session-link")!;
  const label = link.querySelector(".session-label")!;
  // What SessionLinkTitler does.
  label.textContent = "Resolved source title";
  link.classList.add("markdown-session-link--titled");
  view.set({ group, options: { ...options, updateCount: 2 } });
  expect(view.host.querySelector("a.markdown-session-link")).toBe(link);
  expect(label.textContent).toBe("Resolved source title");
  expect(link.classList).toContain("markdown-session-link--titled");
  expect(words(view.host)).toContain("2 updates from");
});

it.each([
  // SessionLinkTitles, which runs once in the page, writes the address of a session.
  ["agent:main:main", "Named source", undefined, null],
  ["agent:main:cron:d:run:r", "Daily report", undefined, "/automations?job=d&run=r"],
  ["agent:main:cron:d d:run:r+r", undefined, "/control", "/control/automations?job=d+d&run=r%2Br"],
] as const)("links to %s with the name of the gateway", (key, label, basePath, href) => {
  const { one } = forwarded(
    { sessionKey: key, agentId: key.split(":")[1], label },
    { ...agentOptions, basePath },
  );
  const chip = one("a.markdown-session-link")!;
  const cron = key.includes(":cron:");
  expect(words(chip)).toBe(label ?? "Automation");
  expect(chip.classList).toContain("markdown-session-link--titled");
  expect(chip.getAttribute("href")).toBe(href);
  expect(chip.getAttribute("data-session-key")).toBe(cron ? null : key);
  expect(chip.querySelector(".session-link-icon svg") !== null).toBe(cron);
});

it.each([
  [{ agentId: "main" }, "Forwarded from main"],
  [undefined, "Forwarded message"],
  [{ sessionKey: "legacy-session" }, "From legacy-session"],
])("names an older source %j without a link", (senderSession, label) => {
  const { one, text } = forwarded(
    senderSession,
    {},
    {
      content: "legacy report",
      provenance: { kind: "inter_session", sourceTool: "sessions_send" },
    },
  );
  const attribution = one(".chat-group--inter-session .chat-reply-attribution");
  expect(words(attribution)).toBe(label);
  expect(attribution!.querySelector("a, [tabindex]")).toBeNull();
  expect(text(".chat-bubble")).toContain("legacy report");
  expect(one(".chat-session-activity, .chat-group-footer .chat-sender-name")).toBeNull();
});

it("puts the source above the message and leaves the avatar and the name out", () => {
  const { one } = forwarded({ sessionKey: "agent:main:main", agentId: "main" });
  const group = one(".chat-group--forwarded")!;
  expect(group.classList).toContain("chat-group--sender-tint");
  const link = group.querySelector<HTMLAnchorElement>(
    '.chat-group-messages .chat-reply-attribution a[data-session-key="agent:main:main"]',
  )!;
  expect(words(link)).toBe("agent:main:main");
  expect(link.tabIndex).toBe(0);
  expect(
    link.compareDocumentPosition(group.querySelector(".chat-bubble")!) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(one(".chat-avatar, .chat-avatar-slot, .chat-group-footer .chat-sender-name")).toBeNull();
  expect(one(".chat-group-footer .chat-group-timestamp")).not.toBeNull();
  expect(one(".chat-group-footer-actions")).not.toBeNull();
});

it("names a sender who only has a name in the footer", () => {
  const { one, text } = mountMessages([
    groupRow(
      createMessageGroup(createAssistantMessage("forwarded report"), "assistant", {
        senderLabel: "Forwarded from main",
      }),
    ),
  ]);
  expect(text(".chat-group.assistant .chat-sender-name")).toBe("Forwarded from main");
  expect(one(".chat-group--forwarded")).toBeNull();
});

it("shows the face of the agent for its own forwarded message", async () => {
  const { one } = forwarded(
    { agentId: "main" },
    { ...agentOptions, senderAgentAvatars: new Map([["main", "blob:main-avatar"]]) },
  );
  await waitFor(() => expect(one(".identity-avatar__agent-face")).not.toBeNull());
  expect(one("img.chat-avatar.assistant, .chat-avatar--sender-initials")).toBeNull();
});

it.each([false, true])(
  "opens a file in the session it came from (collapsed: %s)",
  async (notice) => {
    const sessionKey = "agent:research:report";
    const mounted = forwarded(
      { sessionKey },
      { isToolMessageExpanded: () => true, isToolExpanded: () => true },
      {
        content: "See `reports/index.html:7`",
        ...(notice ? { provenance: { kind: "inter_session", sourceTool: "sessions_send" } } : {}),
      },
    );
    await settle();
    const opened = vi.fn();
    mounted.view.addEventListener("click", (event) => opened(markdownFileLinkFromEvent(event)));
    mounted.one('a.markdown-file-link[data-file-path="reports/index.html"]')!.click();
    expect(opened).toHaveBeenCalledExactlyOnceWith({
      path: "reports/index.html",
      line: 7,
      sessionKey,
    });
  },
);

it.each([
  { senderSession: undefined, available: true },
  { senderSession: { sessionKey: "agent:main:main", agentId: "main" }, available: true },
  { senderSession: { sessionKey: "agent:research:report", agentId: "research" }, available: false },
])("searches files only in the own session ($senderSession)", async (expected) => {
  const onFindWorkspaceFile = vi.fn();
  const { view } = forwarded(
    expected.senderSession,
    { sessionKey: "agent:main:main", agentId: "main", onFindWorkspaceFile },
    {
      phase: "final_answer",
      content: [
        {
          type: "attachment_error",
          attachment: { code: "file-too-large", kind: "document", label: "orders-large.zip" },
        },
      ],
    },
  );
  await waitFor(() => expect(view.textContent).toContain("This file is too large to attach."));
  const find = [...view.querySelectorAll("button")].find(
    (button) => button.textContent?.trim() === "Find in Files",
  );
  expect(find !== undefined).toBe(expected.available);
  find?.click();
  expect(onFindWorkspaceFile).toHaveBeenCalledTimes(expected.available ? 1 : 0);
});

it.each([
  ["the owner, beside the message", "gutter", {}],
  ["the owner, below the message", "footer", {}],
  ["a sender without a profile", "gutter", { senderId: "alex", senderName: "Recorded author" }],
] as const)("does not take the reader for %s", (_, avatarPlacement, sender) => {
  const named = "senderName" in sender;
  const [group] = groupMessages([
    {
      kind: "message",
      key: "saved-input",
      message: {
        role: "user",
        content: "Please review the release fixes.",
        __openclaw: named ? sender : { id: "original", senderIsOwner: true },
      },
    },
  ]);
  const mounted = mountMessages([
    groupRow(group as MessageGroup, {
      showOwnSenderName: false,
      avatarPlacement,
      userId: "alex",
      userName: "Alex",
      userAvatar: "AV",
    }),
  ]);
  expect(mounted.one("a.chat-sender-name, img")).toBeNull();
  expect(mounted.text(".chat-sender-name")).toBe(named ? "Recorded author" : undefined);
  expect(mounted.text(".chat-avatar")).toBe(named ? "RA" : undefined);
  expect(mounted.text(".chat-text")).toContain("Please review the release fixes.");
});
