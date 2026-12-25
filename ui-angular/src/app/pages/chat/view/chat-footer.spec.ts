import type { ProgressCard, SessionGoal, SessionSuggestion } from "@openclaw/gateway-protocol";
import type { SessionsListResult } from "@ui/api/types.ts";
import type { ExecApprovalRequest } from "@ui/app/exec-approval.ts";
import { describe, expect, it, vi } from "vitest";
import type { PaneChatProps } from "../pane";
import { openChatView, SESSION_KEY, sessionRow } from "./testing/chat-view-fixture";

type Publication = PaneChatProps["githubPublicationTasks"][number];

const results = {
  failed: (requestId: string) => ({
    requestId,
    status: "failed" as const,
    code: "unavailable" as const,
    message: "GitHub did not answer.",
    nextAction: "Try again.",
  }),
  needs_confirmation: (requestId: string) => ({
    requestId,
    status: "needs_confirmation" as const,
    message: "Review the original publication.",
  }),
};
const publication = (requestId?: string, status: keyof typeof results = "failed"): Publication => ({
  branch: "feature/one",
  readiness: { read: null, retired: new Promise(() => {}) },
  activity: null,
  canPublishShared: true,
  canPublishPersonal: true,
  locked: false,
  options: null,
  selection: null,
  result: requestId ? results[status](requestId) : null,
  confirmation: null,
  error: null,
  optionsUnavailable: false,
  personalReady: true,
  onRefresh: () => {},
});

const approval = (more: Partial<ExecApprovalRequest> = {}): ExecApprovalRequest => ({
  id: "approval-1",
  kind: "exec",
  request: { command: "ls", nodeId: "node-1" },
  sourceSessionKey: "agent:main:child",
  createdAtMs: 1,
  expiresAtMs: Date.now() + 60_000,
  ...more,
});

/** Where the buttons for the activity of the session lead. */
const destinations = (eligible = false) => ({
  onOpenGoal: vi.fn(),
  onOpenSubagents: vi.fn(),
  onOpenProgress: vi.fn(),
  onOpenPullRequest: vi.fn(),
  publication: { eligible, onOpen: vi.fn() },
});

const branch = { owner: "team", repo: "demo", branch: "feature/one" };
const pullRequest = (number: number, state: "open" | "merged" | "draft") => ({
  owner: "team",
  repo: "demo",
  number,
  state,
  branch: `change-${number}`,
  title: `Change ${number}`,
  url: `https://github.com/team/demo/pull/${number}`,
});

describe("the approval that a run waits for", () => {
  it("stands above the composer, and on a phone in it", async () => {
    const onApprovalDecision = vi.fn();
    const state = {
      inlineApproval: approval(),
      onApprovalDecision,
      approvalPendingCount: 2,
      approvalErrors: new Map([["approval-1", "Try again"]]),
      approvalNodeNames: new Map([["node-1", "Workshop"]]),
      connected: true,
    };
    const { view, show } = await openChatView({ ...state, mobileComposer: false });
    expect(view.footer.approval()).toMatchObject({
      approval: { id: "approval-1" },
      nodeDisplayName: "Workshop",
      pendingCount: 2,
      connected: true,
      error: "Try again",
      variant: "inline",
      presentation: undefined,
    });
    expect(view.footer.mobileApproval()).toBeUndefined();
    view.footer.approval()?.onDecision("approval-1", "deny");
    expect(onApprovalDecision).toHaveBeenCalledWith("approval-1", "deny");

    show({ ...state, mobileComposer: true });
    expect(view.footer.approval()).toBeUndefined();
    expect(view.footer.mobileApproval()).toMatchObject({ presentation: "mobile" });
    show({ ...state, onApprovalDecision: undefined });
    expect(view.footer.approval()).toBeUndefined();
    show({ inlineApproval: undefined });
    expect(view.footer.approval()).toBeUndefined();
  });

  it("names the session that asks", async () => {
    const child = sessionRow({ key: "agent:main:child", label: "Release notes" });
    const sessions: SessionsListResult = {
      ts: 1,
      path: "",
      count: 1,
      defaults: { modelProvider: null, model: null, contextTokens: null },
      sessions: [sessionRow({ status: "running" }), child],
    };
    const { view, show } = await openChatView({
      inlineApproval: approval(),
      onApprovalDecision: vi.fn(),
      sessions,
    });
    expect(view.frame.approvalSourceSession()).toBe(child);
    expect(view.footer.approval()?.sourceSession).toBe(child);
    show({ inlineApproval: approval({ sourceSessionKey: null }), sessions });
    expect(view.frame.approvalSourceSession()).toBeUndefined();
  });
});

describe("publications on GitHub", () => {
  it.each([
    { detailsEnabled: true, mobileComposer: false },
    { detailsEnabled: false, mobileComposer: false },
    { detailsEnabled: true, mobileComposer: true },
    { detailsEnabled: false, mobileComposer: true },
  ])("asks for a fresh confirmation with %o", async (layout) => {
    const state = {
      ...layout,
      githubPublicationTasks: [],
      pullRequestsBranch: branch,
      pullRequests: [],
    };
    const { view, show } = await openChatView({ ...state, githubPublication: publication() });
    expect(view.footer.publications().rows).toEqual([]);
    const waiting = publication("request-1", "needs_confirmation");
    show({ ...state, githubPublication: waiting });
    expect(view.footer.publications()).toEqual({
      rows: [{ key: "request-1", branch: "feature/one", publication: waiting }],
      toggle: undefined,
    });
  });

  it("puts those that wait for an answer first and shows three of many", async () => {
    const { view } = await openChatView({
      githubPublication: undefined,
      githubPublicationTasks: [
        publication("failed-1", "failed"),
        publication("failed-2", "failed"),
        publication("failed-3", "failed"),
        publication("waiting", "needs_confirmation"),
        publication("failed-4", "failed"),
      ],
    });
    const keys = () => view.footer.publications().rows.map(({ key }) => key);
    const toggle = () => view.footer.publications().toggle;
    expect(keys()).toEqual(["waiting", "failed-1", "failed-2"]);
    expect(toggle()).toMatchObject({ expanded: false, label: "+2 more" });
    toggle()?.run();
    expect(keys()).toEqual(["waiting", "failed-1", "failed-2", "failed-3", "failed-4"]);
    expect(toggle()).toMatchObject({ expanded: true, label: "Show less" });
    toggle()?.run();
    expect(keys()).toHaveLength(3);
  });

  it("shows three again after there was none", async () => {
    const githubPublicationTasks = ["1", "2", "3", "4"].map((id) => publication(id));
    const { view, show } = await openChatView({ githubPublicationTasks });
    view.footer.publications().toggle?.run();
    expect(view.footer.publications().rows).toHaveLength(4);
    show({ githubPublicationTasks: [] });
    expect(view.footer.publications()).toEqual({ rows: [], toggle: undefined });
    show({ githubPublicationTasks });
    expect(view.footer.publications().rows).toHaveLength(3);
  });
});

describe("pull requests", () => {
  const state = {
    detailsEnabled: false,
    hideComposerSessionCards: false,
    githubPublication: undefined,
    pullRequestsBranch: branch,
    pullRequests: [pullRequest(1, "merged"), pullRequest(2, "open")],
    mobileActivities: undefined,
  };

  it("stand above the composer only without the details of the session", async () => {
    const { view, show } = await openChatView(state);
    expect(view.footer.pullRequests()).toMatchObject({
      pullRequests: state.pullRequests,
      branch,
      sessionKey: SESSION_KEY,
      status: "ready",
    });
    show({ ...state, detailsEnabled: true });
    expect(view.footer.pullRequests()).toBeUndefined();
    show({ ...state, hideComposerSessionCards: true });
    expect(view.footer.pullRequests()).toBeUndefined();
    show({ ...state, pullRequests: [], pullRequestsBranch: undefined });
    expect(view.footer.pullRequests()).toBeUndefined();
  });

  it("move to the buttons for the activity when there are any", async () => {
    const mobileActivities = destinations();
    const { view } = await openChatView({ ...state, mobileActivities });
    const activities = view.footer.activities();
    expect(activities?.pullRequests?.items.map(({ number }) => number)).toEqual([2, 1]);
    expect(activities?.pullRequests?.onOpen).toBe(mobileActivities.onOpenPullRequest);
    expect(activities?.publication).toBeUndefined();
    expect(view.footer.pullRequests()).toMatchObject({ pullRequests: [], branch });
  });
});

describe("the activity of the session", () => {
  it("has a button for the goal, the work and the subagents", async () => {
    const mobileActivities = destinations();
    const goal: SessionGoal = {
      schemaVersion: 1,
      id: "goal-1",
      objective: "Ship it",
      status: "active",
      createdAt: 1,
      updatedAt: 1,
      tokenStart: 0,
      tokensUsed: 0,
      continuationTurns: 0,
    };
    const selectedSession = sessionRow({ status: "running", goal });
    const { view, show } = await openChatView({
      mobileActivities,
      selectedSession,
      inlineApproval: approval(),
      mobileComposer: true,
    });
    expect(view.footer.activities()).toMatchObject({
      presented: true,
      navigate: false,
      approvalPending: true,
      goal: { value: goal, onOpen: mobileActivities.onOpenGoal },
      progress: undefined,
      subagents: { onOpen: mobileActivities.onOpenSubagents },
    });
    show({ mobileActivities: undefined, selectedSession });
    expect(view.footer.activities()).toBeUndefined();
  });

  it("shows the progress in one place", async () => {
    const progressCard: ProgressCard = {
      sessionKey: SESSION_KEY,
      revision: 1,
      updatedAt: 1,
      markdown: "- [ ] Build",
    };
    const state = { progressCard, detailsEnabled: false, hideComposerSessionCards: false };
    const { view, show } = await openChatView({ ...state, mobileActivities: undefined });
    expect(view.footer.progress().progressCard).toBe(progressCard);
    show({ ...state, mobileActivities: destinations() });
    expect(view.footer.activities()?.progress?.card).toBe(progressCard);
    expect(view.footer.progress()).toEqual({
      progressCard: null,
      progressCardInitialLoading: false,
    });
    show({ ...state, detailsEnabled: true });
    expect(view.footer.progress().progressCard).toBeNull();
  });
});

describe("the props of the composer", () => {
  it("have what the conversation around it decides", async () => {
    const onToggleRealtimeTalk = vi.fn();
    const state = { onToggleRealtimeTalk, suggestionComposer: false, mobileActivities: undefined };
    const page = await openChatView(state);
    const { transcript } = page.mount();
    const { composerProps, frame, elements } = page.view;
    const button = page.element.appendChild(document.createElement("button"));
    const release = elements.scrollToLatest.bind(button);
    expect(composerProps()).toMatchObject({
      sessionKey: SESSION_KEY,
      composerPresented: true,
      mobileActivityPills: undefined,
      onToggleRealtimeTalk,
      onOpenImage: frame.openImage,
    });
    expect(composerProps().displayQueue).toBe(frame.displayQueue());
    expect(composerProps().getTranscriptElement()).toBe(transcript);
    expect(composerProps().getScrollToLatestElement()).toBe(button);
    release();
    expect(composerProps().getScrollToLatestElement()).toBeNull();
    page.show({ ...state, suggestionComposer: true });
    expect(composerProps().onToggleRealtimeTalk).toBeUndefined();
  });

  it("follow the draft while the user types", async () => {
    const { view, pane } = await openChatView();
    const { composerProps } = view;
    expect(composerProps().draft).toBe("");
    pane.chatProps().onDraftChange("Next");
    expect(composerProps().draft).toBe("Next");
  });
});

describe("what else stands at the composer", () => {
  it("lists the messages that others propose", async () => {
    const suggestion: SessionSuggestion = {
      id: "suggestion-1",
      sessionKey: SESSION_KEY,
      agentId: "main",
      text: "Try the other branch",
      state: "pending",
      author: { type: "human", id: "ada" },
      createdAt: 1,
    };
    const { view, show } = await openChatView({
      sessionSuggestions: [suggestion],
      sessionSuggestionRole: "owner",
      canResolveSessionSuggestions: true,
    });
    expect(view.footer.suggestions()).toMatchObject({
      suggestions: [suggestion],
      role: "owner",
      canResolve: true,
    });
    show({ sessionSuggestions: [] });
    expect(view.footer.suggestions()).toBeUndefined();
  });

  it("keeps what a plugin's composer does not have", async () => {
    const banner = {
      kind: "above-composer" as const,
      text: "Pick a model first.",
      actionLabel: "Choose",
      onAction: vi.fn(),
    };
    const state = { canAbort: true, onAbort: vi.fn(), canSend: true, suggestionComposer: false };
    const { view, show } = await openChatView({
      ...state,
      runStatus: null,
      disabledBanner: banner,
    });
    expect(view.footer.companion()).toMatchObject({
      guidance: { text: banner.text },
      canStop: true,
      annotations: true,
      annotationsDisabled: false,
    });
    show({
      ...state,
      canSend: false,
      suggestionComposer: true,
      canAbort: false,
      disabledBanner: { ...banner, presentation: "hidden" },
    });
    expect(view.footer.companion()).toMatchObject({
      guidance: undefined,
      canStop: false,
      annotations: false,
      annotationsDisabled: true,
    });
  });

  it("has the approval and the pull requests also where our composer would show them", async () => {
    const { view } = await openChatView({
      mobileComposer: true,
      mobileActivities: destinations(),
      detailsEnabled: false,
      hideComposerSessionCards: false,
      githubPublication: undefined,
      inlineApproval: approval(),
      onApprovalDecision: vi.fn(),
      pullRequests: [pullRequest(1, "open")],
      pullRequestsBranch: undefined,
    });
    expect(view.footer.approval()).toBeUndefined();
    expect(view.footer.pullRequests()).toBeUndefined();
    expect(view.footer.companion()).toMatchObject({
      approval: { approval: { id: "approval-1" }, presentation: undefined },
      pullRequests: { pullRequests: [{ number: 1 }], sessionKey: SESSION_KEY },
    });
  });

  it("offers the sign-in of the browser only on screen", async () => {
    const { view, pane } = await openChatView({}, { methods: ["browser.request"] });
    expect(view.footer.browserSignIn()).toEqual({ sessionKey: SESSION_KEY });
    pane.setPresented(false);
    expect(view.presented()).toBe(false);
    expect(view.footer.browserSignIn()).toBeUndefined();
  });

  it("offers no sign-in where the gateway has no browser", async () => {
    const { view } = await openChatView();
    expect(view.presented()).toBe(true);
    expect(view.footer.browserSignIn()).toBeUndefined();
  });
});
