import type {
  ProjectsListResult,
  ProjectsSearchRemoteResult,
  WorktreesBranchesResult,
  WorktreesGcResult,
  WorktreesListResult,
  WorktreesRemoveResult,
  WorktreesSessionOwnersResult,
} from "../../generated/repo/packages/gateway-protocol/src/index.d.ts";
import {
  type Answers,
  digest,
  isRecord,
  optionalText,
  type Params,
  Refusal,
  strings,
  text,
  wait,
  type World,
} from "./kit.ts";

type Project = ProjectsListResult["projects"][number];
type Worktree = WorktreesListResult["worktrees"][number];

const PROJECTS = "/Users/demo/Projects";
const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, 64) || "project";
const lastPart = (path: string) =>
  path.replace(/\.git$|\/+$/gu, "").split(/[/:]/u).at(-1) ?? path;

/** Projects of the Gateway, and the worktrees of their repositories. */
export function projectAnswers({ prepared }: World): Answers {
  let projects: Project[] = [
    {
      id: "openclaw",
      displayName: "openclaw",
      repositoryIdentity: "github.com/openclaw/openclaw",
      repoRoot: `${PROJECTS}/openclaw`,
      originUrl: "https://github.com/openclaw/openclaw.git",
      source: "workspace",
      agentId: "main",
    },
    {
      id: "sample-dashboard",
      displayName: "Sample dashboard",
      repositoryIdentity: "github.com/openclaw-mock/sample-dashboard",
      repoRoot: `${PROJECTS}/sample-dashboard`,
      originUrl: "https://github.com/openclaw-mock/sample-dashboard.git",
      source: "cloned",
    },
    {
      id: "notes",
      displayName: "Notes",
      repoRoot: "/Users/demo/Documents/notes",
      source: "registered",
    },
  ];
  const add = (project: Project): Project => {
    if (projects.some(({ repoRoot }) => repoRoot === project.repoRoot)) {
      throw new Refusal(`"${project.repoRoot}" is already registered.`);
    }
    let id = project.id;
    for (let copy = 2; projects.some((known) => known.id === id); copy++) id = `${project.id}-${copy}`;
    const added = { ...project, id };
    projects = [...projects, added];
    return added;
  };

  const worktreeList = prepared["worktrees.list"];
  let worktrees: Worktree[] =
    isRecord(worktreeList) && Array.isArray(worktreeList.worktrees)
      ? structuredClone(worktreeList.worktrees)
      : [];
  const worktree = (params: Params): Worktree => {
    const id = text(params, "id");
    const found = worktrees.find((entry) => entry.id === id);
    if (!found) throw new Refusal(`worktree "${id}" not found`);
    return found;
  };
  const replace = (changed: Worktree) => {
    worktrees = worktrees.map((entry) => (entry.id === changed.id ? changed : entry));
    return changed;
  };

  return {
    "projects.list": (params) =>
      ({
        projects,
        githubHost: "github.com",
        recents: projects.slice(0, 2).map(({ id, displayName }) => ({
          kind: "project" as const,
          projectId: id,
          displayName,
        })),
        ...(params.includeObserved === true
          ? {
              observedProjects: [
                {
                  name: "homelab",
                  originUrl: "https://github.com/openclaw-mock/homelab.git",
                  checkouts: [{ runnerId: "gateway", path: `${PROJECTS}/homelab` }],
                  lastUsedAt: Date.now() - 86_400_000,
                },
              ],
            }
          : {}),
      }) satisfies ProjectsListResult,
    "projects.add": async (params) => {
      const originUrl = text(params, "gitUrl");
      const displayName = optionalText(params, "name") ?? lastPart(originUrl);
      await wait(800);
      return add({
        id: slug(displayName),
        displayName,
        repoRoot: `${PROJECTS}/${slug(displayName)}`,
        originUrl,
        source: "cloned",
      });
    },
    "projects.register": (params) => {
      const repoRoot = text(params, "path");
      const displayName = optionalText(params, "name") ?? lastPart(repoRoot);
      return add({ id: slug(displayName), displayName, repoRoot, source: "registered" });
    },
    "projects.rename": (params) => {
      const found = projects.find(({ id }) => id === text(params, "projectId"));
      if (!found) throw new Refusal("project not found");
      const renamed = { ...found, displayName: text(params, "name") };
      projects = projects.map((project) => (project === found ? renamed : project));
      return renamed;
    },
    "projects.remove": (params) => {
      const kept = projects.filter(({ id }) => id !== params.id);
      const removed = kept.length < projects.length;
      projects = kept;
      return { removed };
    },
    "projects.searchRemote": (params) => {
      const query = text(params, "query").toLowerCase();
      const remote = (name: string, description: string, isPrivate = false) => ({
        name,
        fullName: `openclaw-mock/${name}`,
        description,
        cloneUrl: `https://github.com/openclaw-mock/${name}.git`,
        webUrl: `https://github.com/openclaw-mock/${name}`,
        defaultBranch: "main",
        private: isPrivate,
      });
      return {
        credential: "configured",
        projects: [
          remote("sample-dashboard", "The dashboard of the examples"),
          remote("homelab", "Configuration of the machines at home", true),
          remote("release-tools", "Scripts around releases"),
        ].filter(({ fullName }) => fullName.includes(query)),
      } satisfies ProjectsSearchRemoteResult;
    },
    "worktrees.list": () => ({ worktrees }) satisfies WorktreesListResult,
    "worktrees.branches": (params) =>
      ({
        branches: [
          { name: "main", kind: "local" },
          { name: "release/2026.8", kind: "local" },
          ...worktrees
            .filter(({ repoRoot }) => repoRoot === params.repoRoot)
            .map(({ branch }) => ({ name: branch, kind: "local" as const })),
          { name: "origin/main", kind: "remote" },
        ],
        defaultBranch: "main",
        headBranch: "main",
        ...(params.includeRepositoryStatus === true ? { repositoryStatus: "git" as const } : {}),
      }) satisfies WorktreesBranchesResult,
    "worktrees.create": async (params) => {
      const repoRoot = text(params, "repoRoot");
      const now = Date.now();
      const name = optionalText(params, "name") ?? `worktree-${digest(String(now)).slice(0, 6)}`;
      if (worktrees.some((entry) => entry.name === name && !entry.removedAt)) {
        throw new Refusal(`A worktree named "${name}" already exists.`);
      }
      await wait(600);
      const created: Worktree = {
        id: `wt-${digest(`${name}${now}`).slice(0, 8)}`,
        name,
        repoFingerprint: digest(repoRoot).slice(0, 16),
        repoRoot,
        path: `${repoRoot}/.openclaw/worktrees/${name}`,
        branch: `openclaw/${name}`,
        baseRef: optionalText(params, "baseRef") ?? "origin/main",
        ownerKind: "manual",
        createdAt: now,
        lastActiveAt: now,
      };
      worktrees = [created, ...worktrees];
      return created;
    },
    "worktrees.remove": (params) => {
      const removed = worktree(params);
      const snapshotRef = `refs/openclaw/snapshots/${removed.name}`;
      replace({ ...removed, removedAt: Date.now(), snapshotRef });
      return { removed: true, snapshotRef } satisfies WorktreesRemoveResult;
    },
    "worktrees.restore": (params) => {
      const { removedAt: _removed, snapshotRef: _snapshot, ...restored } = worktree(params);
      return replace({ ...restored, lastActiveAt: Date.now() });
    },
    "worktrees.gc": async () => {
      await wait(700);
      return {
        removed: [],
        orphansDeleted: 0,
        snapshotsPruned: worktrees.filter(({ removedAt }) => removedAt).length,
        outcome: "completed",
      } satisfies WorktreesGcResult;
    },
    "worktrees.sessionOwners": (params) =>
      ({
        sessions: strings(params.keys).map((key) => ({
          requestedKey: key,
          key,
          agentId: key.split(":")[1] ?? "main",
        })),
      }) satisfies WorktreesSessionOwnersResult,
  };
}
