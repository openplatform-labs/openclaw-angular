import { prepareJsdomForCarbon } from "../../../../shared/carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../../../shared/floating/testing/popover-dom";
import { confirmation, interrupted, options, requestId } from "../testing/publication-owner";
import { publication, sessionBranch } from "../testing/pull-requests";
import { renderView } from "../../testing/view-page";
import { ChatPublicationConfirmations } from "./chat-publication-confirmations";
import { GitHubPublicationAction, GitHubPublicationDetails } from "./github-publication";
import { GitHubPublicationMobile } from "./github-publication-mobile";

prepareJsdomForCarbon();
prepareJsdomForPopovers();

const published = {
  requestId,
  status: "published" as const,
  url: "https://github.com/team/demo/pull/7",
  repository: "team/demo",
  branch: "feature/one",
  headCommit: "a".repeat(40),
};

/** Port of what chat-github-publication.test.ts sees in the document. */
describe("actions of a publication", () => {
  it("lets the user choose the account before anything is sent", async () => {
    const onSelect = vi.fn();
    const onPublish = vi.fn();
    const page = await renderView(GitHubPublicationAction, {
      publication: publication({ options, onSelect, onPublish }),
    });
    await page.click(page.button("Publication account"));
    const rows = page.all('[role="menuitemradio"]');
    expect(rows.map((row) => row.getAttribute("aria-label"))).toEqual([
      "@system-bot",
      "@alice-tools",
    ]);
    expect(rows.map((row) => row.getAttribute("aria-checked"))).toEqual(["true", "false"]);
    await page.click(page.button("@alice-tools"));
    expect(onSelect).toHaveBeenCalledExactlyOnceWith("personal");
    expect(onPublish).not.toHaveBeenCalled();
  });

  it("is busy until its answer, and shows an unexpected failure instead of the button", async () => {
    let fail = (_error: Error) => {};
    const onPublish = vi.fn(() => new Promise<void>((_resolve, reject) => (fail = reject)));
    const page = await renderView(GitHubPublicationAction, {
      publication: publication({ onPublish }),
    });
    await page.click(page.button("Publish PR"));
    const button = page.get<HTMLButtonElement>(".chat-pr__create");
    expect(button.disabled).toBe(true);
    expect(button.getAttribute("aria-busy")).toBe("true");
    fail(new Error("The connection was lost"));
    await page.settle();
    expect(page.text(page.get("[role=alert]"))).toBe("The connection was lost Retry");
    await page.click(page.button("Retry"));
    expect(page.button("Publish PR").disabled).toBe(false);
    expect(onPublish).toHaveBeenCalledOnce();
  });

  it("links to the pull request, and starts again on request", async () => {
    const onNewAction = vi.fn();
    const page = await renderView(GitHubPublicationAction, {
      publication: publication({ result: published, onNewAction }),
    });
    expect(page.get<HTMLAnchorElement>("a.chat-pr__create").href).toBe(published.url);
    await page.click(page.get(".chat-pr__dismiss"));
    expect(onNewAction).toHaveBeenCalledOnce();
  });
});

describe("details of a publication", () => {
  it("shows exactly what is confirmed", async () => {
    const page = await renderView(GitHubPublicationDetails, {
      publication: publication({ ...interrupted, onConfirm: vi.fn() }),
    });
    const outcome = page.text(page.get(".chat-pr__publication-outcome"));
    for (const value of [
      confirmation.repository,
      confirmation.baseBranch,
      confirmation.pushRepository,
      confirmation.sourceHeadCommit,
      confirmation.workspaceTree,
    ]) {
      expect(outcome).toContain(value);
    }
    expect(page.get(".chat-pr__publication-headline").getAttribute("role")).toBe("status");
    await page.set({ publication: publication({ error: "Offline" }) });
    expect(page.get(".chat-pr__publication-headline").getAttribute("role")).toBe("alert");
  });
});

/** Port of chat-github-publication-mobile.test.ts. */
describe("publication on a phone", () => {
  it("reviews the target, confirms once and hides the branch", async () => {
    const onConfirm = vi.fn();
    const page = await renderView(GitHubPublicationMobile, {
      publication: publication({ ...interrupted, onConfirm }),
      presented: true,
    });
    expect(page.text(page.get(".github-publication-mobile__context"))).toBe(
      "team/demofeature/onemain",
    );
    expect(document.activeElement).toBe(document.body);
    await page.click(page.get(".github-publication-mobile__actions .chat-pr__create"));
    expect(onConfirm).toHaveBeenCalledOnce();

    const onDismissBranch = vi.fn();
    await page.set({ publication: publication(), branch: sessionBranch(), onDismissBranch });
    await page.click(page.get(".chat-pr-mobile__hide"));
    expect(onDismissBranch).toHaveBeenCalledExactlyOnceWith(sessionBranch());
  });

  it("names both accounts, and offers another read when they are unknown", async () => {
    const onRefresh = vi.fn();
    const page = await renderView(GitHubPublicationMobile, {
      publication: publication({ options, onSelect: vi.fn() }),
      presented: true,
    });
    expect(
      page.get(".github-publication-mobile__account-trigger").getAttribute("aria-label"),
    ).toContain("@system-bot");
    await page.set({
      publication: publication({ optionsUnavailable: true, error: "Offline", onRefresh }),
    });
    expect(page.text(page.get(".github-publication-mobile__unavailable"))).toContain("Offline");
    expect(page.query(".github-publication-mobile__actions")).toBeNull();
    await page.click(page.get(".chat-pr__publication-refresh"));
    expect(onRefresh).toHaveBeenCalledOnce();
  });
});

describe("publications above the composer", () => {
  it("shows each with its branch and the button for the others", async () => {
    const run = vi.fn();
    const waiting = publication({ ...interrupted, onConfirm: vi.fn() });
    const page = await renderView(ChatPublicationConfirmations, {
      publications: {
        rows: [{ key: requestId, branch: confirmation.branch, publication: waiting }],
        toggle: { expanded: false, label: "Show 2 more", run },
      },
    });
    expect(page.get(".chat-pr").dataset["publicationTask"]).toBe(requestId);
    expect(page.text(page.get(".chat-pr__branch"))).toBe("feature/one");
    await page.click(page.button("Show 2 more"));
    expect(run).toHaveBeenCalledOnce();
    expect(waiting.onConfirm).not.toHaveBeenCalled();
  });
});
