import type { PullRequestListProps } from "../pull-requests";
import { prepareJsdomForCarbon } from "../../../../shared/carbon/testing/jsdom";
import { press } from "../../../../shared/floating/testing/fixture";
import { prepareJsdomForPopovers } from "../../../../shared/floating/testing/popover-dom";
import { createDeliveryGateway } from "../testing/delivery-gateway";
import { confirmation, interrupted, requestId } from "../testing/publication-owner";
import { checkDetails, publication, pullRequest, sessionBranch } from "../testing/pull-requests";
import { renderView } from "../../testing/view-page";
import { ChatPullRequests } from "./chat-pull-requests";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

const failed = {
  requestId,
  status: "failed" as const,
  code: "unavailable" as const,
  message: "GitHub publication failed.",
  nextAction: "Check repository read access before retrying publication.",
};

async function mount(overrides: Partial<PullRequestListProps>) {
  const harness = createDeliveryGateway();
  harness.request.mockImplementation(async (method) =>
    method === "controlUi.sessionPullRequests.checks"
      ? checkDetails()
      : method === "cron.status"
        ? { enabled: true, triggersEnabled: true, jobs: 0 }
        : { jobs: [], total: 0, limit: 200, offset: 0, hasMore: false, nextOffset: null },
  );
  const onDismiss = vi.fn();
  let props: PullRequestListProps = {
    pullRequests: [],
    status: "ready",
    gateway: harness.gateway,
    sessionKey: "agent:main:main",
    sessionId: "session-one",
    onDismiss,
    ...overrides,
  };
  const page = await renderView(ChatPullRequests, { props });
  return {
    ...page,
    harness,
    onDismiss,
    update: (next: Partial<PullRequestListProps>) =>
      page.set({ props: (props = { ...props, ...next }) }),
    reads: () =>
      harness.request.mock.calls.filter(
        ([method]) => method === "controlUi.sessionPullRequests.checks",
      ).length,
  };
}
const request = pullRequest({ headSha: "a".repeat(40) });

/** Port of what chat-pull-requests.test.ts and its browser tests see in the document. */
describe("rows of pull requests", () => {
  it("shows nothing without work, and keeps a row while its facts change", async () => {
    const page = await mount({});
    expect(page.query(".chat-prs")).toBeNull();
    await page.update({ pullRequests: [request] });
    const row = page.get(".chat-pr");
    expect(row.dataset["state"]).toBe("open");
    expect(page.text(page.get(".chat-pr__number"))).toBe("openclaw/openclaw#103469");
    expect(page.text(page.get(".chat-pr__diff"))).toBe("+4−3");
    expect(page.all('[role="status"]').map((node) => page.text(node))).toContain("1 pull request");
    await page.update({ pullRequests: [{ ...request, title: "Refreshed" }] });
    expect(page.get(".chat-pr")).toBe(row);
    expect(page.get(".chat-pr__link").getAttribute("aria-label")).toContain("Refreshed");
    await page.click(page.get(".chat-pr__dismiss"));
    expect(page.onDismiss).toHaveBeenCalledOnce();
  });

  it("opens the CI menu once and reads only while it is open", async () => {
    const page = await mount({ pullRequests: [request] });
    const pill = page.get(".chat-pr__checks");
    expect(pill.dataset["checks"]).toBe("passing");
    expect(page.query("openclaw-chat-ci-details")).toBeNull();
    expect(page.reads()).toBe(0);
    await page.toggle(".chat-pr__checks", true);
    expect(page.get(".chat-pr__checks-overlay").matches(":popover-open")).toBe(true);
    const details = page.get("openclaw-chat-ci-details");
    expect(page.query("openclaw-chat-ci-automation cds-checkbox")).not.toBeNull();
    expect(page.reads()).toBe(1);

    await page.toggle(".chat-pr__checks", false);
    expect(page.get(".chat-pr__checks-overlay").matches(":popover-open")).toBe(false);
    await page.toggle(".chat-pr__checks", true);
    expect(page.get("openclaw-chat-ci-details")).toBe(details);
  });

  it("keeps the CI menu beside a draft, and closes it with Escape or its surface", async () => {
    const page = await mount({ pullRequests: [request] });
    const draft = document.createElement("textarea");
    document.body.append(draft);
    const isOpen = () => page.get(".chat-pr__checks-overlay").matches(":popover-open");
    await page.toggle(".chat-pr__checks", true);
    draft.focus();
    await page.settle();
    expect(isOpen()).toBe(true);
    page.get(".chat-pr__checks-pill").focus();
    press("Escape");
    await page.settle();
    expect(isOpen()).toBe(false);
    expect(page.get<HTMLDetailsElement>(".chat-pr__checks").open).toBe(false);

    await page.toggle(".chat-pr__checks", true);
    await page.update({ presented: false });
    expect(isOpen()).toBe(false);
    await page.update({ presented: true });
    expect(isOpen()).toBe(true);
    await page.update({ dismissed: true });
    expect(page.get<HTMLDetailsElement>(".chat-pr__checks").open).toBe(false);
    draft.remove();
  });

  it("warns about facts that can be out of date", async () => {
    const page = await mount({ pullRequests: [request], status: "rate-limited" });
    expect(page.get(".chat-pr__warning").getAttribute("aria-label")).toContain(
      "GitHub is limiting requests.",
    );
  });
});

/** Port of the menu in chat-pull-request-actions.tsx. */
describe("menu of a pull request", () => {
  const names = (page: Awaited<ReturnType<typeof mount>>) =>
    page.all('[role="menu"] [role="menuitem"]').map((item) => item.getAttribute("aria-label"));

  it("goes through its pages with the focus, and back with Escape", async () => {
    const page = await mount({ pullRequests: [request], compact: true });
    expect(page.query(".chat-pr__badge--passed")).not.toBeNull();
    const trigger = page.get(".chat-pr__actions-trigger");
    await page.click(trigger);
    expect(names(page)).toEqual([
      "Checks: Passed 5",
      "Open on GitHub",
      "Copy PR link",
      "CI monitoring",
      "Hide",
    ]);
    expect(page.text(page.get(".chat-pr-menu__repository"))).toBe("openclaw/openclaw#103469");

    await page.click(page.button("Checks: Passed 5"));
    expect(names(page)).toEqual(["Back", "Open checks on GitHub"]);
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Back");
    expect(page.reads()).toBe(1);
    const jobs = page.get("openclaw-chat-ci-details");
    press("Escape");
    await page.settle();
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Checks: Passed 5");
    expect(page.get("openclaw-chat-ci-details")).toBe(jobs);
    expect(page.get(".chat-pr-menu__page").hidden).toBe(true);

    await page.click(page.button("CI monitoring"));
    expect(page.all('[role="switch"]')).toHaveLength(3);
    press("Escape");
    await page.settle();
    press("Escape");
    await page.settle();
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });

  it("hides the pull request, and offers only links without its facts", async () => {
    const page = await mount({ pullRequests: [request], compact: true });
    await page.click(page.get(".chat-pr__actions-trigger"));
    await page.click(page.button("Hide"));
    expect(page.onDismiss).toHaveBeenCalledOnce();
    await page.update({
      pullRequests: [{ ...request, state: undefined, checks: undefined, taskOnly: true }],
    });
    await page.click(page.get(".chat-pr__actions-trigger"));
    expect(names(page)).toEqual(["Open on GitHub", "Copy PR link", "Hide"]);
    expect(page.query(".chat-pr-menu--compact")).not.toBeNull();
  });

  it("closes when its surface leaves the screen", async () => {
    const page = await mount({ pullRequests: [request], compact: true });
    await page.click(page.get(".chat-pr__actions-trigger"));
    await page.update({ presented: false });
    expect(page.get(".chat-pr__actions-trigger").getAttribute("aria-expanded")).toBe("false");
  });
});

describe("work without a pull request", () => {
  it("links to the page of GitHub that creates it, and can be hidden", async () => {
    const onDismissBranch = vi.fn();
    const onOpenSessionDiff = vi.fn();
    const page = await mount({ branch: sessionBranch(), onDismissBranch, onOpenSessionDiff });
    expect(page.get(".chat-pr").dataset["state"]).toBe("branch");
    expect(page.get<HTMLAnchorElement>("a.chat-pr__create").href).toBe(sessionBranch().createUrl);
    await page.click(page.get("button.chat-pr__diff"));
    expect(onOpenSessionDiff).toHaveBeenCalledOnce();
    await page.click(page.get(".chat-pr__dismiss"));
    expect(onDismissBranch).toHaveBeenCalledExactlyOnceWith(sessionBranch());
  });

  it("publishes only when its button is pressed", async () => {
    const onPublish = vi.fn();
    const page = await mount({ branch: sessionBranch(), publication: publication({ onPublish }) });
    expect(document.activeElement).toBe(document.body);
    expect(onPublish).not.toHaveBeenCalled();
    await page.click(page.button("Publish PR"));
    expect(onPublish).toHaveBeenCalledOnce();
  });

  it("keeps a failure as history and a question open below the rows", async () => {
    const page = await mount({
      pullRequests: [request],
      publication: publication({ result: failed, onNewAction: vi.fn() }),
    });
    expect(page.get<HTMLDetailsElement>(".chat-pr__publication-history").open).toBe(false);
    expect(page.text(page.get(".chat-pr__publication-history"))).toContain(failed.nextAction);
    const onConfirm = vi.fn();
    await page.update({ publication: publication({ ...interrupted, onConfirm }) });
    expect(page.query(".chat-pr__publication-history")).toBeNull();
    expect(page.text(page.get(".chat-pr__publication-recovery"))).toContain(
      confirmation.repository,
    );
    expect(document.activeElement).toBe(document.body);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
