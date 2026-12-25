import type { GitHubPublicationOptions } from "@ui/lib/sessions/github-publication-owner.ts";

/** The fixtures of ui/src/pages/chat/chat-github-publication.test-support.ts. */
export const shared = { source: "system-configured" as const, accountId: 1, login: "system-bot" };
export const account = { accountId: 2, login: "alice-tools" };
export const generation = "bdca439a-e787-4f9f-b5f3-a878c662cc76";
export const requestId = "bdca439a-e787-4f9f-b5f3-a878c662cc77";
export const connected = {
  state: "connected" as const,
  generation,
  account,
  accessExpiresAtMs: null,
  refreshState: "available" as const,
  pending: null,
};
export const options: GitHubPublicationOptions = {
  shared,
  personal: connected,
  pendingPersonal: null,
  latestShared: null,
};
export const confirmation = {
  account,
  generation,
  requestDigest: "a".repeat(64),
  pushRepository: "alice/demo",
  repository: "team/demo",
  branch: "feature/one",
  baseBranch: "main",
  sourceHeadCommit: "1".repeat(40),
  workspaceTree: "3".repeat(40),
};
export const interrupted = {
  result: {
    requestId,
    publisher: { source: "personal" as const, ...account },
    status: "needs_confirmation" as const,
    message: "Review the original publication.",
  },
  confirmation,
};
