import {
  CONTROL_UI_SESSION_PULL_REQUESTS_CHANGED_EVENT,
  SESSION_PULL_REQUESTS_SUBSCRIBE_METHOD,
  type ControlUiSessionPullRequest,
} from "@openclaw-src/gateway/control-ui-contract.js";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { GitHubPublicationOptions } from "@ui/lib/sessions/github-publication-owner.ts";
import { describe, expect, it, vi } from "vitest";
import type { LiveHandlers } from "../live-events/testing/live-chat-fixture";
import {
  createChatPaneApplication,
  SESSION_KEY,
  sessionRow,
  settle,
} from "../pane/testing/pane-core-fixture";

const BRANCH = "feature/publication";
const shared = { source: "system-configured" as const, accountId: 1, login: "system-bot" };
const account = { accountId: 2, login: "alice-tools" };
const generation = "bdca439a-e787-4f9f-b5f3-a878c662cc76";
const requestId = "bdca439a-e787-4f9f-b5f3-a878c662cc77";
const publicationOptions: GitHubPublicationOptions = {
  shared,
  personal: {
    state: "connected",
    generation,
    account,
    accessExpiresAtMs: null,
    refreshState: "available",
    pending: null,
  },
  pendingPersonal: null,
  latestShared: null,
};
const confirmation = {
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
const interrupted = {
  result: {
    requestId,
    publisher: { source: "personal" as const, ...account },
    status: "needs_confirmation" as const,
    message: "Review the original publication.",
  },
  confirmation,
};
const repository = { owner: "team", repo: "demo" };
const branch = { ...repository, branch: BRANCH };
const published = {
  requestId,
  publisher: shared,
  status: "published",
  url: "https://github.com/team/demo/pull/1",
  repository: "team/demo",
  branch: BRANCH,
  headCommit: "a".repeat(40),
};
const pullRequest = (state: ControlUiSessionPullRequest["state"], number = 1) => ({
  ...repository,
  number,
  url: `https://github.com/team/demo/pull/${number}`,
  title: `Change ${number}`,
  state,
});
const worktree = { id: "worktree", branch: BRANCH, repoRoot: "/synthetic/repository" };

/** The whole pane, on a session that works in a worktree. */
async function openPane(
  init: {
    handlers?: LiveHandlers;
    row?: Partial<GatewaySessionRow>;
    rows?: GatewaySessionRow[];
    scopes?: string[];
  } = {},
) {
  const application = createChatPaneApplication({
    rows: [
      sessionRow({ status: "done", sharingRole: "owner", worktree, ...init.row }),
      ...(init.rows ?? []),
    ],
    methods: [
      "sessions.github.publish",
      "sessions.github.options",
      SESSION_PULL_REQUESTS_SUBSCRIBE_METHOD,
    ],
    handlers: { "sessions.github.options": () => publicationOptions, ...init.handlers },
  });
  const { hello } = application.gateway.snapshot;
  if (init.scopes) {
    application.publish({
      hello: hello && { ...hello, auth: { role: "operator", scopes: init.scopes } },
    });
  }
  const page = { ...application, ...application.openChatPane() };
  await settle();
  return {
    ...page,
    view: () => page.pane.features.publication.view(),
    tasks: () => page.pane.features.publication.tasks(),
    pushSnapshot: async (snapshot: Record<string, unknown>) => {
      await vi.waitFor(() =>
        expect(application.calls(SESSION_PULL_REQUESTS_SUBSCRIBE_METHOD)).not.toHaveLength(0),
      );
      application.emit(CONTROL_UI_SESSION_PULL_REQUESTS_CHANGED_EVENT, {
        sessions: {
          [SESSION_KEY]: {
            status: "ready",
            rateLimited: false,
            repository,
            pullRequests: [],
            ...snapshot,
          },
        },
      });
      await settle();
    },
  };
}

describe("publishing the branch of a session", () => {
  it.each([
    ["merged", { branch, pullRequests: [pullRequest("merged")] }],
    ["closed", { branch, pullRequests: [pullRequest("closed")] }],
    [
      "left for another branch",
      { branch: { ...branch, branch: "feature/next" }, pullRequests: [pullRequest("open")] },
    ],
  ])("makes room for the next request once the published one is %s", async (_name, snapshot) => {
    const page = await openPane({ handlers: { "sessions.github.publish": () => published } });
    await page.pushSnapshot({ branch });
    await page.view()?.onPublish?.();
    await settle();
    expect(page.view()?.result).toEqual(published);
    for (const state of ["open", "draft"] as const) {
      await page.pushSnapshot({ branch, pullRequests: [pullRequest(state)] });
      expect(page.view()?.result).toEqual(published);
    }

    await page.pushSnapshot(snapshot);

    expect(page.view()?.result).toBeNull();
    expect(page.view()?.onPublish).toBeTypeOf("function");
  });

  it("clears a request that was merged while nobody saw the pane", async () => {
    const page = await openPane({ handlers: { "sessions.github.publish": () => published } });
    await page.pushSnapshot({ branch, pullRequests: [pullRequest("open")] });
    await page.view()?.onPublish?.();
    await settle();
    page.element.presented = false;
    await settle();
    expect(page.view()).toBeUndefined();

    page.element.presented = true;
    await settle();
    expect(page.view()?.result).toEqual(published);
    await page.pushSnapshot({ branch, pullRequests: [pullRequest("merged")] });

    expect(page.view()?.result).toBeNull();
  });

  it.each([
    ["not while the worktree has a branch", { branch }, 0, false],
    ["once the worktree has neither a branch nor a request", {}, 1, true],
  ])(
    "looks for new changes after a rejected push, %s",
    async (_name, snapshot, reads, choosing) => {
      const rejected = {
        result: { requestId, publisher: shared, status: "failed", code: "push_rejected" },
        confirmation: null,
      };
      const page = await openPane({
        handlers: {
          "sessions.github.options": () => ({ ...publicationOptions, latestShared: rejected }),
          "sessions.diff": () => ({ files: [{ path: "a.ts" }] }),
        },
      });
      await page.pushSnapshot({ branch });
      await page.pushSnapshot(snapshot);

      await page.view()?.onNewAction?.();
      await settle();

      expect(page.calls("sessions.diff")).toHaveLength(reads);
      expect(page.view()?.choosingNewPublication).toBe(choosing);
    },
  );

  it("publishes with the account of the reader after a confirmation", async () => {
    const page = await openPane({
      handlers: {
        "sessions.github.publish": () => interrupted.result,
        "sessions.github.status": () => interrupted,
        "sessions.github.confirm": () => ({
          ...published,
          publisher: interrupted.result.publisher,
        }),
      },
    });
    page.view()?.onSelect?.("personal");
    await page.view()?.onPublish?.();
    await settle();
    expect(page.calls("sessions.github.publish")[0]?.params).toMatchObject({
      sessionKey: SESSION_KEY,
      selection: { source: "personal", account, generation },
    });
    expect(page.view()?.confirmation).toEqual(confirmation);

    await page.view()?.onConfirm?.();
    await settle();

    expect(page.calls("sessions.github.confirm")[0]?.params).toMatchObject({
      requestId,
      account,
      generation,
      requestDigest: confirmation.requestDigest,
    });
    expect(page.view()?.result?.status).toBe("published");
  });

  it("keeps the answer to a request that was sent before the pane was hidden", async () => {
    const answer = Promise.withResolvers<unknown>();
    const page = await openPane({ handlers: { "sessions.github.publish": () => answer.promise } });
    void page.view()?.onPublish?.();
    page.element.presented = false;
    await settle();
    answer.resolve(published);
    await settle();

    page.element.presented = true;
    await settle();

    expect(page.view()?.result).toEqual(published);
    expect(page.calls("sessions.github.publish")).toHaveLength(1);
  });

  it.each([
    ["a viewer", { row: { sharingRole: "viewer" as const } }],
    ["a member", { row: { sharingRole: "member" as const } }],
    ["an archived session", { row: { archived: true } }],
  ])("offers nothing to publish to %s", async (_name, init) => {
    const page = await openPane({
      ...init,
      scopes: ["operator.read", "operator.sessions.write"],
    });
    expect(page.view()?.options).toEqual(publicationOptions);
    expect(page.view()?.onPublish).toBeUndefined();
    expect(page.view()?.onSelect).toBeUndefined();
  });

  it.each([
    ["the right to read", { scopes: [] }],
    ["its worktree", { row: { worktreeState: "removed-fresh" as const } }],
  ])("asks nothing about a session without %s", async (_name, init) => {
    const page = await openPane(init);
    expect(page.view()).toBeUndefined();
    expect(page.calls("sessions.github.options")).toHaveLength(0);
  });

  it("follows a run and a right that is withdrawn", async () => {
    const page = await openPane();
    expect(page.view()).toMatchObject({ personalReady: true, canPublishPersonal: true });

    page.host.chatRunId = "run";
    await settle();
    expect(page.view()).toMatchObject({ personalReady: false });

    const { hello } = page.gateway.snapshot;
    page.publish({
      hello: hello && { ...hello, auth: { role: "operator", scopes: ["operator.read"] } },
    });
    await settle();
    expect(page.view()).toMatchObject({ canPublishShared: false, canPublishPersonal: false });
    expect(page.view()?.onPublish).toBeUndefined();
  });

  it("refuses an action of a view that was made before the session changed hands", async () => {
    const page = await openPane();
    const idle = page.view();
    expect(idle?.onPublish).toBeTypeOf("function");

    const session = sessionRow({ status: "done", sharingRole: "viewer", worktree, updatedAt: 9 });
    page.setRows([session]);
    page.emit("sessions.changed", { sessionKey: SESSION_KEY, session });
    await vi.waitFor(() =>
      expect(page.host.sessionsResult?.sessions[0]?.sharingRole).toBe("viewer"),
    );
    void idle?.onPublish?.();
    await settle();

    expect(page.calls("sessions.github.publish")).toHaveLength(0);
  });
});

describe("publications by background sessions", () => {
  const child = (name: string) =>
    sessionRow({
      key: `agent:main:dashboard:${name}`,
      sessionId: name,
      spawnedBy: SESSION_KEY,
      createdSurface: "github-publication",
      updatedAt: 2,
      worktree: { ...worktree, id: name, branch: `feature/${name}` },
    });

  it("asks for the confirmation of each in the conversation that started them", async () => {
    const names = ["one", "two"];
    const confirm = vi.fn((_params: Record<string, unknown>) => published);
    const page = await openPane({
      rows: names.map(child),
      handlers: {
        "sessions.github.options": ({ sessionKey }) => {
          const name = names.find((candidate) => child(candidate).key === sessionKey);
          return {
            ...publicationOptions,
            pendingPersonal: name
              ? {
                  result: { ...interrupted.result, requestId: `request-${name}` },
                  confirmation: { ...confirmation, branch: `feature/${name}` },
                }
              : null,
          };
        },
        "sessions.github.confirm": confirm,
      },
    });
    await vi.waitFor(async () => {
      await settle();
      expect(page.tasks().map((view) => view.confirmation?.branch)).toEqual([
        "feature/one",
        "feature/two",
      ]);
    });

    await page.tasks()[1]?.onConfirm?.();
    await settle();

    expect(confirm).toHaveBeenCalledOnce();
    expect(confirm.mock.calls[0]?.[0]).toMatchObject({
      sessionKey: child("two").key,
      requestId: "request-two",
    });
    expect(page.tasks().map((view) => view.confirmation?.branch)).toEqual(["feature/one"]);
  });
});
