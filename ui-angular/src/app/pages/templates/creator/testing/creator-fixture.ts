import type { TemplatesDraftsReviewResult } from "@openclaw/gateway-protocol";
import { templateCreatorFlow } from "@ui/pages/templates/creator-flow.ts";
import { onTestFinished, vi } from "vitest";
import { createRoot } from "../../../agents/state/testing/page-root";
import { createTemplatesFixture } from "../../catalog/testing/templates-fixture";
import { createTemplateCreatorInlineReview } from "../creator-placement";
import { createTemplateCreatorReview } from "../creator-review";

/** From ui/src/e2e/template-chat-review.test-support.ts, which has no type declarations here. */
export const reviewed: TemplatesDraftsReviewResult = {
  revision: "a".repeat(64),
  reviewToken: "b".repeat(64),
  publisher: "maker",
  name: "@maker/research-brief",
  displayName: "Research Brief",
  version: "0.1.0",
  description: "Summarize a repository into a concise brief.",
  scope: { input: "Repository", job: "Summarize", output: "Brief", authority: "Read only" },
  items: [
    {
      id: "file:AGENTS.md",
      kind: "file",
      label: "AGENTS.md",
      detail: "Read only. Never publish without human review.",
      included: true,
    },
    {
      id: "skill:release",
      kind: "skill",
      requirement: { source: "clawhub", ref: "@maker/release-notes", version: "1.2.3" },
      label: "Release notes",
      detail: "Read releases and prepare a concise summary.",
      included: true,
    },
    {
      id: "plugin:github",
      kind: "plugin",
      requirement: { source: "clawhub", ref: "@maker/github", version: "2.0.0" },
      label: "GitHub",
      detail: "github@1.0.0",
      included: true,
    },
    {
      id: "mcp:docs",
      kind: "mcp",
      label: "Docs",
      detail: JSON.stringify({
        transport: "streamable-http",
        url: "https://example.test/mcp",
        auth: "oauth",
      }),
      included: true,
    },
    {
      id: "automation:brief",
      kind: "automation",
      automation: {
        message: "Read the latest repository releases and prepare a concise morning brief.",
        schedule: { cron: "0 9 * * 1-5", timezone: "America/Los_Angeles" },
        session: "isolated",
        enabled: false,
      },
      label: "Morning brief",
      detail: "0 9 * * * — disabled when installed",
      included: true,
    },
  ],
  files: [
    { path: "CLAW.md", content: "Summarize the supplied repository. Read only." },
    {
      path: "workspace/AGENTS.md",
      workspacePaths: ["AGENTS.md", "TOOLS.md"],
      content: "Read only. Never publish without human review.\n",
    },
  ],
};

export const target = {
  agentId: "research",
  draftId: "ec8f46b0-4ca3-4991-8a73-dfdcc8764087",
  sessionKey: "agent:research:main",
};

export const pendingPublication = {
  name: reviewed.name,
  version: reviewed.version,
  url: "https://example.test/maker/templates/research-brief",
  publicationStatus: "pending",
} as const;

export const skillContent = "Read the release history and cite the source for each finding.";
export const pluginSummary = "Connect to GitHub issues, pull requests, and checks.";

type Answer = (method: string, params: Record<string, unknown>) => unknown;

/** A draft whose review is `review`. `answer` can take over methods; undefined falls through. */
export function createCreatorFixture(
  options: { review?: TemplatesDraftsReviewResult; signIn?: boolean; answer?: Answer } = {},
) {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });
  let answer = options.answer;
  const fixture = createTemplatesFixture({
    methods: [
      "templates.drafts.create",
      "chat.send",
      ...(options.signIn ? ["templates.drafts.signIn"] : []),
    ],
  });
  const original = fixture.request.getMockImplementation()!;
  fixture.request.mockImplementation(async (method, params, requestOptions) => {
    const own = await answer?.(method, (params ?? {}) as Record<string, unknown>);
    if (own !== undefined) {
      return own;
    }
    switch (method) {
      case "templates.drafts.read":
        return { revision: reviewed.revision, content: JSON.stringify({ scope: reviewed.scope }) };
      case "templates.drafts.review":
        return options.review ?? reviewed;
      case "skills.detail":
        return { card: { status: "available", content: `# Release notes\n${skillContent}` } };
      case "plugins.catalog.get":
        return {
          plugin: { catalog: { summary: pluginSummary } },
          detail: {
            origin: "clawhub",
            packageName: "@maker/github",
            selectedRelease: { version: "2.0.0" },
          },
        };
      default:
        return original(method, params, requestOptions);
    }
  });
  const calls = (method: string) =>
    fixture.request.mock.calls
      .filter(([called]) => called === method)
      .map(([, params]) => params as Record<string, unknown>);
  return {
    ...fixture,
    calls,
    setAnswer: (next: Answer | undefined) => (answer = next),
  };
}

export type CreatorFixture = ReturnType<typeof createCreatorFixture>;

/** Opens the draft in its chat and presents it there. */
export function openCreatorReview(fixture: CreatorFixture) {
  const flow = templateCreatorFlow(fixture.context);
  flow.open(target.agentId, target.draftId, target.sessionKey);
  return { flow, review: createRoot(() => createTemplateCreatorReview(() => flow)) };
}

/** Shows the review inside the transcript, as a component with its own lifetime would. */
export function mountInlineReview(fixture: CreatorFixture, payload: unknown = target) {
  return createRoot((unmount) => {
    const placement = createTemplateCreatorInlineReview({
      context: fixture.context,
      payload: () => payload,
      sessionKey: () => target.sessionKey,
      agentId: () => target.agentId,
    });
    return { placement, unmount };
  });
}
