import type {
  SkillsCategoriesResult,
  SkillsDetailResult,
  SkillsFileGetResult,
  SkillsSearchResult,
  SkillsSecurityVerdictsResult,
  SkillsSkillCardResult,
} from "../../generated/repo/packages/gateway-protocol/src/index.d.ts";
import type {
  SkillStatusEntry,
  SkillStatusReport,
} from "../../generated/repo/src/skills/discovery/status.types.d.ts";
import { patchConfig } from "./config.ts";
import {
  type Answers,
  DAY,
  digest,
  isRecord,
  optionalText,
  Refusal,
  text,
  type World,
} from "./kit.ts";

const REGISTRY = "https://clawhub.ai";
const WORKSPACE = "/mock/workspace";
const MANAGED = "/Users/demo/.openclaw/skills";
const NONE = { bins: [], anyBins: [], env: [], config: [], os: [] };

const skill = (
  skillKey: string,
  description: string,
  source: string,
  more: Partial<SkillStatusEntry> = {},
): SkillStatusEntry => {
  const root =
    source === "openclaw-managed"
      ? MANAGED
      : source === "openclaw-bundled"
        ? "/usr/local/lib/openclaw/skills"
        : `${WORKSPACE}/skills`;
  return {
    name: skillKey,
    description,
    source,
    bundled: source === "openclaw-bundled",
    filePath: `${root}/${skillKey}/SKILL.md`,
    baseDir: `${root}/${skillKey}`,
    skillKey,
    always: false,
    disabled: false,
    blockedByAllowlist: false,
    blockedByAgentFilter: false,
    eligible: true,
    platformIncompatible: false,
    modelVisible: true,
    userInvocable: true,
    commandVisible: true,
    requirements: NONE,
    missing: NONE,
    configChecks: [],
    install: [],
    ...more,
  };
};

type Hub = {
  owner: string;
  slug: string;
  name: string;
  summary: string;
  category: string;
  version: string;
  official?: boolean;
  downloads: number;
};

const CATEGORIES: SkillsCategoriesResult["categories"] = [
  { slug: "productivity", label: "Productivity", icon: "calendar" },
  { slug: "coding", label: "Coding", icon: "code" },
  { slug: "research", label: "Research" },
  { slug: "communication", label: "Communication" },
  { slug: "media", label: "Media" },
];

const hub = (
  owner: string,
  slug: string,
  name: string,
  category: string,
  summary: string,
  downloads: number,
  more: Partial<Hub> = {},
): Hub => ({ owner, slug, name, category, summary, downloads, version: "1.2.0", ...more });

const HUB: Hub[] = [
  hub("openclaw", "github-helper", "GitHub Helper", "coding", "Reviews pull requests and drafts answers.", 12_450, { official: true, version: "2.1.0" }),
  hub("openclaw", "release-notes", "Release Notes", "coding", "Drafts release notes from merged changes.", 8_120, { official: true }),
  hub("alice", "calendar", "Calendar", "productivity", "Finds free time and prepares invitations.", 6_004),
  hub("alice", "expense-report", "Expense Report", "productivity", "Collects receipts and fills in the monthly report.", 1_207),
  hub("papertrail", "paper-finder", "Paper Finder", "research", "Finds papers and compares their methods.", 3_310),
  hub("papertrail", "podcast-summary", "Podcast Summary", "research", "Summarizes an episode with timestamps.", 940),
  hub("teamtools", "slack-digest", "Slack Digest", "communication", "Sums up the channels you missed.", 4_871),
  hub("teamtools", "standup", "Standup", "communication", "Writes your standup from yesterday's work.", 2_018),
  hub("cutroom", "video-cutter", "Video Cutter", "media", "Cuts silence from a recording.", 1_530),
];

const refOf = ({ owner, slug }: Hub) => `@${owner}/${slug}`;

export function skillAnswers(world: World): Answers {
  const { now } = world;
  const linked = (item: Hub, installedAt: number): SkillStatusEntry["clawhub"] => ({
    status: "linked",
    valid: true,
    registry: REGISTRY,
    slug: item.slug,
    ownerHandle: item.owner,
    installedVersion: item.version,
    installedAt,
    originPath: `${MANAGED}/${item.slug}/.clawhub/origin.json`,
    lockPath: `${MANAGED}/.clawhub/lock.json`,
  });
  const fromHub = (item: Hub, installedAt: number): SkillStatusEntry =>
    skill(item.slug, item.summary, "openclaw-managed", {
      clawhub: linked(item, installedAt),
      skillCard: {
        present: true,
        path: `${MANAGED}/${item.slug}/SKILL-CARD.md`,
        sizeBytes: cardOf(item.slug).length,
      },
    });
  const cardOf = (key: string) =>
    `# ${key}\n\nWhat this skill reads, what it writes, and what it **does not** do.\n\n- Reads files of the workspace\n- Sends nothing\n`;
  const installed = HUB.find(({ slug }) => slug === "standup");
  const skills: SkillStatusEntry[] = [
    skill("triage", "Sorts new issues by area and urgency.", "openclaw-workspace", {
      emoji: "🗂️",
    }),
    skill("house-style", "How this team writes.", "openclaw-workspace", { always: true }),
    ...(installed ? [fromHub(installed, now - 30 * DAY)] : []),
    skill("github", "Work with issues and pull requests.", "openclaw-bundled", {
      emoji: "🐙",
      primaryEnv: "GITHUB_TOKEN",
      homepage: "https://cli.github.com",
      eligible: false,
      requirements: { ...NONE, bins: ["gh"], env: ["GITHUB_TOKEN"] },
      missing: { ...NONE, bins: ["gh"], env: ["GITHUB_TOKEN"] },
      install: [{ id: "brew", kind: "brew", label: "Install gh (brew)", bins: ["gh"] }],
    }),
    skill("weather", "Current weather and forecasts.", "openclaw-bundled", { emoji: "⛅️" }),
    skill("1password", "Reads secrets from a vault.", "openclaw-bundled", {
      emoji: "🔐",
      disabled: true,
    }),
    skill("camsnap", "Takes pictures from cameras in the network.", "openclaw-bundled", {
      eligible: false,
      platformIncompatible: true,
      requirements: { ...NONE, os: ["linux"] },
      missing: { ...NONE, os: ["linux"] },
    }),
  ];
  const find = (key: string): SkillStatusEntry => {
    const entry = skills.find(({ skillKey, name }) => skillKey === key || name === key);
    if (!entry) throw new Refusal(`skill "${key}" not found`);
    return entry;
  };
  const inHub = (reference: string): Hub => {
    const item = HUB.find((entry) => refOf(entry) === reference || entry.slug === reference);
    if (!item) throw new Refusal(`ClawHub skill "${reference}" not found`);
    return item;
  };

  return {
    "skills.status": async (params) => {
      const agentId = optionalText(params, "agentId") ?? "main";
      const { config } = await world.ask("config.get");
      const agents = isRecord(config) && isRecord(config.agents) ? config.agents : {};
      const entry = isRecord(agents.entries) ? agents.entries[agentId] : undefined;
      const filter =
        isRecord(entry) && Array.isArray(entry.skills)
          ? entry.skills.filter((name) => typeof name === "string")
          : undefined;
      return {
        workspaceDir: agentId === "main" ? WORKSPACE : `${WORKSPACE}-${agentId}`,
        managedSkillsDir: MANAGED,
        agentId,
        ...(filter ? { agentSkillFilter: filter } : {}),
        skills: skills.map((item) => ({
          ...item,
          blockedByAgentFilter: filter ? !filter.includes(item.name) : false,
        })),
      } satisfies SkillStatusReport;
    },
    "skills.update": async (params) => {
      if (params.source === "clawhub") {
        const slug = optionalText(params, "slug");
        const results = skills
          .filter((entry) => entry.clawhub?.valid && (!slug || entry.skillKey === slug))
          .map((entry) => ({ ok: true, slug: entry.skillKey, version: "1.2.0", changed: false }));
        return { ok: true, skillKey: slug ?? "*", config: { source: "clawhub", results } };
      }
      const entry = find(text(params, "skillKey"));
      const change: Record<string, unknown> = {};
      if (typeof params.enabled === "boolean") {
        entry.disabled = !params.enabled;
        change.enabled = params.enabled;
      }
      if (typeof params.apiKey === "string") {
        // The value itself is dropped at once.
        change.apiKey = params.apiKey ? "__OPENCLAW_REDACTED__" : null;
        const env = entry.primaryEnv;
        entry.missing = {
          ...entry.missing,
          env: entry.missing.env.filter((name) => name !== env || !params.apiKey),
        };
        entry.eligible = Object.values(entry.missing).every((names) => names.length === 0);
      }
      await patchConfig(world, { skills: { entries: { [entry.skillKey]: change } } });
      return { ok: true, skillKey: entry.skillKey, config: change };
    },
    "skills.install": (params) => {
      if (params.source === "clawhub") {
        const item = inHub(text(params, "slug"));
        const index = skills.findIndex(({ skillKey }) => skillKey === item.slug);
        if (index >= 0) skills.splice(index, 1);
        skills.push(fromHub(item, Date.now()));
        return {
          ok: true,
          message: `Installed ${item.slug}@${item.version}`,
          stdout: "",
          stderr: "",
          code: 0,
          slug: item.slug,
          version: item.version,
          targetDir: `${MANAGED}/${item.slug}`,
        };
      }
      if (params.source === "upload") {
        const slug = text(params, "slug");
        skills.push(skill(slug, "Uploaded from this browser.", "openclaw-workspace"));
        return { ok: true, message: `Installed ${slug}`, stdout: "", stderr: "", code: 0 };
      }
      const entry = find(text(params, "name"));
      entry.missing = { ...entry.missing, bins: [] };
      entry.install = [];
      entry.eligible = Object.values(entry.missing).every((names) => names.length === 0);
      return { ok: true, message: "Installed", stdout: "", stderr: "", code: 0 };
    },
    "skills.categories": () => ({ categories: CATEGORIES }) satisfies SkillsCategoriesResult,
    "skills.search": (params) => {
      const query = optionalText(params, "query")?.toLowerCase() ?? "";
      const category = optionalText(params, "category");
      const limit = typeof params.limit === "number" ? params.limit : 24;
      return {
        results: HUB.filter(
          (item) =>
            (!category || item.category === category) &&
            `${item.name} ${item.slug} ${item.summary}`.toLowerCase().includes(query),
        )
          .slice(0, limit)
          .map((item) => ({
            score: 1,
            registry: REGISTRY,
            slug: item.slug,
            installRef: refOf(item),
            displayName: item.name,
            ownerHandle: item.owner,
            official: item.official ?? false,
            summary: item.summary,
            categories: [item.category],
            version: item.version,
            updatedAt: now - 6 * DAY,
          })),
      } satisfies SkillsSearchResult;
    },
    "skills.detail": (params) => {
      const item = inHub(text(params, "slug"));
      return {
        registry: REGISTRY,
        source: "clawhub",
        installRef: refOf(item),
        skill: {
          slug: item.slug,
          displayName: item.name,
          summary: item.summary,
          description: `# ${item.name}\n\n${item.summary}\n\n- Reads files of the workspace\n- Asks before it sends anything\n`,
          topics: [item.category],
          stats: { downloads: item.downloads, stars: Math.round(item.downloads / 40) },
          isOfficial: item.official ?? false,
          createdAt: now - 200 * DAY,
          updatedAt: now - 6 * DAY,
        },
        latestVersion: {
          version: item.version,
          createdAt: now - 6 * DAY,
          changelog: "- Fewer requests\n- Clearer questions",
          license: "MIT-0",
        },
        owner: { handle: item.owner, displayName: item.owner, official: item.official ?? false },
        card: { status: "available", content: cardOf(item.slug) },
        requirements: {
          status: "available",
          setup: item.category === "coding" ? [{ key: "GITHUB_TOKEN", required: true }] : [],
          os: ["darwin", "linux"],
          scope: "registry-setup",
          note: "Declared by the publisher.",
        },
        security: {
          status: "available",
          scanStatus: "clean",
          hasWarnings: false,
          hasScanResult: true,
          checkedAt: now - 5 * DAY,
          summary: "No findings.",
        },
      } satisfies SkillsDetailResult;
    },
    "skills.securityVerdicts": () =>
      ({
        schema: "openclaw.skills.security-verdicts.v1",
        items: skills.flatMap(({ clawhub }) =>
          clawhub?.valid
            ? [
                {
                  registry: REGISTRY,
                  ok: true,
                  decision: "pass",
                  reasons: [],
                  requestedSlug: clawhub.slug,
                  requestedOwnerHandle: clawhub.ownerHandle,
                  requestedVersion: clawhub.installedVersion,
                  slug: clawhub.slug,
                  version: clawhub.installedVersion,
                  publisherHandle: clawhub.ownerHandle,
                  checkedAt: now - 5 * DAY,
                  securityStatus: "clean",
                  securityPassed: true,
                  securityAuditUrl: `${REGISTRY}/${clawhub.ownerHandle}/skills/${clawhub.slug}/security-audit`,
                },
              ]
            : [],
        ),
      }) satisfies SkillsSecurityVerdictsResult,
    "skills.skillCard": (params) => {
      const { skillKey, skillCard } = find(text(params, "skillKey"));
      if (!skillCard) throw new Refusal(`skill "${skillKey}" has no skill card`);
      const content = cardOf(skillKey);
      return {
        schema: "openclaw.skills.skill-card.v1",
        skillKey,
        path: skillCard.path,
        sizeBytes: content.length,
        content,
      } satisfies SkillsSkillCardResult;
    },
    "skills.files.get": (params) => {
      const path = text(params, "path");
      const entry = skills.find(({ baseDir }) => path.startsWith(`${baseDir}/`));
      if (!entry) throw new Refusal("skill file not found");
      return {
        path,
        name: path.split("/").at(-1) ?? path,
        content: `---\nname: ${entry.name}\ndescription: ${entry.description}\n---\n\n# ${entry.name}\n\n1. Read the request.\n2. Collect what is needed.\n3. Answer briefly.\n\n<!-- ${digest(path).slice(0, 12)} -->\n`,
      } satisfies SkillsFileGetResult;
    },
  };
}
