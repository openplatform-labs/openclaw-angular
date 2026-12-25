import { runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ControlUiSessionPullRequest } from "@openclaw-src/gateway/control-ui-contract.js";
import type { SessionDisplayPullRequest } from "@ui/lib/session-pull-request-presentation.ts";
import type { GitHubPublicationView } from "@ui/lib/sessions/github-publication-owner.ts";
import { onTestFinished } from "vitest";
import { createPageInjector } from "../../../../core/adapters/testing/gateway-fixture";
import { toastRecorder } from "../../../../pages/chat/composer-state/testing/composer-page";
import { confirmation, options, requestId } from "../testing/publication-owner";
import { publication, pullRequest, sessionBranch } from "../testing/pull-requests";
import { createPullRequestCopy } from "./pull-request-copy";
import { createPullRequestList, type PullRequestListProps } from "./pull-request-list";
import { createPullRequestMenu, type PullRequestMenuProps } from "./pull-request-menu";
import {
  createPullRequestDetail,
  resolvePullRequestCollection,
  resolvePullRequestRecovery,
  type PullRequestDetailProps,
} from "./pull-request-mobile";

const published = (url = pullRequest().url) => ({
  requestId,
  status: "published" as const,
  url,
  repository: "openclaw/openclaw",
  branch: pullRequest().branch,
  headCommit: "a".repeat(40),
});
const failed = {
  requestId,
  status: "failed" as const,
  code: "unavailable" as const,
  message: "GitHub publication failed.",
  nextAction: "Check repository read access before retrying publication.",
};

function mountList(overrides: Partial<PullRequestListProps>) {
  const onDismiss = vi.fn();
  const props = signal<PullRequestListProps>({
    pullRequests: [],
    status: "ready",
    onDismiss,
    ...overrides,
  });
  const list = createPullRequestList(props);
  const view = () => {
    const current = list.view();
    if (!current) {
      throw new Error("Nothing is shown");
    }
    return current;
  };
  return { props, list, view, onDismiss };
}

/** Port of the rows in ui/src/pages/chat/components/chat-pull-requests.test.ts. */
describe("pull requests of a session", () => {
  it("announces their number and their checks, and leaves unknown counts out", () => {
    const { view, props } = mountList({
      pullRequests: [
        pullRequest({ additions: undefined, deletions: 0 }),
        pullRequest({ number: 5, url: "https://github.com/a/b/pull/5", checks: undefined }),
      ],
    });
    expect(view().rows[0]?.diff).toEqual({ additions: undefined, deletions: "−0" });
    expect(view().announcement).toBe("2 pull requests");
    expect(view().checksAnnouncement).toBe(
      "1 pull request with CI: openclaw/openclaw#103469: CI checks passing (5 passed, 0 failed, 0 running, 1 skipped)",
    );
    expect(view().rows.map((row) => row.checks)).toEqual([
      { state: "passing", label: "CI checks passing" },
      { state: "none", label: "CI monitoring" },
    ]);
    props.update((current) => ({ ...current, pullRequests: [] }));
    expect(() => view()).toThrow();
  });

  it("warns about a status that could not be read, also for a merged one", () => {
    const { view, props } = mountList({
      pullRequests: [pullRequest({ state: "merged" })],
      status: "unavailable",
    });
    expect(view().rows[0]).toMatchObject({
      state: "merged",
      icon: "gitMerge",
      stateLabel: "Merged",
      warning:
        "Couldn’t refresh pull request status. If you have a pull request link, check GitHub for the latest.",
    });
    props.update((current) => ({ ...current, status: "rate-limited" }));
    expect(view().rows[0]?.warning).toBeUndefined();
    props.update((current) => ({ ...current, pullRequests: [pullRequest()] }));
    expect(view().rows[0]?.warning).toContain("GitHub is limiting requests.");
  });

  it.each([
    [{ failed: 1, running: 1 }, "failed"],
    [{ running: 1 }, "running"],
    [{}, "passed"],
    [{ passed: 0 }, undefined],
  ] as const)("shows the most important check on the icon: %o", (counts, badge) => {
    const checks = {
      state: "pending" as const,
      passed: 5,
      failed: 0,
      skipped: 1,
      running: 0,
      ...counts,
    };
    const { view, props } = mountList({ pullRequests: [pullRequest({ checks })], compact: true });
    expect(view().rows[0]?.badge).toBe(badge);
    props.update((current) => ({ ...current, status: "unavailable" }));
    expect(view().rows[0]?.badge).toBeUndefined();
  });

  it("hides the publication together with the pull request that it made", () => {
    const onNewAction = vi.fn();
    const own = pullRequest({ state: "merged" });
    const { view, list, props, onDismiss } = mountList({
      pullRequests: [own],
      publication: publication({ result: published(), onNewAction }),
    });
    expect(view().recovery).toBeUndefined();
    props.update((current) => ({
      ...current,
      publication: publication({ result: published(), onNewAction, activity: "read" }),
    }));
    expect(view().rows[0]?.dismiss.disabled).toBe(true);
    list.dismiss(own.url);
    expect(onDismiss).not.toHaveBeenCalled();
    props.update((current) => ({
      ...current,
      publication: publication({ result: published(), onNewAction }),
    }));
    list.dismiss(own.url);
    expect(onDismiss).toHaveBeenCalledExactlyOnceWith(own);
    expect(onNewAction).toHaveBeenCalledOnce();

    // An older publication made another pull request.
    props.update((current) => ({
      ...current,
      publication: publication({
        result: published("https://github.com/openclaw/openclaw/pull/1"),
        onNewAction,
      }),
    }));
    list.dismiss(own.url);
    expect(onNewAction).toHaveBeenCalledOnce();
    list.dismiss("https://github.com/unknown");
    expect(onDismiss).toHaveBeenCalledTimes(2);
  });

  it("keeps a publication that needs attention below the rows", () => {
    const result = (status: "requested" | "publishing" | "needs_confirmation") => ({
      requestId,
      status,
      message: "The original publication still needs attention.",
    });
    const { view, props } = mountList({ pullRequests: [pullRequest({ state: "merged" })] });
    const recovery = (overrides: Partial<GitHubPublicationView>) => {
      props.update((current) => ({ ...current, publication: publication(overrides) }));
      return view().recovery;
    };
    expect(recovery({})).toBeUndefined();
    expect(recovery({ result: failed })).toMatchObject({
      summary: "Review failed publication",
      showsAction: true,
    });
    for (const status of ["requested", "publishing", "needs_confirmation"] as const) {
      expect(
        recovery({
          locked: true,
          result: result(status),
          confirmation: status === "needs_confirmation" ? confirmation : null,
        }),
      ).toMatchObject({ summary: undefined, showsAction: true });
    }
    expect(recovery({ result: published(), error: "Response lost." })).toMatchObject({
      summary: undefined,
      showsAction: false,
    });
    props.update((current) => ({ ...current, publishedOnly: true }));
    expect(view().recovery).toBeUndefined();
  });

  it("shows the branch while it has no pull request", () => {
    const onDismissBranch = vi.fn();
    const branch = sessionBranch({ additions: 12, deletions: 3 });
    const { view, list, props } = mountList({ branch, onDismissBranch });
    expect(view()).toMatchObject({ rows: [], recovery: undefined });
    expect(view().work).toMatchObject({
      state: "branch",
      icon: "gitBranch",
      repository: "openclaw",
      branch: branch.branch,
      diff: { additions: "+12", deletions: "−3" },
      create: {
        href: branch.createUrl,
        text: "Create PR",
        label: `Create PR for ${branch.branch}`,
      },
      dismiss: { label: `Hide ${branch.branch} for this session`, disabled: false },
    });
    props.update((current) => ({ ...current, branch: { ...branch, createUrl: undefined } }));
    expect(view().work?.create).toBeUndefined();
    props.update((current) => ({ ...current, publication: publication({ activity: "publish" }) }));
    expect(view().work).toMatchObject({ create: undefined, dismiss: { disabled: true } });
    list.dismissBranch();
    expect(onDismissBranch).not.toHaveBeenCalled();
    props.update((current) => ({ ...current, publication: publication() }));
    list.dismissBranch();
    expect(onDismissBranch).toHaveBeenCalledOnce();
  });

  it("keeps the outcome of a publication on the row of the branch", () => {
    const { view, props } = mountList({
      branch: sessionBranch(),
      publication: publication({ result: published() }),
    });
    expect(view().work).toMatchObject({
      state: "branch",
      publication: { result: { status: "published" } },
    });
    props.update((current) => ({ ...current, branchDismissed: true }));
    expect(view().work).toMatchObject({
      state: "published",
      icon: "gitPullRequest",
      repository: "openclaw/openclaw",
      branch: pullRequest().branch,
      diff: undefined,
      dismiss: undefined,
    });
    props.update((current) => ({ ...current, publication: publication({ locked: true }) }));
    expect(view().work).toMatchObject({ state: "publication", repository: "Publish PR" });
  });

  it("hides the offer to publish with the branch", () => {
    const offer = publication({
      canPublishPersonal: false,
      options: { ...options, personal: null },
    });
    const { list, view, props } = mountList({ branch: sessionBranch(), publication: offer });
    expect(view().work).toBeDefined();
    props.update((current) => ({ ...current, branchDismissed: true }));
    expect(list.view()).toBeNull();
    props.update((current) => ({
      ...current,
      publication: publication({
        selection: null,
        error: "GitHub publication options timed out.",
        optionsUnavailable: true,
      }),
    }));
    expect(list.view()).toBeNull();
  });

  it("links to the pull request of a task that GitHub was not asked about", () => {
    const task: SessionDisplayPullRequest = {
      ...pullRequest({ title: "Task work" }),
      state: undefined,
      checks: undefined,
      taskOnly: true,
    };
    const { view, props } = mountList({ pullRequests: [task], compact: true });
    expect(view().rows[0]).toMatchObject({
      state: "published",
      title: "Task work",
      linkLabel: `Open PR: openclaw/openclaw#103469 · ${task.branch}`,
      pullRequest: undefined,
      inspectable: false,
      checks: undefined,
    });
    props.update((current) => ({
      ...current,
      pullRequests: [{ ...pullRequest(), taskOnly: true }],
    }));
    expect(view().rows[0]).toMatchObject({ inspectable: false, pullRequest: { number: 103469 } });
  });
});

function clipboard() {
  const writes: PromiseWithResolvers<void>[] = [];
  const writeText = vi.fn((_text: string) => {
    const write = Promise.withResolvers<void>();
    writes.push(write);
    return write.promise;
  });
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  // The fallback for browsers without a clipboard is refused too.
  document.execCommand = () => false;
  const toasts = toastRecorder();
  onTestFinished(() => {
    Reflect.deleteProperty(navigator, "clipboard");
    Reflect.deleteProperty(document, "execCommand");
  });
  return { writes, writeText, toasts: () => toasts().map(({ message }) => message) };
}
const settle = async () => {
  for (let turn = 0; turn < 8; turn += 1) {
    await Promise.resolve();
  }
};

/** Port of ui/src/pages/chat/components/chat-pull-request-copy.test.tsx. */
describe("copying the link of a pull request", () => {
  it("retries a failure, and ignores the answer for a link that is gone", async () => {
    const { writes, writeText } = clipboard();
    const url = signal("https://example.test/first");
    const onCopied = vi.fn();
    const page = createPageInjector();
    const copy = runInInjectionContext(page, () =>
      createPullRequestCopy({ url, presented: () => true, onCopied }),
    );
    void copy.copy();
    void copy.copy();
    expect(writeText).toHaveBeenCalledExactlyOnceWith("https://example.test/first");
    expect(copy.copying()).toBe(true);
    writes[0]?.reject(new Error("Clipboard permission denied"));
    await settle();
    expect([copy.copying(), copy.failed()]).toEqual([false, true]);
    url.set("https://example.test/replacement");
    expect(copy.failed()).toBe(false);
    url.set("https://example.test/first");
    void copy.copy();
    expect([copy.copying(), copy.failed()]).toEqual([true, false]);
    writes[1]?.resolve();
    await settle();
    expect(onCopied).toHaveBeenCalledOnce();
    expect([copy.copying(), copy.failed()]).toEqual([false, false]);

    void copy.copy();
    url.set("https://example.test/second");
    expect(copy.copying()).toBe(false);
    void copy.copy();
    expect(writeText).toHaveBeenLastCalledWith("https://example.test/second");
    writes[2]?.reject(new Error("Retired copy"));
    await settle();
    expect([copy.copying(), copy.failed()]).toEqual([true, false]);
    page.destroy();
    writes[3]?.resolve();
    await settle();
    expect(onCopied).toHaveBeenCalledOnce();
  });
});

describe("menu of a pull request", () => {
  function mountMenu(overrides: Partial<PullRequestMenuProps> = {}) {
    const props = signal<PullRequestMenuProps>({
      url: pullRequest().url,
      pullRequest: pullRequest(),
      inspectable: true,
      status: "ready",
      presented: true,
      dismissDisabled: false,
      ...overrides,
    });
    const onDismiss = vi.fn();
    const focusItem = vi.fn();
    const menu = runInInjectionContext(createPageInjector(), () =>
      createPullRequestMenu({ props, onDismiss, focusItem }),
    );
    TestBed.tick();
    const update = (patch: Partial<PullRequestMenuProps>) => {
      props.update((current) => ({ ...current, ...patch }));
      TestBed.tick();
    };
    return { menu, update, onDismiss, focusItem };
  }

  it("tells the facts and the most important check", () => {
    const { menu, update } = mountMenu();
    expect(menu.view()).toMatchObject({
      page: "home",
      facts: {
        repository: "openclaw/openclaw",
        number: "#103469",
        diff: { label: "Code changes", values: { additions: "+4", deletions: "−3" } },
        state: { value: "Open", icon: "gitPullRequest" },
        warning: undefined,
      },
      checks: { kind: "page", text: "Passed", label: "Checks: Passed 5", rollup: { count: 5 } },
      monitoringLabel: "CI monitoring",
    });
    update({ pullRequest: pullRequest({ checks: undefined }), status: "rate-limited" });
    expect(menu.view()).toMatchObject({
      facts: { warning: "GitHub is limiting updates. PR info may be outdated." },
      checks: { text: "No CI checks reported.", rollup: undefined },
    });
  });

  it.each([
    [pullRequest(), "link", "Checks: Passed 5"],
    [pullRequest({ checks: undefined }), "link", "Open checks on GitHub"],
    [pullRequest({ checksUrl: undefined }), "text", "Checks: Passed 5"],
    [pullRequest({ checks: undefined, checksUrl: undefined }), undefined, undefined],
    [undefined, undefined, undefined],
  ])("does not open the checks of another checkout (%#)", (request, kind, label) => {
    const { menu } = mountMenu({ pullRequest: request, inspectable: false });
    expect(menu.view().checks?.kind).toBe(kind);
    expect(menu.view().checks?.label).toBe(label);
    expect(menu.view().monitoringLabel).toBeUndefined();
    menu.openChanged(true);
    menu.select("checks");
    expect(menu.view().page).toBe("home");
  });

  it("goes to a page and back with the focus, and keeps the page that was read", () => {
    const { menu, focusItem } = mountMenu();
    menu.openChanged(true);
    expect([menu.checksShown(), menu.checksVisited()]).toEqual([false, false]);
    menu.select("checks");
    TestBed.tick();
    expect(menu.view()).toMatchObject({ page: "checks", backLabel: "Back", number: "#103469" });
    expect([menu.checksShown(), menu.monitoringShown()]).toEqual([true, false]);
    expect(focusItem).toHaveBeenLastCalledWith("back");
    expect(menu.escape()).toBe(true);
    TestBed.tick();
    expect(focusItem).toHaveBeenLastCalledWith("checks");
    expect([menu.checksShown(), menu.checksVisited()]).toEqual([false, true]);
    expect(menu.escape()).toBe(false);
    menu.select("monitoring");
    expect(menu.monitoringShown()).toBe(true);
    menu.openChanged(false);
    expect(menu.monitoringShown()).toBe(false);
    menu.openChanged(true);
    expect(menu.view().page).toBe("home");
  });

  it("closes with its row, and does not open while that is hidden", () => {
    const { menu, update } = mountMenu();
    menu.openChanged(true);
    update({ dismissed: true });
    expect(menu.open()).toBe(false);
    menu.openChanged(true);
    update({ dismissed: false });
    expect(menu.open()).toBe(false);
    menu.openChanged(true);
    update({ presented: false });
    update({ presented: true });
    expect(menu.open()).toBe(false);
  });

  it("closes after the link was copied, and stays open when it was not", async () => {
    const { writes, toasts } = clipboard();
    const { menu } = mountMenu();
    menu.openChanged(true);
    menu.select("copy");
    expect(menu.view().copy.disabled).toBe(true);
    writes[0]?.reject(new Error("Denied"));
    await settle();
    expect(menu.open()).toBe(true);
    expect(menu.view().copy).toMatchObject({
      disabled: false,
      error: "Couldn’t copy the PR link. Try Copy PR link again, or choose Open on GitHub.",
    });
    menu.select("copy");
    writes[1]?.resolve();
    await settle();
    expect(menu.open()).toBe(false);
    expect(toasts()).toEqual(["PR link copied"]);
  });

  it("hides the pull request once", () => {
    const { menu, update, onDismiss } = mountMenu({ dismissDisabled: true });
    menu.openChanged(true);
    menu.select("dismiss");
    expect(onDismiss).not.toHaveBeenCalled();
    update({ dismissDisabled: false });
    menu.select("dismiss");
    expect(onDismiss).toHaveBeenCalledOnce();
    expect(menu.open()).toBe(false);
  });
});

describe("pull requests on a phone", () => {
  it("keeps what is known while GitHub does not answer", () => {
    const base = { status: "unavailable" as const, retrying: false };
    expect(resolvePullRequestRecovery({ ...base, status: "ready", hasSnapshot: true })).toBe(
      undefined,
    );
    expect(resolvePullRequestRecovery({ ...base, hasSnapshot: true, retrying: true })).toEqual({
      title: "Couldn’t refresh this pull request’s status",
      hint: undefined,
      retry: { label: "Retry", busy: true },
    });
    const task: SessionDisplayPullRequest = { ...pullRequest({ number: 7 }), state: undefined };
    const shown = resolvePullRequestCollection({
      ...base,
      hasSnapshot: true,
      pullRequests: [pullRequest(), task],
    });
    expect(shown.recovery?.title).toBe("Couldn’t refresh pull request statuses");
    expect(shown.rows.map((row) => [row.number, Boolean(row.pullRequest), row.icon])).toEqual([
      ["#103469", true, "gitPullRequest"],
      ["#7", false, "gitPullRequest"],
    ]);
    const nothing = resolvePullRequestCollection({
      ...base,
      hasSnapshot: false,
      pullRequests: [pullRequest()],
    });
    expect(nothing).toMatchObject({
      recovery: { title: "Couldn’t load pull requests", hint: "Try again." },
      rows: [],
      empty: undefined,
    });
    expect(
      resolvePullRequestCollection({
        status: "ready",
        retrying: false,
        hasSnapshot: true,
        pullRequests: [],
      }).empty?.description,
    ).toBe("No pull requests yet.");
  });

  it("shows one pull request, copies its link, and hides it", async () => {
    const { writes, toasts } = clipboard();
    const onDismiss = vi.fn<(pullRequest: ControlUiSessionPullRequest) => void>();
    const request = pullRequest({ author: { login: "mia" }, changedFiles: 2 });
    const props = signal<PullRequestDetailProps>({
      status: "ready",
      hasSnapshot: true,
      retrying: false,
      pullRequest: request,
      dismissDisabled: true,
      onDismiss,
    });
    const detail = runInInjectionContext(createPageInjector(), () =>
      createPullRequestDetail(props),
    );
    expect(detail.view()).toMatchObject({
      repository: "openclaw/openclaw",
      state: { value: "open", label: "Open" },
      changedFiles: "2 files",
      author: { name: "@mia", initials: "MI" },
      checks: {
        counts: [
          { state: "passed", count: 5 },
          { state: "skipped", count: 1 },
        ],
      },
      hide: { disabled: true },
    });
    detail.hide();
    expect(onDismiss).not.toHaveBeenCalled();
    props.update((current) => ({ ...current, dismissDisabled: false }));
    detail.hide();
    expect(onDismiss).toHaveBeenCalledExactlyOnceWith(request);
    detail.copy();
    expect(detail.view()?.copy.disabled).toBe(true);
    writes[0]?.resolve();
    await settle();
    expect(toasts()).toEqual(["PR link copied"]);
    props.update((current) => ({
      ...current,
      pullRequest: pullRequest({ checks: undefined, checksUrl: undefined }),
    }));
    expect(detail.view()?.checks).toBeUndefined();
    props.update((current) => ({ ...current, hasSnapshot: false, status: "unavailable" }));
    expect(detail.view()).toBeUndefined();
    expect(detail.recovery()?.title).toBe("Couldn’t load pull request");
  });
});
