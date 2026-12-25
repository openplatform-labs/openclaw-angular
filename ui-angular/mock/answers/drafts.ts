import type {
  TemplateDraftReviewItem,
  TemplatesDraftsCreateResult,
  TemplatesDraftsPublishResult,
  TemplatesDraftsReadResult,
  TemplatesDraftsReviewResult,
  TemplatesDraftsSignInResult,
} from "../../generated/repo/packages/gateway-protocol/src/index.d.ts";
import {
  type Answers,
  digest,
  isRecord,
  MINUTE,
  type Params,
  Refusal,
  strings,
  text,
} from "./kit.ts";

const SCOPE = {
  input: "The repository and the time since the last brief.",
  job: "Collect what changed and what needs a decision.",
  output: "A brief of at most ten lines, with a link for each point.",
  authority: "Reads only. It never publishes without a person.",
};
const FILES = [
  { path: "CLAW.md", content: "Summarize the repository. Read only.\n" },
  {
    path: "workspace/AGENTS.md",
    workspacePaths: ["AGENTS.md"],
    content: "Read the release history first. Cite the source of each finding.\n",
  },
];
const ITEMS: TemplateDraftReviewItem[] = [
  {
    id: "file:workspace/AGENTS.md",
    kind: "file",
    label: "AGENTS.md",
    detail: "Instructions of the agent",
    included: true,
  },
  {
    id: "skill:release-notes",
    kind: "skill",
    label: "Release Notes",
    detail: "@openclaw/release-notes 1.2.0",
    included: true,
    requirement: { source: "clawhub", ref: "@openclaw/release-notes", version: "1.2.0" },
  },
  {
    id: "automation:morning-brief",
    kind: "automation",
    label: "Morning brief",
    detail: "0 9 * * 1-5",
    included: true,
    automation: {
      message: "Write the brief of today.",
      schedule: { cron: "0 9 * * 1-5", timezone: "Europe/Berlin" },
      session: "isolated",
      enabled: false,
    },
  },
];
const SCRIPT = "scripts/collect-changes.sh";

type Draft = {
  id: string;
  name: string;
  displayName: string;
  description: string;
  excluded: string[];
  published?: TemplatesDraftsPublishResult;
};

/** Templates that a person makes from an agent, and the scripts that came with a template. */
export function draftAnswers(): Answers {
  const drafts = new Map<string, Draft>();
  let signIn: { requestId: string; polls: number } | undefined;
  let signedIn = false;
  const enabled = new Set<string>();

  const draftOf = (params: Params): Draft => {
    const draft = drafts.get(text(params, "draftId"));
    if (!draft) throw new Refusal("This template draft is no longer available.");
    if (isRecord(params.choices)) {
      const { name, displayName, description, excluded } = params.choices;
      if (typeof name === "string") draft.name = name;
      if (typeof displayName === "string") draft.displayName = displayName;
      if (typeof description === "string") draft.description = description;
      draft.excluded = strings(excluded);
    }
    return draft;
  };
  const revisionOf = (draft: Draft) => digest(`draft-${draft.id}`);
  const tokenOf = ({ name, displayName, description, excluded }: Draft) =>
    digest(JSON.stringify([name, displayName, description, excluded]));
  function review(draft: Draft): TemplatesDraftsReviewResult {
    const { name, displayName, description, excluded, published } = draft;
    return {
      revision: revisionOf(draft),
      reviewToken: tokenOf(draft),
      publisher: "riley-example",
      name,
      displayName,
      version: "0.1.0",
      description,
      items: ITEMS.map((item) => ({ ...item, included: !excluded.includes(item.id) })),
      files: FILES,
      scope: SCOPE,
      ...(published
        ? { publicationState: { status: published.publicationStatus, publication: published } }
        : {}),
    };
  }
  const scriptOf = (params: Params) => {
    const path = text(params, "path");
    const content = "#!/bin/sh\nset -eu\ngit log --oneline --since=yesterday\n";
    return path === SCRIPT
      ? { key: `${text(params, "agentId")}:${path}`, content, token: `sha256:${digest(content)}` }
      : undefined;
  };

  return {
    "templates.drafts.create": () => {
      const id = crypto.randomUUID();
      drafts.set(id, {
        id,
        name: "morning-brief",
        displayName: "Morning Brief",
        description: "Reads a repository and writes what needs a decision.",
        excluded: [],
      });
      return {
        draftId: id,
        prompt: "Help me turn this agent into a template that others can use.",
      } satisfies TemplatesDraftsCreateResult;
    },
    "templates.drafts.read": (params) => {
      const draft = draftOf(params);
      return {
        revision: revisionOf(draft),
        content: JSON.stringify({ scope: SCOPE }),
      } satisfies TemplatesDraftsReadResult;
    },
    "templates.drafts.review": (params) => review(draftOf(params)),
    "templates.drafts.publish": (params) => {
      const draft = draftOf(params);
      if (!signedIn) throw new Refusal("Sign in to ClawHub first.");
      if (params.reviewToken !== tokenOf(draft)) {
        throw new Refusal("The draft changed since the review.");
      }
      draft.published = {
        name: draft.name,
        version: "0.1.0",
        url: `https://clawhub.example.test/riley-example/templates/${draft.name}`,
        publicationStatus: "published",
      };
      return draft.published;
    },
    "templates.drafts.signIn": (params): TemplatesDraftsSignInResult => {
      switch (params.action) {
        case "start":
          signIn = { requestId: crypto.randomUUID(), polls: 0 };
          break;
        case "poll":
          if (!signIn || signIn.requestId !== params.requestId) return { status: "expired" };
          if (++signIn.polls < 3) break;
          signIn = undefined;
          signedIn = true;
          return { status: "connected" };
        case "cancel":
          signIn = undefined;
          return { status: "cancelled" };
        default:
          return { status: signedIn ? "connected" : "required" };
      }
      return {
        status: "pending",
        requestId: signIn.requestId,
        verificationUrl: "https://clawhub.example.test/device",
        userCode: "QRST-4821",
        expiresAt: Date.now() + 10 * MINUTE,
        pollAfterMs: 2000,
      };
    },
    "templates.scripts.list": (params) => ({
      paths: text(params, "agentId") === "forge" ? [SCRIPT] : [],
    }),
    "templates.scripts.review": (params) => {
      const script = scriptOf(params);
      if (!script) return { unavailable: true };
      return {
        content: script.content,
        enabled: enabled.has(script.key),
        ...(enabled.has(script.key) ? {} : { reviewToken: script.token }),
      };
    },
    "templates.scripts.enable": (params) => {
      const script = scriptOf(params);
      if (!script || params.reviewToken !== script.token) return { conflict: true };
      enabled.add(script.key);
      return { enabled: true };
    },
  };
}
