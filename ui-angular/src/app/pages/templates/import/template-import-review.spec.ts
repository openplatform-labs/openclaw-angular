import type { TemplateAddReviewPlan } from "@ui/pages/agents-home/templates-catalog-client.ts";
import { templateImportFacts } from "@ui/pages/agents-home/template-import-facts.ts";
import { describe, expect, it } from "vitest";
import { createRoot } from "../../agents/state/testing/page-root";
import type { TemplateReviewCard } from "../creator/template-review-card";
import { createTemplateImportReview } from "./template-import-review";
import { templatePackageConsents } from "./template-package-consent";
import { archivePlan, reviewPlan, weatherSkillReview } from "./testing/plans";

const mount = (plan: TemplateAddReviewPlan) =>
  createRoot(() =>
    createTemplateImportReview({
      plan: () => plan,
      readPackagePreview: () => Promise.resolve(null),
    }),
  );
const openSection = (card: TemplateReviewCard, kind: string) =>
  card
    .overview()!
    .sections.find((section) => section.kind === kind)!
    .open();
const openRow = (card: TemplateReviewCard, label: string) =>
  card
    .contents()!
    .rows.find((row) => row.label === label)!
    .open();

type PluginReview = TemplateAddReviewPlan["pluginReviews"][number];
const hooks = (effective: boolean): PluginReview["capabilityGrants"]["hooks"] =>
  ({
    allowPromptInjection: { effective },
    allowConversationAccess: { effective },
  }) as PluginReview["capabilityGrants"]["hooks"];

function pluginReview(patch: Partial<PluginReview> = {}): PluginReview {
  return {
    source: "clawhub",
    actionId: "plugin:research",
    pluginId: "research",
    ref: "@example/research",
    version: "2.0.0",
    reviewToken: "token",
    ownerAction: "install",
    capabilityGrants: { hooks: hooks(true) },
    capabilityGrantsByPluginId: {},
    ...patch,
  } as PluginReview;
}

describe("Archive review", () => {
  it("shows the archive identity, its files, and the warning of an item only on that item", () => {
    const plan = archivePlan();
    plan.reviewFiles = [
      { path: "SOUL.md", content: "Reviewed instructions", workspacePaths: ["SOUL.md"] },
      { path: "template-scripts/guide.md", content: "Notes", workspacePaths: ["AGENTS.md"] },
    ];
    plan.skillReviews = [weatherSkillReview];
    const { card, byline, consents } = mount(plan);
    expect(card.title()).toBe("Example briefing");
    expect(byline()).toBe("@example/briefing · v0.1.2");
    expect(card.overview()?.sections.map((section) => section.kind)).toEqual(["file", "skill"]);
    openSection(card, "file");
    expect(card.contents()?.rows.map((row) => row.label)).toEqual(["SOUL.md", "AGENTS.md"]);
    openRow(card, "SOUL.md");
    expect(card.details()).toMatchObject({
      path: "SOUL.md",
      content: expect.stringContaining("Reviewed instructions"),
    });
    expect(consents()).toEqual([]);
    card.back();
    card.back();
    openSection(card, "skill");
    expect(consents()).toEqual([]);
    openRow(card, "@example/weather");
    expect(consents()).toMatchObject([{ warning: "Skill warning", grants: [] }]);
  });

  it("uses the names of the manifest and shows servers without their secrets", () => {
    const plan = archivePlan();
    const manifest = JSON.parse(plan.manifestDisclosure!.manifestJson) as object;
    plan.manifestDisclosure!.manifestJson = JSON.stringify({
      ...manifest,
      automations: [{ id: "daily-check", name: "Morning briefing" }],
      mcpServers: { reports: { headerInputs: ["Authorization", "X-Key"] } },
    });
    plan.readiness = {
      ready: false,
      requirements: [{ kind: "mcp-header", owner: "reports" }],
    } as TemplateAddReviewPlan["readiness"];
    plan.scheduledJobs = {
      coverage: "package-declarations",
      jobs: [
        {
          id: "daily-check",
          action: "create",
          blocked: false,
          proposed: {
            enabled: true,
            schedule: { cron: "0 9 * * *", timezone: "UTC" },
            session: "isolated",
            delivery: "none",
            messageDigest: "digest",
            message: "Prepare briefing",
          },
        },
      ],
    };
    const headerInputs = ["X-Key"];
    const server = (id: string, proposed: object): TemplateAddReviewPlan["actions"][number] =>
      ({
        kind: "mcpServer",
        id,
        action: "create",
        blocked: false,
        effect: { type: "mcp-server", proposed: { authentication: "none", ...proposed } },
      }) as TemplateAddReviewPlan["actions"][number];
    plan.actions.push(
      server("reports", { transport: "streamable-http", headerInputs }),
      server("incident-tools", {
        transport: "stdio",
        command: "npx",
        arguments: ["--isolated"],
        environment: [{ name: "TOKEN", sourceName: "EXAMPLE_TOKEN" }],
      }),
    );
    const { card } = mount(plan);
    openSection(card, "mcp");
    expect(card.contents()?.hint).toBe(
      "These servers let the agent use tools from other services.",
    );
    openRow(card, "reports");
    const properties = () => {
      const details = card.details();
      return details?.kind === "connection"
        ? Object.fromEntries(details.properties.map(({ label, value }) => [label, value]))
        : {};
    };
    expect(properties()).toMatchObject({
      "Headers to fill in": "X-Key",
      "Headers already set": "Authorization",
    });
    card.back();
    openRow(card, "incident-tools");
    expect(properties()).toMatchObject({
      Command: "npx",
      Arguments: "--isolated",
      Environment: "TOKEN: ${EXAMPLE_TOKEN}",
    });
    expect(Object.keys(properties()).join()).not.toContain("templatesDraft.serverFields.");
    card.back();
    card.back();
    openSection(card, "automation");
    openRow(card, "Morning briefing");
    // Paused, because a server still misses a header.
    expect(card.details()).toMatchObject({
      message: "Prepare briefing",
      installation: "Separate session · Paused when installed",
    });

    headerInputs.unshift("Authorization");
    expect(templateImportFacts(plan).mcpServers[0]?.headers).toEqual({
      unknownHeaders: ["Authorization", "X-Key"],
    });
  });

  it("has no byline without a declared source", () => {
    expect(mount(reviewPlan()).byline()).toBeNull();
  });
});

describe("Package consents", () => {
  it("asks for every plugin this import installs, with all its grants", () => {
    const [consent, ...others] = templatePackageConsents(
      reviewPlan({
        pluginReviews: [
          pluginReview({
            riskWarning: "Plugin warning",
            capabilityGrants: {
              hooks: hooks(true),
              llm: {
                allowModelOverride: true,
                allowedModels: ["m1", "m2"],
                allowedCompletionModels: ["c1"],
                allowAuthProfileOverride: false,
                allowAgentIdOverride: true,
              },
              subagent: { allowModelOverride: false, allowedModels: ["s1"] },
            },
            capabilityGrantsByPluginId: {
              research: { hooks: hooks(true) },
              "research-extra": { hooks: hooks(false) },
            },
          }),
          pluginReview({ actionId: "plugin:present", ownerAction: "reuse" as never }),
        ],
      }),
    );
    expect(others).toEqual([]);
    expect(consent).toMatchObject({
      kind: "plugin",
      actionId: "plugin:research",
      packageRef: "@example/research",
      label: expect.stringMatching(/^@example\/research · .*2\.0\.0/u),
      warning: "Plugin warning",
    });
    expect(consent!.grants).toHaveLength(11);
    expect(consent!.grants.join("\n")).toMatch(/m1, m2[\s\S]*c1[\s\S]*s1/u);
    expect(consent!.grants.filter((grant) => grant.startsWith("research-extra: "))).toHaveLength(2);
    expect(consent!.grants.some((grant) => grant.startsWith("research: "))).toBe(false);
  });

  it("asks for skills with a warning", () => {
    expect(templatePackageConsents(reviewPlan({ skillReviews: [weatherSkillReview] }))).toEqual([
      {
        kind: "skill",
        actionId: "skill:@example/weather",
        packageRef: "@example/weather",
        label: expect.stringContaining("@example/weather · "),
        grants: [],
        warning: "Skill warning",
      },
    ]);
  });

  it("shows the consent of a plugin on its own item only", () => {
    const { card, consents } = mount(
      reviewPlan({
        pluginReviews: [
          pluginReview(),
          pluginReview({ actionId: "plugin:other", pluginId: "other", ref: "@example/other" }),
        ],
      }),
    );
    openSection(card, "plugin");
    openRow(card, "other");
    expect(consents().map((consent) => consent.actionId)).toEqual(["plugin:other"]);
    expect(card.details()).toMatchObject({
      kind: "package",
      properties: [
        { value: "@example/other" },
        { value: "2.0.0" },
        { value: "ClawHub" },
        { value: "Required when this template is added" },
      ],
    });
  });
});
