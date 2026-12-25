import { prepareJsdomForCarbon } from "../../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../../shared/floating/testing/popover-dom";
import { createDeliveryGateway } from "../testing/delivery-gateway";
import { checkDetails, pullRequest } from "../testing/pull-requests";
import { renderView } from "../../testing/view-page";
import {
  ChatPullRequestMobileChecks,
  ChatPullRequestMobileCollection,
  ChatPullRequestMobileDetail,
} from "./chat-pull-request-mobile";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

/** Port of the phone pages in chat-pull-requests.test.ts. */
describe("pull requests on a phone", () => {
  it("opens a known one, and links to one without its facts", async () => {
    const open = vi.fn();
    const known = pullRequest();
    const page = await renderView(ChatPullRequestMobileCollection, {
      pullRequests: [known, { ...pullRequest({ number: 5 }), state: undefined }],
      status: "ready",
      hasSnapshot: true,
    });
    page.view.open.subscribe(open);
    expect(page.all(".chat-pr-mobile__row").map((row) => row.tagName)).toEqual(["BUTTON", "A"]);
    expect(page.text(page.get(".chat-pr-mobile__row-meta"))).toBe("openclaw · #103469 · +4 −3");
    await page.click(page.get("button.chat-pr-mobile__row"));
    expect(open).toHaveBeenCalledExactlyOnceWith(known);
  });

  it("explains an empty and an unread list, and reads again once", async () => {
    const retry = vi.fn();
    const page = await renderView(ChatPullRequestMobileCollection, {
      pullRequests: [],
      status: "ready",
      hasSnapshot: true,
    });
    page.view.retry.subscribe(retry);
    expect(page.query("app-panel-empty-state")).not.toBeNull();
    await page.set({ status: "unavailable", hasSnapshot: false });
    expect(page.query(".chat-pr-mobile__recovery--empty")).not.toBeNull();
    await page.click(page.get(".chat-pr-mobile__retry"));
    expect(retry).toHaveBeenCalledOnce();
    await page.set({ retrying: true });
    expect(page.get<HTMLButtonElement>(".chat-pr-mobile__retry").disabled).toBe(true);
  });

  it("shows one with its checks, and only the pages that exist", async () => {
    const dismiss = vi.fn();
    const request = pullRequest({ changedFiles: 3, author: { login: "octo-cat" } });
    const page = await renderView(ChatPullRequestMobileDetail, {
      pullRequest: request,
      status: "ready",
      hasSnapshot: true,
    });
    page.view.dismiss.subscribe(dismiss);
    expect(page.text(page.get(".chat-pr-mobile__diff"))).toContain("+4");
    expect(page.text(page.get(".chat-pr-mobile__author"))).toBe("OC@octo-cat");
    const labels = () => page.all(".chat-pr-mobile__actions > *").map((node) => page.text(node));
    expect(labels()).toEqual(["Open on GitHub", "Copy PR link", "Hide"]);
    const onOpenChecks = vi.fn();
    await page.set({ onOpenChecks });
    await page.click(page.button("Checks"));
    expect(onOpenChecks).toHaveBeenCalledOnce();
    await page.click(page.get(".chat-pr-mobile__hide"));
    expect(dismiss).toHaveBeenCalledExactlyOnceWith(request);
  });

  it("reads the jobs only when the page is on screen", async () => {
    const harness = createDeliveryGateway();
    harness.request.mockResolvedValue(checkDetails());
    const page = await renderView(ChatPullRequestMobileChecks, {
      pullRequest: pullRequest({ headSha: "a".repeat(40) }),
      gateway: harness.gateway,
      sessionKey: "agent:main:main",
      status: "ready",
      hasSnapshot: true,
      presented: false,
    });
    expect(page.query("openclaw-chat-ci-details")).toBeNull();
    await page.set({ presented: true });
    expect(harness.request).toHaveBeenCalledOnce();
    expect(page.all(".chat-ci__job")).toHaveLength(4);
  });
});
