import type { TemplateAddReviewPlan } from "@ui/pages/agents-home/templates-catalog-client.ts";

export function reviewPlan(patch: Partial<TemplateAddReviewPlan> = {}): TemplateAddReviewPlan {
  return {
    schemaVersion: "openclaw.templatesGatewayPlan.v1",
    operation: "add",
    planIntegrity: "review-integrity",
    target: { agentId: "example", name: "Example briefing" },
    reviewFiles: [],
    actions: [],
    capabilities: [],
    pluginReviews: [],
    skillReviews: [],
    blockers: [],
    riskAcknowledgementRequired: false,
    ...patch,
  };
}

const integrity = `sha256:${"a".repeat(64)}`;

export const weatherSkillReview: TemplateAddReviewPlan["skillReviews"][number] = {
  source: "clawhub",
  actionId: "skill:@example/weather",
  ref: "@example/weather",
  version: "1.0.0",
  integrity,
  reviewToken: "review",
  riskWarning: "Skill warning",
};

/** An archive with workspace files and one skill, from template-import-review.test.tsx. */
export function archivePlan(): TemplateAddReviewPlan {
  return reviewPlan({
    planIntegrity: "sealed-review",
    target: { agentId: "example" },
    actions: [
      ...["SOUL.md", "AGENTS.md", "notes.md"].map((id) => ({
        kind: "workspaceFile",
        id,
        action: "write",
        blocked: false,
        effect: {
          type: "workspace-file" as const,
          destination: `workspace/${id}`,
          desiredDigest: "digest",
        },
      })),
      {
        kind: "package",
        id: "skill:@example/weather",
        action: "install",
        blocked: false,
        effect: {
          type: "skill-package",
          desired: { source: "clawhub", ref: "@example/weather", version: "1.0.0", integrity },
        },
      },
    ],
    manifestDisclosure: {
      source: { packageName: "@example/briefing", version: "0.1.2", integrity, byteLength: 100 },
      manifestJson: JSON.stringify({
        agent: {
          name: "Example briefing",
          description: "A private briefing from selected sources.",
        },
      }),
    },
  });
}
