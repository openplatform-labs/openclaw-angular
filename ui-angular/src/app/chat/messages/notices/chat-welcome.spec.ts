import { signal } from "@angular/core";
import { registerChatWelcomeEnglish } from "@ui/i18n/locales/en-chat-welcome.ts";
import type {
  WelcomeRecentSession,
  WelcomeSuggestionAuth,
} from "@ui/pages/chat/components/chat-welcome.ts";
import { describe, expect, it, vi } from "vitest";
import { mountIn, query } from "../../tools/cards/testing/mount-card";
import { flush } from "../../tools/cards/testing/settle";
import { ChatWelcome, type ChatWelcomeOptions } from "./chat-welcome";

/** Port of ui/src/pages/chat/components/chat-welcome-suggestions.test.tsx. */
const starters = registerChatWelcomeEnglish.catalog.chat.welcome.suggestions;
const welcome = (extra: Partial<ChatWelcomeOptions> = {}): ChatWelcomeOptions => ({
  assistantName: "Assistant",
  assistantAvatar: null,
  onDraftChange: vi.fn(),
  onSend: vi.fn(),
  ...extra,
});
const suggestionsIn = (container: HTMLElement) => [
  ...container.querySelectorAll<HTMLButtonElement>(".agent-chat__suggestion"),
];
const textsIn = (container: HTMLElement) =>
  suggestionsIn(container).map((button) => button.textContent.trim());

function renderSuggestions(
  operatorAuth: WelcomeSuggestionAuth,
  extra: Partial<ChatWelcomeOptions> = {},
) {
  const { container } = mountIn(ChatWelcome, {
    options: () => welcome({ operatorAuth, ...extra }),
  });
  flush();
  return container;
}

describe("chat welcome starter prompts", () => {
  it.each([
    ["missing auth", null],
    ["write grant", { role: "operator", scopes: ["operator.write"] }],
    ["admin grant", { role: "operator", scopes: ["operator.admin"] }],
  ] as const)("keeps operator prompts for %s", (_name, operatorAuth) => {
    expect(textsIn(renderSuggestions(operatorAuth))).toEqual([
      starters.whatCanYouDo,
      starters.summarizeRecentSessions,
      starters.configureChannel,
      starters.checkSystemHealth,
    ]);
  });

  it("offers session-scoped guests prompts within their own sessions", () => {
    const onDraftChange = vi.fn();
    const onSend = vi.fn();
    const container = renderSuggestions(
      { role: "operator", scopes: ["operator.sessions.write"] },
      { onDraftChange, onSend },
    );
    expect(textsIn(container)).toEqual([
      starters.whatCanYouDo,
      starters.exploreOpenClaw,
      starters.investigateInSandbox,
      starters.openDraftPullRequest,
    ]);
    suggestionsIn(container)[3]?.click();
    expect(onDraftChange).toHaveBeenCalledWith(starters.openDraftPullRequest);
    expect(onSend).toHaveBeenCalledOnce();
  });
});

it("uses selected-agent starters only without recents and sends only a clicked starter", () => {
  const onDraftChange = vi.fn();
  const onSend = vi.fn();
  const agents: Record<string, Partial<ChatWelcomeOptions>> = {
    briefing: {
      description: "Follows your repositories.",
      recommendedPrompts: ["Set up a repository", "Show my tracked projects"],
    },
    research: { description: "Researches questions.", recommendedPrompts: ["Explore a topic"] },
    plain: {},
  };
  const agentId = signal("briefing");
  const preparedRecents = signal<readonly WelcomeRecentSession[]>([]);
  const onOpenSession = vi.fn();
  const { container } = mountIn(ChatWelcome, {
    options: () =>
      welcome({
        currentAgentId: agentId(),
        ...agents[agentId()],
        onDraftChange,
        onSend,
        onOpenSession,
      }),
    hint: () => "Choose where to work.",
    preparedRecents,
  });
  flush();
  expect(container.textContent).toContain("Follows your repositories.");
  expect(container.textContent).toContain("Choose where to work.");
  expect(container.textContent).not.toContain("Recent work");
  expect(textsIn(container)).toEqual(["Set up a repository", "Show my tracked projects"]);
  expect(onSend).not.toHaveBeenCalled();
  suggestionsIn(container)[1]!.click();
  expect(onDraftChange).toHaveBeenCalledWith("Show my tracked projects");
  expect(onSend).toHaveBeenCalledOnce();
  const key = "agent:briefing:dashboard:recent";
  preparedRecents.set([{ key, name: "Recent work", subtitle: undefined, updatedAt: 0 }]);
  flush();
  expect(container.textContent).toContain("Recent work");
  expect(suggestionsIn(container)).toHaveLength(0);
  query(container, ".agent-chat__recent")!.click();
  expect(onOpenSession).toHaveBeenCalledExactlyOnceWith(key);
  preparedRecents.set([]);
  agentId.set("research");
  flush();
  expect(container.textContent).not.toContain("Follows your repositories.");
  expect(textsIn(container)).toEqual(["Explore a topic"]);
  agentId.set("plain");
  flush();
  expect(container.textContent).not.toContain("Researches questions.");
  expect(suggestionsIn(container)).toHaveLength(4);
});

it.each(["incognito", "model setup"])("preserves %s behavior with agent metadata", (variant) => {
  const onModelSetup = vi.fn();
  const { container } = mountIn(ChatWelcome, {
    options: () =>
      welcome({
        currentAgentId: "briefing",
        description: "Tracks repositories.",
        recommendedPrompts: ["Brief me"],
        hideSecondaryContent: variant === "incognito",
        modelSetupRequired: variant === "model setup",
        onModelSetup,
      }),
    preparedRecents: () => [
      { key: "recent", name: "Private recent chat", subtitle: undefined, updatedAt: 0 },
    ],
  });
  flush();
  expect(container.textContent).not.toContain("Private recent chat");
  expect(suggestionsIn(container)).toHaveLength(0);
  expect(container.textContent.includes("Tracks repositories.")).toBe(variant === "incognito");
  if (variant === "model setup") {
    query(container, "[role=alert] button")!.click();
    expect(onModelSetup).toHaveBeenCalledOnce();
  }
});

it("keeps suggestions that fade away out of reach", () => {
  const container = renderSuggestions(null, { fadeSecondaryContent: true });
  const secondary = query(container, ".agent-chat__welcome-secondary")!;
  expect(secondary.hasAttribute("inert")).toBe(true);
  expect(secondary.getAttribute("aria-hidden")).toBe("true");
});
