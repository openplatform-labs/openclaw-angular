import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { ChatDetailsProps } from "@ui/pages/chat/components/chat-details-types.ts";
import { expect, it, vi } from "vitest";
import type { PaneMobileDestination, PaneMobileHost } from "../../contracts/pane-panels";
import {
  publication,
  pullRequest,
  sessionBranch,
} from "../../questions-approvals/delivery/testing/pull-requests";
import { settle, waitFor } from "../../tools/cards/testing/settle";
import { mountView } from "../../tools/rich-cards/testing/mount-view";
import {
  ChatDetailsMobileHostContent,
  type MobileDetailsBindings,
} from "./chat-details-mobile-host-content";
import { detailsProps, provideDetailsContext } from "./testing/details-fixture";
import { mobileHostDouble } from "./testing/mobile-host-double";
import { screen, words } from "./testing/screen";

/** Port of ui/src/pages/chat/components/chat-details-mobile-content.test.tsx. */
type Outputs = NonNullable<ChatDetailsProps["outputs"]>;

const outputs = (patch: Partial<Outputs> = {}): Outputs => ({
  artifacts: [],
  artifactsError: null,
  dashboard: null,
  dashboardError: null,
  onOpenArtifact: vi.fn(),
  renderArtifactIcon: () => null,
  onViewAll: vi.fn(),
  renderViewAllIcon: () => null,
  ...patch,
});

const snapshot = (pullRequests: ChatDetailsProps["pullRequests"] = []) => ({
  pullRequests: [...(pullRequests ?? [])],
  rateLimited: false,
  status: "ready" as const,
});

async function mountMobileHost(details: ChatDetailsProps, bindings: MobileDetailsBindings = {}) {
  provideDetailsContext();
  const { host: start, navigate } = mobileHostDouble({
    open: true,
    height: 280,
    reservedHeight: 280,
    destination: { area: "details" },
  });
  let host: PaneMobileHost = start;
  const base: MobileDetailsBindings = {
    goal: { connected: false, canAct: false },
    pullRequests: { snapshot: snapshot(details.pullRequests), requestRefresh: () => false },
    ...bindings,
  };
  const view = mountView(ChatDetailsMobileHostContent, {
    details,
    host,
    bindings: base,
    presented: true,
  });
  await settle();
  const query = <T extends HTMLElement>(selector: string) => view.host.querySelector<T>(selector);
  const update = async (inputs: Record<string, unknown>) => {
    view.set(inputs);
    await settle();
  };
  const setHost = async (patch: Partial<PaneMobileHost>) => {
    host = { ...host, ...patch };
    await update({ host });
  };
  return {
    ...screen(view.host),
    view,
    navigate,
    query,
    root: (selector: string) => query(`[data-details-page="root"] ${selector}`),
    update,
    setHost,
    show: (destination: PaneMobileDestination) => setHost({ destination }),
    bind: (patch: MobileDetailsBindings) => update({ bindings: { ...base, ...patch } }),
  };
}

const page = (kind: "people" | "outputs" | "task-progress", title: string) => ({
  area: "details" as const,
  page: { key: kind, title, details: { kind } },
});

it("keeps reading the outputs from the first page to theirs, and only while either is shown", async () => {
  const release = vi.fn();
  const retain = vi.fn(() => release);
  const value = detailsProps({
    outputs: outputs(),
    retainOutputs: retain,
    onShowTaskProgressChange: vi.fn(),
  });
  const view = await mountMobileHost(value);
  expect(retain).toHaveBeenCalledOnce();
  await view.update({ details: { ...value, outputs: outputs({ artifacts: null }) } });
  expect(retain).toHaveBeenCalledOnce();
  expect(release).not.toHaveBeenCalled();
  await view.show(page("task-progress", "Task progress"));
  expect(release).toHaveBeenCalledOnce();
  await view.show({ area: "details" });
  expect(retain).toHaveBeenCalledTimes(2);
  await view.update({ presented: false });
  expect(release).toHaveBeenCalledTimes(2);
  await view.update({ presented: true });
  expect(retain).toHaveBeenCalledTimes(3);
  const releaseReplacement = vi.fn();
  const retainReplacement = vi.fn(() => releaseReplacement);
  await view.update({ details: { ...value, retainOutputs: retainReplacement } });
  expect(release).toHaveBeenCalledTimes(3);
  expect(retainReplacement).toHaveBeenCalledOnce();
  view.view.unmount();
  expect(release).toHaveBeenCalledTimes(3);
  expect(releaseReplacement).toHaveBeenCalledOnce();
});

it("leads from the first page to the page of a row, and back to where it was", async () => {
  const view = await mountMobileHost(detailsProps(), {
    versions: {
      scopeKey: "scope",
      branches: [{ leafEntryId: "leaf", headline: "First draft", messageCount: 2, active: true }],
      query: { status: "ready" },
      branchSwitchDisabledReason: null,
      onBranchSelect: vi.fn(),
      onRetry: vi.fn(),
    },
  });
  const versions = view.root('[data-details-destination="versions"]')!;
  versions.click();
  expect(view.navigate).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({
      area: "details",
      page: expect.objectContaining({ details: { kind: "versions" } }),
      backTo: { area: "details" },
    }),
  );
  await view.update({ presented: false });
  expect(versions.closest("[inert]")).not.toBeNull();
});

it("hides the mobile Subagents section for ordinary subsessions and retains native navigation", async () => {
  const ordinary: GatewaySessionRow = {
    key: "agent:main:acp:coder",
    label: "Coding subsession",
    kind: "direct",
    parentSessionKey: "agent:main:details",
    status: "done",
  };
  const native = { ...ordinary, key: "agent:main:subagent:review", label: "Native review" };
  const open = vi.fn();
  const value = detailsProps({
    subagentSessions: [ordinary],
    subagentSessionsHydrated: true,
    onOpenSubagent: open,
  });
  const view = await mountMobileHost(value);
  expect(view.query('[data-details-group="subagents"]')).toBeNull();
  await view.update({ details: { ...value, subagentSessions: [ordinary, native] } });
  expect(view.view.host.textContent).not.toContain("Coding subsession");
  view.button(/Native review/u).click();
  expect(open).toHaveBeenCalledWith(native.key);
});

it("replaces the People activation owner while retaining the mobile host content", async () => {
  const release = vi.fn();
  const activate = vi.fn(() => release);
  const releaseReplacement = vi.fn();
  const activateReplacement = vi.fn(() => releaseReplacement);
  const mentions = {
    status: "idle" as const,
    error: undefined,
    truncated: false,
    read: () => null,
    request: async () => undefined,
    insert: () => false,
    activate,
  };
  const view = await mountMobileHost(detailsProps());
  const rootPage = () => view.query(".chat-details-mobile-root");
  const root = rootPage();
  expect(root).not.toBeNull();
  await view.bind({ peopleMentions: mentions });
  expect(activate).not.toHaveBeenCalled();
  await view.show(page("people", "People"));
  expect(activate).toHaveBeenCalledOnce();
  for (const status of ["loading", "ready"] as const) {
    await view.bind({ peopleMentions: { ...mentions, status } });
    expect(activate).toHaveBeenCalledOnce();
    expect(release).not.toHaveBeenCalled();
    expect(rootPage()).toBe(root);
  }
  await view.bind({ peopleMentions: { ...mentions, activate: activateReplacement } });
  expect(release).toHaveBeenCalledOnce();
  expect(activateReplacement).toHaveBeenCalledOnce();
  await view.show({ area: "details" });
  expect(releaseReplacement).toHaveBeenCalledOnce();
  expect(rootPage()).toBe(root);
  view.view.unmount();
  expect(release).toHaveBeenCalledOnce();
  expect(releaseReplacement).toHaveBeenCalledOnce();
});

it("links a task PR without claiming an unverified GitHub state", async () => {
  const request = pullRequest();
  const { root, navigate } = await mountMobileHost(
    detailsProps({ displayPullRequests: [{ ...request, state: undefined }] }),
  );
  const link = root("a.chat-pr-mobile__row");
  expect(link?.getAttribute("href")).toBe(request.url);
  expect(link?.hasAttribute("data-state")).toBe(false);
  expect(navigate).not.toHaveBeenCalled();
});

it("describes a failed collection snapshot with no cached pull requests", async () => {
  const { bind, root } = await mountMobileHost(detailsProps());
  await bind({
    pullRequests: {
      snapshot: { pullRequests: [], rateLimited: false, status: "unavailable" },
      requestRefresh: () => false,
    },
  });
  const recovery = root('[data-details-group="pull-requests"] [role="status"]');
  expect(words(recovery?.querySelector("strong"))).toBe("Couldn’t refresh pull request statuses");
});

it("keeps a verified task PR readable without checkout-owned CI actions", async () => {
  const request = pullRequest({ title: "Task PR", headSha: "a".repeat(40) });
  const { navigate, show, root, query } = await mountMobileHost(
    detailsProps({ pullRequests: [], displayPullRequests: [{ ...request, taskOnly: true }] }),
  );
  root(".chat-pr-mobile__row")!.click();
  expect(navigate).toHaveBeenCalledOnce();
  await show(navigate.mock.calls[0]![0]);
  const actions = query('[data-details-page="pull-request"] .chat-pr-mobile__actions');
  expect(actions?.querySelector("a")?.getAttribute("href")).toBe(request.url);
  expect(actions?.textContent).not.toMatch(/Checks|CI monitoring/u);
});

it("describes a failed status refresh on mobile pull request details", async () => {
  const request = pullRequest();
  const view = await mountMobileHost(detailsProps({ pullRequests: [request] }));
  view.root(".chat-pr-mobile__row")!.click();
  await view.show(view.navigate.mock.calls[0]![0]);
  await view.bind({
    pullRequests: {
      snapshot: { pullRequests: [request], rateLimited: false, status: "unavailable" },
      requestRefresh: () => false,
    },
  });
  expect(words(view.query('[data-details-page="pull-request"] [role="status"] strong'))).toBe(
    "Couldn’t refresh this pull request’s status",
  );
});

it("routes current mobile PRs to Checks and rejects hidden or superseded navigation", async () => {
  const request = pullRequest({
    title: "Current PR",
    headSha: "a".repeat(40),
    additions: 1234,
    deletions: 2000,
  });
  const view = await mountMobileHost(
    detailsProps({ pullRequests: [request], pullRequestsSessionId: "session-current" }),
  );
  const { navigate, query } = view;
  const rootRow = view.root(".chat-pr-mobile__row")!;
  expect(words(rootRow.querySelector(".chat-pr-mobile__row-meta"))).toContain("+1,234 −2,000");
  rootRow.click();
  expect(navigate).toHaveBeenCalledOnce();
  const destination = navigate.mock.calls[0]![0];
  expect(destination.page?.details).toEqual({
    kind: "pull-request",
    id: "openclaw/openclaw#103469",
  });
  expect(destination.backTo).toEqual({ area: "details" });
  await view.show(destination);
  expect(words(query(".chat-pr-mobile__diff"))).toMatch(/\+1,234 ?−2,000/u);
  expect(query("openclaw-chat-ci-details")).toBeNull();
  expect(query("openclaw-chat-ci-automation")).toBeNull();

  rootRow.click();
  expect(navigate).toHaveBeenCalledOnce();
  view.button("Checks").click();
  expect(navigate).toHaveBeenCalledTimes(2);
  const checks = navigate.mock.calls[1]![0];
  expect(checks.page?.details).toEqual({
    kind: "pull-request-checks",
    id: "openclaw/openclaw#103469",
  });
  expect(checks.backTo).toBe(destination);
  await view.show(checks);
  const checksPage = query('[data-details-page="pull-request-checks"]')!;
  expect(checksPage.hidden).toBe(false);
  await waitFor(() => expect(checksPage.querySelector("openclaw-chat-ci-details")).not.toBeNull());
  const checksOwner = checksPage.querySelector("openclaw-chat-ci-details");
  expect(query("openclaw-chat-ci-automation")).toBeNull();
  rootRow.click();
  expect(navigate).toHaveBeenCalledTimes(2);

  await view.show(destination);
  expect(checksPage.hidden).toBe(true);
  expect(checksPage.querySelector("openclaw-chat-ci-details")).toBe(checksOwner);
  expect(query("openclaw-chat-ci-automation")).toBeNull();
});

it("dismisses only the current mobile branch after explicit activation", async () => {
  const dismiss = vi.fn();
  const value = detailsProps({
    pullRequestsBranch: sessionBranch({ branch: "feature/current" }),
    githubPublication: publication(),
    onDismissPullRequestsBranch: dismiss,
  });
  const view = await mountMobileHost(value);
  const { navigate, query } = view;
  view.root('[data-details-destination="publication"]')!.click();
  expect(navigate).toHaveBeenCalledOnce();
  const destination = navigate.mock.calls[0]![0];
  await view.show(destination);
  await waitFor(() =>
    expect(view.query('[data-details-page="publication"] .chat-pr-mobile__hide')).not.toBeNull(),
  );
  expect(view.button("Hide feature/current for this session")).toBeTruthy();
  expect(dismiss).not.toHaveBeenCalled();
  const replacement = sessionBranch({ branch: "feature/replacement" });
  let details = { ...value, pullRequestsBranch: replacement };
  await view.update({ details });

  view.button("Hide feature/replacement for this session").click();
  expect(dismiss).toHaveBeenCalledExactlyOnceWith(replacement);
  expect(navigate).toHaveBeenCalledTimes(2);
  expect(navigate).toHaveBeenLastCalledWith(destination.backTo);
  details = { ...details, pullRequestsBranchDismissed: true };
  await view.update({ details });
  await view.show(destination.backTo!);
  expect(query('[data-details-destination="publication"]')).toBeNull();
  expect(query('[data-details-page="publication"]')).toBeNull();

  await view.update({ details: { ...details, githubPublication: publication({ locked: true }) } });
  expect(query('[data-details-destination="publication"]')).not.toBeNull();
  expect(query('[data-details-page="publication"]')).not.toBeNull();
  expect(query(".chat-pr-mobile__hide")).toBeNull();
});
