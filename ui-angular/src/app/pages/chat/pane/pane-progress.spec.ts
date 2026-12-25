import type { ProgressCard } from "@openclaw/gateway-protocol";
import {
  CONTROL_UI_SESSION_PULL_REQUESTS_CHANGED_EVENT,
  SESSION_PULL_REQUESTS_SUBSCRIBE_METHOD,
  type ControlUiSessionPullRequest,
} from "@openclaw-src/gateway/control-ui-contract.js";
import { describe, expect, it, vi } from "vitest";
import {
  createChatPaneApplication,
  SESSION_KEY,
  sessionRow,
  settle,
} from "./testing/pane-core-fixture";

const cardOf = (revision = 1): ProgressCard => ({
  sessionKey: SESSION_KEY,
  markdown: `Step ${revision}`,
  revision,
  updatedAt: 1_700_000_000_000 + revision,
});

async function openWithCard() {
  let card: ProgressCard | null = cardOf();
  const application = createChatPaneApplication({
    methods: ["progressCard.get"],
    handlers: { "progressCard.get": () => ({ card }) },
  });
  const page = { ...application, ...application.openChatPane() };
  await settle();
  const props = () => page.pane.chatProps();
  return {
    ...page,
    props,
    reads: () => page.calls("progressCard.get").length,
    async publish(next: ProgressCard) {
      card = next;
      page.emit("progressCard.changed", { sessionKey: SESSION_KEY, revision: next.revision });
      await settle();
    },
  };
}

describe("the progress card of a session", () => {
  it("follows the gateway, beside the composer and in the details", async () => {
    const page = await openWithCard();
    expect(page.props().progressCard).toEqual(cardOf(1));
    expect(page.core.detailsProgressCardPresentation()?.card).toEqual(cardOf(1));
    expect(page.reads()).toBe(1);

    await page.publish(cardOf(2));
    expect(page.props().progressCard).toEqual(cardOf(2));
    expect(page.reads()).toBe(2);
  });

  it("is put away until a new card starts, in this pane only", async () => {
    const page = await openWithCard();
    const shown = page.props().progressCard!;
    page.props().onDismissProgressCard?.({ ...shown });
    expect(page.props().progressCard).toBe(shown);
    page.props().onDismissProgressCard?.(shown);
    expect(page.props().progressCard).toBeNull();
    expect(page.core.detailsProgressCardPresentation()?.card).toBe(shown);

    await page.publish(cardOf(2));
    expect(page.props().progressCard).toBeNull();
    expect(page.calls("progressCard.put")).toEqual([]);

    const other = page.openChatPane({ paneId: "other", presentationId: "other" });
    await settle();
    expect(other.pane.chatProps().progressCard).toEqual(cardOf(2));
  });

  it("is read but not shown when the reader switched it off", async () => {
    const page = await openWithCard();
    page.host.settings = { ...page.host.settings, chatShowTaskProgress: false };
    await settle();
    expect(page.props()).toMatchObject({ progressCard: null, progressCardInitialLoading: false });
    await page.publish(cardOf(2));
    expect(page.props().progressCard).toBeNull();

    page.host.settings = { ...page.host.settings, chatShowTaskProgress: true };
    await settle();
    expect(page.props().progressCard).toEqual(cardOf(2));
    expect(page.reads()).toBe(2);
  });

  it("stays on screen while the connection is away, and goes with an archived session", async () => {
    const page = await openWithCard();
    page.disconnect();
    await settle();
    expect(page.props().progressCard).toEqual(cardOf(1));

    page.reconnect();
    page.setRows([sessionRow({ status: "done", archived: true })]);
    await page.sessions.refresh({ force: true });
    await settle();
    expect(page.props().progressCard).toBeNull();
  });

  it("is not read by a hidden pane", async () => {
    const page = await openWithCard();
    page.element.presented = false;
    await page.publish(cardOf(2));
    expect(page.reads()).toBe(1);
    page.element.presented = true;
    await settle();
    expect(page.props().progressCard).toEqual(cardOf(2));
  });
});

const target = { owner: "openclaw", repo: "openclaw" };
const branch = { ...target, branch: "feature/demo" };
const pullRequest = (
  number: number,
  state: ControlUiSessionPullRequest["state"] = "open",
): ControlUiSessionPullRequest => ({
  number,
  ...branch,
  title: `Pull request ${number}`,
  url: `https://github.com/openclaw/openclaw/pull/${number}`,
  state,
});

async function openWithPullRequests() {
  const application = createChatPaneApplication({
    methods: [SESSION_PULL_REQUESTS_SUBSCRIBE_METHOD],
    handlers: { [SESSION_PULL_REQUESTS_SUBSCRIBE_METHOD]: () => ({ subscribed: true }) },
  });
  const page = { ...application, ...application.openChatPane() };
  // The pane watches after its transcript was painted.
  await vi.waitFor(() =>
    expect(page.calls(SESSION_PULL_REQUESTS_SUBSCRIBE_METHOD).at(-1)?.params.sessionKeys).toEqual([
      SESSION_KEY,
    ]),
  );
  const summary = vi.spyOn(page.sessions, "setPullRequestSummary");
  return {
    ...page,
    summary,
    numbers: () => page.pane.chatProps().pullRequests?.map(({ number }) => number),
    async push(snapshot: Record<string, unknown>, key = SESSION_KEY) {
      page.emit(CONTROL_UI_SESSION_PULL_REQUESTS_CHANGED_EVENT, {
        sessions: { [key]: { rateLimited: false, status: "ready", pullRequests: [], ...snapshot } },
      });
      await settle();
    },
  };
}

describe("the pull requests of a session", () => {
  it("are watched, and published for the lists of sessions", async () => {
    const page = await openWithPullRequests();
    await page.push({ branch, pullRequests: [pullRequest(7), pullRequest(8, "merged")] });
    expect(page.numbers()).toEqual([7, 8]);
    expect(page.summary).toHaveBeenLastCalledWith(
      SESSION_KEY,
      expect.objectContaining({ numbers: expect.arrayContaining([7]), state: "open" }),
      expect.anything(),
    );
  });

  it("stay known when an answer is only empty because of a rate limit", async () => {
    const page = await openWithPullRequests();
    const limited = { rateLimited: true, status: "rate-limited" };
    await page.push(limited);
    expect(page.summary).not.toHaveBeenCalled();
    await page.push({ pullRequests: [pullRequest(7)] });
    await page.push(limited);
    expect(page.numbers()).toEqual([7]);
    await page.push({ ...limited, discardPrevious: true });
    expect(page.numbers()).toEqual([]);
    expect(page.summary).toHaveBeenLastCalledWith(SESSION_KEY, undefined, expect.anything());
  });

  it("can be dismissed one by one, and so can the branch", async () => {
    const page = await openWithPullRequests();
    await page.push({ branch, pullRequests: [pullRequest(7), pullRequest(8)] });
    page.pane.chatProps().onDismissPullRequest?.(pullRequest(7));
    expect(page.numbers()).toEqual([8]);
    expect(page.pane.chatProps().pullRequestsBranchDismissed).toBe(false);
    page.pane.chatProps().onDismissPullRequestsBranch?.(branch as never);
    expect(page.pane.chatProps().pullRequestsBranchDismissed).toBe(true);
  });

  it("belong to one connection and one session", async () => {
    const page = await openWithPullRequests();
    await page.push({ pullRequests: [pullRequest(9)] }, "agent:main:another");
    expect(page.numbers()).toEqual([]);
    await page.push({ pullRequests: [pullRequest(7)] });
    expect(page.numbers()).toEqual([7]);
    page.disconnect();
    await settle();
    expect(page.numbers()).toEqual([]);
  });
});
