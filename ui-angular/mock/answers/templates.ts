import type {
  TemplateLifecyclePlanResult,
  TemplatesAddApplyResult,
  TemplatesAddStatusResult,
  TemplatesCatalogDetailResult,
  TemplatesCatalogPreviewResult,
  TemplatesCatalogSearchResult,
  TemplatesStatusResult,
} from "../../generated/repo/packages/gateway-protocol/src/index.d.ts";
import {
  type Answers,
  DAY,
  digest,
  isRecord,
  optionalText,
  type Params,
  Refusal,
  text,
  type World,
} from "./kit.ts";

type Entry = TemplatesCatalogSearchResult["entries"][number];
type Detail = TemplatesCatalogDetailResult["detail"];
type Item = { entry: Entry; category: string; soul: string; job?: string };
type InstalledRecord = TemplatesStatusResult["records"][number];

const SHELVES = ["engineering", "productivity", "travel", "household", "research"];

const slugOf = (name: string) => name.replace(/^@[^/]+\//u, "").replace(/[^a-z0-9-]+/gu, "-");

export function templateAnswers(world: World): Answers {
  const { now } = world;
  const item = (
    packageName: string,
    displayName: string,
    category: string,
    summary: string,
    downloads: number,
    more: Partial<Entry> & { job?: string } = {},
  ): Item => {
    const { job, ...entry } = more;
    const official = packageName.startsWith("@openclaw/");
    return {
      category,
      job,
      soul: `# ${displayName}\n\n${summary}\n\n- Say what you will do before you do it.\n- Keep the owner informed.\n`,
      entry: {
        packageName,
        displayName,
        summary,
        latestVersion: "1.2.0",
        channel: official ? "official" : "community",
        official,
        ownerHandle: packageName.split("/")[0]?.slice(1) || "openclaw",
        downloads,
        installs: Math.round(downloads / 6),
        updatedAtMs: now - 8 * DAY,
        ...entry,
      },
    };
  };
  const items: Item[] = [
    item(
      "@openclaw/release-captain",
      "Release Captain",
      "engineering",
      "Collects merged changes, writes the notes and asks before it tags.",
      9400,
      { featuredAt: now - 9 * DAY, job: "Check the release branch and report blockers." },
    ),
    item(
      "@openclaw/issue-triage",
      "Issue Triage",
      "engineering",
      "Sorts new issues by area and urgency every morning.",
      5120,
      { job: "Sort the issues of the last day." },
    ),
    item(
      "@openclaw/workflow-operator",
      "Workflow Operator",
      "productivity",
      "Runs approved work across your tools.",
      12_300,
      { featuredAt: now - 3 * DAY },
    ),
    item(
      "@deskwork/invoice-clerk",
      "Invoice Clerk",
      "productivity",
      "Reads invoices, checks the amounts and files them.",
      1870,
    ),
    item(
      "@openclaw/trip-planner",
      "Trip Planner",
      "travel",
      "Compares destinations and keeps every booking in one place.",
      7020,
      { featuredAt: now - 20 * DAY },
    ),
    item(
      "@openclaw/home-steward",
      "Home Steward",
      "household",
      "Remembers repairs, warranties and the garbage calendar.",
      2210,
      { job: "Look at the calendar and remind me of tomorrow." },
    ),
    item(
      "@papertrail/research-desk",
      "Research Desk",
      "research",
      "Follows a question through papers and keeps the sources.",
      3320,
    ),
  ];
  const find = (packageName: string): Item => {
    const found = items.find(({ entry }) => entry.packageName === packageName);
    if (!found) throw new Refusal(`Template "${packageName}" was not found.`);
    return found;
  };
  const instructions = ({ soul, entry }: Item): Record<string, string> => ({
    "AGENTS.md": `# AGENTS.md\n\n${entry.displayName} reads SOUL.md first, then the files of the day.\n`,
    "SOUL.md": soul,
    "USER.md": "# USER.md\n\nWhat this agent knows about you.\n",
  });
  const skillText = (name: string) =>
    `---\nname: ${name}\n---\n\n# ${name}\n\nCollect the facts, then answer in three lines.\n`;
  const detail = (found: Item, version = "1.2.0"): Detail => {
    const files = instructions(found);
    const { entry, category, job, soul } = found;
    return {
      ...entry,
      version,
      agentId: slugOf(entry.packageName),
      agentName: entry.displayName,
      agentDescription: entry.summary,
      workspaceFiles: Object.keys(files).length,
      skills: 2,
      plugins: 1,
      mcpServers: 0,
      scheduledJobs: job ? 1 : 0,
      createdAtMs: now - 90 * DAY,
      categories: [category],
      security: {
        verdict: "clean",
        auditUrl: `https://clawhub.ai/${entry.packageName.slice(1)}/security-audit`,
      },
      contents: {
        personalityMarkdown: soul,
        instructions: Object.keys(files).map((name) => ({
          name,
          source: `workspace/${name}`,
          excerpt: files[name]?.split("\n")[2],
        })),
        skills: [
          {
            name: "release-notes",
            source: "clawhub",
            ref: "@openclaw/release-notes",
            version: "1.2.0",
            excerpt: "Drafts release notes from merged changes.",
          },
          {
            name: "daily-brief",
            source: "bundled",
            path: "skills/daily-brief",
            excerpt: "Writes the brief of the day.",
          },
        ],
        integrations: [
          {
            name: "@openclaw/workflow-tools",
            kind: "plugin",
            source: "clawhub",
            ref: "@openclaw/workflow-tools",
            version: "1.2.0",
          },
        ],
        automations: job
          ? [
              {
                name: "Morning check",
                enabled: true,
                schedule: "0 8 * * 1-5",
                timezone: "Europe/Berlin",
                message: job,
              },
            ]
          : [],
      },
    };
  };

  const records: InstalledRecord[] = [];
  const settled = new Map<string, TemplatesAddApplyResult>();
  const sourceOf = (params: Params) => {
    const source = isRecord(params.source) ? params.source : {};
    const packageName = optionalText(source, "packageName");
    if (packageName) {
      const { entry } = find(packageName);
      return {
        name: entry.displayName,
        agentId: slugOf(packageName),
        packageName,
        version: optionalText(source, "version") ?? "1.2.0",
      };
    }
    return {
      name: "Uploaded template",
      agentId: "uploaded-template",
      packageName: undefined,
      version: "0.1.0",
    };
  };
  const plan = (params: Params): TemplateLifecyclePlanResult => {
    const { name, agentId: suggested, version, packageName } = sourceOf(params);
    const agentId = optionalText(params, "agentId") ?? suggested;
    const manifestJson = JSON.stringify({ name: packageName ?? agentId, version }, null, 2);
    return {
      schemaVersion: "openclaw.templatesGatewayPlan.v1",
      operation: "add",
      planIntegrity: `sha256:${digest(`${agentId}${version}`)}`,
      target: { agentId, name, workspace: `/mock/workspace-${agentId}`, targetVersion: version },
      actions: [
        { kind: "agent", id: agentId, action: "create", blocked: false },
        ...["AGENTS.md", "SOUL.md", "USER.md"].map((file) => ({
          kind: "workspace-file",
          id: file,
          action: "create",
          blocked: false,
          effect: {
            type: "workspace-file" as const,
            destination: file,
            source: `workspace/${file}`,
            desiredDigest: `sha256:${digest(file)}`,
            currentPresent: false,
          },
        })),
      ],
      capabilities: [],
      pluginReviews: [],
      skillReviews: [],
      blockers: [],
      manifestDisclosure: {
        source: {
          packageName: packageName ?? agentId,
          version,
          integrity: `sha256:${digest(manifestJson)}`,
          byteLength: manifestJson.length,
        },
        manifestJson,
      },
      reviewFiles: [
        {
          path: "workspace/SOUL.md",
          content: packageName ? find(packageName).soul : `# ${name}\n\nHelps you with one task.\n`,
          workspacePaths: ["SOUL.md"],
        },
      ],
      riskAcknowledgementRequired: false,
      readiness: { ready: true, requirements: [] },
    };
  };

  return {
    "templates.catalog.search": (params) => {
      const query = optionalText(params, "query")?.toLowerCase() ?? "";
      const category = optionalText(params, "category");
      if (params.overview === true) {
        return {
          entries: [],
          overview: {
            featured: items.filter(({ entry }) => entry.featuredAt).map(({ entry }) => entry),
            sections: SHELVES.map((shelf) => ({
              category: shelf,
              entries: items.filter((found) => found.category === shelf).map(({ entry }) => entry),
            })),
          },
        } satisfies TemplatesCatalogSearchResult;
      }
      return {
        entries: items
          .filter(
            ({ entry, category: shelf }) =>
              (!category || shelf === category) &&
              (params.featured !== true || entry.featuredAt !== undefined) &&
              `${entry.displayName} ${entry.packageName} ${entry.summary}`
                .toLowerCase()
                .includes(query),
          )
          .slice(0, typeof params.limit === "number" ? params.limit : undefined)
          .map(({ entry }) => entry),
      } satisfies TemplatesCatalogSearchResult;
    },
    "templates.catalog.detail": (params) =>
      ({
        detail: detail(find(text(params, "packageName")), optionalText(params, "version")),
      }) satisfies TemplatesCatalogDetailResult,
    "templates.catalog.preview": (params) => {
      const name = text(params, "name");
      const kind = params.kind === "skill" ? "skill" : "instruction";
      const content =
        kind === "skill"
          ? skillText(name)
          : instructions(find(text(params, "packageName")))[name];
      if (content === undefined) throw new Refusal(`"${name}" is not part of this template.`);
      return { preview: { kind, name, content } } satisfies TemplatesCatalogPreviewResult;
    },
    "templates.add.plan": plan,
    "templates.add.apply": async (params) => {
      const { name, agentId: suggested, version } = sourceOf(params);
      const agentId = optionalText(params, "agentId") ?? suggested;
      if (params.resume !== true) {
        await world.ask("agents.create", { name, agentId, emoji: "🧭" });
      }
      const result = {
        agentId,
        workspace: `/mock/workspace-${agentId}`,
        status: "complete",
        sessionKey: `agent:${agentId}:main`,
        readiness: { ready: true, requirements: [] },
      } satisfies TemplatesAddApplyResult;
      settled.set(agentId, result);
      records.push({
        agentId,
        name,
        version,
        sourceKind: isRecord(params.source) && params.source.packageName ? "package" : "development",
        status: "complete",
        agentState: "present",
        bootstrapState: "complete",
        orphaned: false,
        addedAtMs: Date.now(),
        updatedAtMs: Date.now(),
        resources: [{ kind: "agent", id: agentId, state: "present", relationship: "managed" }],
      });
      return result;
    },
    "templates.add.status": (params) => {
      const result = settled.get(text(params, "agentId"));
      return (
        result ? { status: "settled", result } : { status: "unknown" }
      ) satisfies TemplatesAddStatusResult;
    },
    "templates.status": (params) => {
      const target = optionalText(params, "target");
      const shown = records.filter(({ agentId }) => !target || agentId === target);
      return {
        schemaVersion: "openclaw.templatesGatewayStatus.v1",
        records: shown,
        summary: {
          templates: shown.length,
          healthy: shown.length,
          attention: 0,
          managed: shown.length,
          referenced: 0,
        },
      } satisfies TemplatesStatusResult;
    },
  };
}
