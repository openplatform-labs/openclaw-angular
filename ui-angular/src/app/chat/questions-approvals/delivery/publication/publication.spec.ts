import { computed, runInInjectionContext, signal } from "@angular/core";
import type {
  GitHubPublicationOptions,
  GitHubPublicationView,
} from "@ui/lib/sessions/github-publication-owner.ts";
import { createPageInjector } from "../../../../core/adapters/testing/gateway-fixture";
import {
  account,
  confirmation,
  connected,
  createPublicationOwner,
  generation,
  interrupted,
  options,
  requestId,
  shared,
} from "../testing/publication-owner";
import { publication, sessionBranch } from "../testing/pull-requests";
import { createPublicationControls } from "./publication";
import { createPublicationReview, type PublicationReviewProps } from "./publication-review";
import {
  githubPublicationState,
  resolvePublicationAccounts,
  resolvePublicationAction,
  resolvePublicationDetails,
  showsMobileRefresh,
} from "./publication-view";

const idle = { busy: false };
const published = {
  status: "published" as const,
  requestId,
  publisher: shared,
  repository: "example/original",
  branch: "feature/original",
  headCommit: "b".repeat(40),
  url: "https://github.com/example/original/pull/317",
};
const personal = { source: "personal" as const, account, generation };
const button = (view: GitHubPublicationView, state = idle) => {
  const action = resolvePublicationAction(view, state);
  if (action?.kind !== "button") {
    throw new Error("No button");
  }
  return action;
};

function mount(initial: GitHubPublicationView, mobile = false) {
  const current = signal(initial);
  const presented = signal(true);
  const page = createPageInjector();
  const controls = runInInjectionContext(page, () =>
    createPublicationControls({ publication: current, presented, mobile }),
  );
  const action = computed(() => controls.view()?.action);
  return { current, presented, page, controls, action, view: () => controls.view() };
}

/** Port of the decisions in ui/src/pages/chat/components/chat-github-publication.test.ts. */
describe("publication", () => {
  const disconnected: GitHubPublicationOptions["personal"] = {
    ...connected,
    state: "disconnected",
    account: null,
    generation: null,
  };

  it.each([
    ["unavailable", "No GitHub account is available on the computer running OpenClaw."],
    ["rate_limited", "GitHub’s rate limit is blocking account verification."],
    ["unverified", "Couldn’t verify the shared GitHub account."],
    ["unsupported_workspace", "This session needs its own workspace"],
    [undefined, "Couldn’t verify the publishing account."],
  ] as const)("explains why no account can publish: %s", async (reason, message) => {
    const { view: read, request } = await createPublicationOwner({
      ...options,
      shared: null,
      personal: disconnected,
      ...(reason ? { sharedUnavailableReason: reason } : {}),
    });
    const view = read();
    expect(button(view)).toMatchObject({ action: "publish", disabled: true });
    const details = resolvePublicationDetails(view);
    expect(details?.notes).toHaveLength(1);
    expect(details?.notes[0]).toContain(message);
    expect(details?.refresh?.label).toBe("Refresh publication");
    expect(resolvePublicationDetails(view, true)?.refresh).toBeUndefined();
    expect(showsMobileRefresh(view)).toBe(true);
    expect(request).toHaveBeenCalledOnce();
  });

  it("asks for a personal profile only when no other account is there", async () => {
    const anonymous = (
      await createPublicationOwner({ ...options, shared: null, personal: null })
    ).view();
    expect(resolvePublicationDetails(anonymous)?.notes[1]).toBe(
      "Sign in with a personal profile to use My GitHub.",
    );
    const native = (await createPublicationOwner({ ...options, personal: null })).view();
    expect(resolvePublicationDetails(native)).toBeNull();
    expect(resolvePublicationAccounts(native)).toBeNull();
    expect(button(native)).toMatchObject({ label: "Publish PR", disabled: false });
  });

  it.each([
    [false, "agent-override", "@agent-bot", "@alice-tools"],
    [true, "agent-override", "@agent-bot · Own account", "@agent-bot · My GitHub"],
    [true, "system-configured", "@agent-bot · Shared agent account", "@agent-bot · My GitHub"],
  ] as const)("tells accounts with one name apart: %s (%s)", (sameLogin, source, first, second) => {
    const agent = { source, accountId: 1, login: "agent-bot" };
    const own = { ...account, login: sameLogin ? agent.login : account.login };
    const view = publication({
      options: {
        ...options,
        shared: agent,
        personal: { ...connected, account: own },
        avatarUrls: { shared: "https://avatars.example.test/1" },
      },
      selection: { source: "shared", expected: agent },
      onSelect: vi.fn(),
    });
    const accounts = resolvePublicationAccounts(view);
    expect(accounts).toMatchObject({
      label: "Publication account",
      triggerLabel: "Publication account",
      duplicateLogin: sameLogin,
      disabled: false,
    });
    expect(accounts?.rows.map((row) => [row.source, row.text, row.checked])).toEqual([
      ["shared", first, true],
      ["personal", second, false],
    ]);
    expect(accounts?.rows[0]).toMatchObject({
      avatarUrl: "https://avatars.example.test/1",
      initials: "A",
    });
    expect(resolvePublicationAccounts(view, true)?.triggerLabel).toBe(
      `Publication account: ${accounts?.rows[0]?.label}, @agent-bot`,
    );
  });

  it("warns about the workspace only for the personal account that would publish", () => {
    const warning = [
      "Wait for work to finish and bring it back to the computer running OpenClaw to publish with My GitHub.",
    ];
    const base = { options, onSelect: vi.fn(), personalReady: false };
    const sharedView = publication(base);
    expect(button(sharedView).disabled).toBe(false);
    expect(resolvePublicationDetails(sharedView)).toBeNull();
    const chosen = publication({ ...base, selection: personal });
    expect(button(chosen).disabled).toBe(true);
    expect(resolvePublicationDetails(chosen)).toMatchObject({
      state: "selection",
      headline: undefined,
      more: [],
      notes: warning,
    });
    const sole = publication({ ...base, options: { ...options, shared: null }, selection: null });
    expect(button(sole)).toMatchObject({ label: "Publish as @alice-tools", disabled: true });
    expect(resolvePublicationAccounts(sole)).toBeNull();
    expect(resolvePublicationDetails(sole)?.notes).toEqual(warning);
  });

  it("names each state", () => {
    const result = { requestId, message: "Publication status." };
    const failed = {
      ...result,
      status: "failed" as const,
      code: "unavailable" as const,
      nextAction: "Review and retry.",
      publisher: shared,
    };
    const views = {
      failed: publication({ result: failed, onNewAction: () => {} }),
      requested: publication({ locked: true, result: { ...result, status: "requested" } }),
      confirm: publication({ locked: true, ...interrupted, onConfirm: () => {} }),
      unknown: publication({ locked: true }),
      active: publication({ locked: true, activity: "publish" }),
      error: publication({ error: "Repository write permission is missing.", locked: true }),
    };
    expect(button(views.failed)).toMatchObject({
      action: "new",
      label: "Choose a new publication",
    });
    expect(resolvePublicationDetails(views.failed)).toMatchObject({
      headline: { text: "Couldn’t publish", alert: true },
      more: ["Review and retry."],
      account: { text: "Publish as @system-bot", source: "Shared agent account" },
      refresh: { label: "Refresh publication" },
    });
    expect(button(views.requested)).toMatchObject({
      action: "refresh",
      label: "Check publication",
    });
    expect(resolvePublicationDetails(views.requested)?.headline).toEqual({
      text: "Publication queued",
      alert: false,
    });
    expect(button(views.confirm)).toMatchObject({
      action: "confirm",
      label: "Publish as @alice-tools",
    });
    expect(resolvePublicationDetails(views.confirm)?.confirmation).toMatchObject({
      target: "Pull request: team/demo → main",
      push: "Push: alice/demo · feature/one",
      commits: [{ hash: confirmation.sourceHeadCommit }, { hash: confirmation.workspaceTree }],
    });
    expect(button(views.unknown).label).toBe("Retry publication");
    expect(resolvePublicationDetails(views.unknown)).toMatchObject({
      headline: { text: "Outcome unknown", alert: true },
      more: [expect.stringContaining("it uses the original request and account")],
    });
    expect(button(views.active)).toMatchObject({ label: "Publishing…", disabled: true });
    expect(resolvePublicationDetails(views.active)?.headline?.text).toBe("Publication in progress");
    expect(resolvePublicationDetails(views.error)?.more).toHaveLength(2);
    expect(Object.values(views).map(githubPublicationState)).toEqual([
      "failed",
      "requested",
      "needs_confirmation",
      "unknown",
      "active",
      "unavailable",
    ]);
  });

  it("offers one refresh when the accounts could not be read", () => {
    const view = publication({
      selection: null,
      error: "GitHub publication options timed out.",
      optionsUnavailable: true,
    });
    expect(resolvePublicationAction(view, idle)).toEqual({
      kind: "unavailable",
      label: "Refresh publication",
      tooltip: "Couldn’t load publication status: GitHub publication options timed out.",
      disabled: false,
    });
    expect(resolvePublicationDetails(view)).toBeNull();
    expect(showsMobileRefresh(view)).toBe(true);
  });

  it("offers a retry only to those who may publish", () => {
    const locked = { locked: true, selection: personal };
    expect(
      resolvePublicationAction(publication({ ...locked, onPublish: undefined }), idle),
    ).toBeNull();
    expect(button(publication({ ...locked, personalReady: false }))).toMatchObject({
      label: "Retry publication",
      disabled: true,
    });
  });
});

/** Port of the operations in that test, and of chat-github-publication-readiness.test.tsx. */
describe("publication controls", () => {
  it("is busy until the owner answers", async () => {
    const completion = Promise.withResolvers<void>();
    const onPublish = vi.fn(() => completion.promise);
    const { controls, current, action } = mount(publication({ onPublish }));
    controls.run("confirm");
    controls.run("publish");
    controls.run("publish");
    expect(onPublish).toHaveBeenCalledOnce();
    expect(action()).toMatchObject({ busy: true, disabled: true, label: "Publishing…" });
    current.update((view) => ({
      ...view,
      locked: true,
      result: { status: "requested", requestId, message: "Publication was accepted." },
    }));
    expect(action()).toMatchObject({ action: "refresh", disabled: true });
    completion.resolve();
    await vi.waitFor(() =>
      expect(action()).toMatchObject({ label: "Check publication", disabled: false }),
    );
  });

  it("shows an unexpected failure in place of the actions, and does not repeat them", async () => {
    const onPublish = vi.fn(() => Promise.reject(new Error("Publication action unavailable")));
    const { controls, view } = mount(publication({ onPublish }));
    controls.run("publish");
    await vi.waitFor(() =>
      expect(view()?.failure).toEqual({
        message: "Publication action unavailable",
        retryLabel: "Retry",
      }),
    );
    controls.recover();
    expect(view()?.failure).toBeUndefined();
    expect(view()?.action).toMatchObject({ label: "Publish PR", disabled: false });
    expect(onPublish).toHaveBeenCalledOnce();
  });

  it("forgets the action of a publication that was replaced", async () => {
    const completion = Promise.withResolvers<void>();
    const retired = Promise.withResolvers<void>();
    const { controls, current, view, action } = mount(
      publication({
        readiness: { read: null, retired: retired.promise },
        onPublish: () => completion.promise,
      }),
    );
    controls.run("publish");
    current.set(publication({ activity: "read" }));
    expect(action()).toMatchObject({ label: "Loading…", busy: true });
    current.set(publication());
    expect(action()).toMatchObject({ label: "Publish PR", busy: false });
    completion.reject(new Error("Replaced publication action unavailable"));
    await Promise.resolve();
    await Promise.resolve();
    expect(view()?.failure).toBeUndefined();
  });

  it("consumes a late failure after its view is gone", async () => {
    const completion = Promise.withResolvers<void>();
    const { controls, page, view } = mount(publication({ onPublish: () => completion.promise }));
    controls.run("publish");
    page.destroy();
    completion.reject(new Error("Retired publication action unavailable"));
    await new Promise((resolve) => setTimeout(resolve));
    expect(view()?.failure).toBeUndefined();
  });

  it("chooses an account only while the menu may be open", () => {
    const onSelect = vi.fn();
    const { controls, current, presented } = mount(publication({ options, onSelect }));
    presented.set(false);
    controls.select("personal");
    presented.set(true);
    current.update((view) => ({ ...view, activity: "read" }));
    controls.select("personal");
    expect(onSelect).not.toHaveBeenCalled();
    current.update((view) => ({ ...view, activity: null }));
    controls.select("personal");
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("personal");
  });

  async function mountOwner() {
    const owner = await createPublicationOwner();
    const page = mount(owner.view());
    owner.subscribe(() => page.current.set(owner.view()));
    return { ...page, request: owner.request };
  }

  it("publishes with exactly the account that was chosen", async () => {
    const { controls, current, action, request } = await mountOwner();
    request.mockResolvedValue({
      requestId: "profile-choice",
      status: "requested",
      publisher: { source: "personal", ...account },
    });
    controls.select("personal");
    expect(current().selection?.source).toBe("personal");
    controls.run("publish");
    expect(action()).toMatchObject({ busy: true });
    await vi.waitFor(() => expect(action()).toMatchObject({ label: "Check publication" }));
    expect(
      request.mock.calls.find(([method]) => method === "sessions.github.publish")?.[1],
    ).toEqual({
      sessionKey: "agent:main:one",
      agentId: "main",
      idempotencyKey: expect.any(String),
      selection: personal,
    });
  });

  it("reads the accounts again after a failure, once", async () => {
    const { controls, action, request } = await mountOwner();
    request.mockRejectedValueOnce(new Error("Discovery unavailable"));
    controls.run("refresh");
    await vi.waitFor(() => expect(action()?.kind).toBe("unavailable"));
    controls.run("refresh");
    controls.run("refresh");
    await vi.waitFor(() =>
      expect(action()).toMatchObject({ label: "Publish PR", disabled: false }),
    );
    expect(request).toHaveBeenCalledTimes(3);
  });

  it("makes room for the next publication", () => {
    const onNewAction = vi.fn();
    const { controls, current, action } = mount(publication({ result: published, onNewAction }));
    expect(action()).toEqual({
      kind: "published",
      href: published.url,
      label: "Open PR",
      dismiss: { label: "Dismiss", disabled: false },
    });
    controls.run("new");
    expect(onNewAction).toHaveBeenCalledOnce();
    current.set(publication({ result: published }));
    expect(action()).toMatchObject({ dismiss: undefined });
  });
});

/** Port of ui/src/pages/chat/components/chat-github-publication-mobile.test.ts. */
describe("review of a publication on a phone", () => {
  function review(props: Partial<PublicationReviewProps>) {
    const onDismissBranch = vi.fn();
    const page = createPublicationReview(
      signal({ publication: publication(), presented: true, onDismissBranch, ...props }),
    );
    return { ...page, onDismissBranch };
  }

  it("shows the branch of today, and hides it on request", () => {
    const branch = sessionBranch({ owner: "example", repo: "project", branch: "feature/review" });
    const page = review({ branch });
    expect(page.view().context).toEqual({
      repository: "example/project",
      branch: "feature/review",
      baseBranch: undefined,
      diff: { additions: "+2,819", deletions: "−205" },
    });
    expect(page.view().hide).toEqual({
      text: "Hide",
      label: "Hide feature/review for this session",
      disabled: false,
    });
    page.hideBranch();
    expect(page.onDismissBranch).toHaveBeenCalledExactlyOnceWith(branch);
  });

  it("shows the accepted snapshot rather than the branch of today", () => {
    const branch = sessionBranch({ repo: "checkout", branch: "another-task" });
    const page = review({ branch, publication: publication({ locked: true, ...interrupted }) });
    expect(page.view().context).toEqual({
      repository: "team/demo",
      branch: "feature/one",
      baseBranch: "main",
      diff: undefined,
    });
    expect(page.view().hide).toBeUndefined();
    page.hideBranch();
    expect(page.onDismissBranch).not.toHaveBeenCalled();
    expect(
      review({ branch, publication: publication({ locked: true }) }).view().context,
    ).toBeUndefined();
    expect(
      review({ branch, publication: publication({ result: published }) }).view(),
    ).toMatchObject({
      context: { repository: "example/original", branch: "feature/original" },
      hide: undefined,
    });
  });

  it("tells that the accounts cannot be read, and keeps the branch while work is under way", () => {
    const branch = sessionBranch();
    expect(
      review({
        publication: publication({ optionsUnavailable: true, error: "Connection unavailable" }),
      }).view().unavailable,
    ).toEqual({ title: "Couldn’t load publication status", error: "Connection unavailable" });
    for (const props of [
      { branch, publication: publication({ activity: "read" as const }) },
      { branch, presented: false },
    ]) {
      const page = review(props);
      page.hideBranch();
      expect(page.onDismissBranch).not.toHaveBeenCalled();
    }
  });
});
