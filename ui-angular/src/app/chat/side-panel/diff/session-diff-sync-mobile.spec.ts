import { inputBinding, signal } from "@angular/core";
import { describe, expect, it, vi } from "vitest";
import { flush } from "../../tools/cards/testing/settle";
import { mountView } from "../files/testing/workspace-views";
import { ReviewFilename } from "./review-filename";
import type { SessionDiffProps } from "./session-diff-model";
import { SessionDiffSyncMobile } from "./session-diff-sync-mobile";
import { mountPanel, prepareDiffPage, result, waitFor } from "./testing/diff-page";

prepareDiffPage();

describe("the page that gets the changes on another computer", () => {
  it("is empty until everything it needs is known", () => {
    const data = signal<{ root: string; branch: string; command: string } | null>(null);
    const { element } = mountView(SessionDiffSyncMobile, [inputBinding("data", data)]);
    expect(element.textContent?.trim()).toBe("");
    data.set({ root: "/work", branch: "", command: "git fetch" });
    flush();
    expect(element.textContent?.trim()).toBe("");
    data.set({ root: "/work", branch: "feature/a", command: "git fetch -- /work" });
    flush();
    expect(element.querySelector("pre")?.textContent).toBe("git fetch -- /work");
    expect([...element.querySelectorAll(".values code")].map((code) => code.textContent)).toEqual([
      "/work",
      "feature/a",
    ]);
  });

  it("wraps the command on demand", () => {
    const data = signal({ root: "/work", branch: "feature/a", command: "git fetch -- /work" });
    const { element, button } = mountView(SessionDiffSyncMobile, [inputBinding("data", data)]);
    const toggle = element.querySelector<HTMLElement>("button[aria-pressed]");
    expect(toggle?.getAttribute("aria-pressed")).toBe("false");
    toggle?.click();
    flush();
    expect(toggle?.getAttribute("aria-pressed")).toBe("true");
    expect(element.querySelector("pre")?.classList.contains("wrap")).toBe(true);
    expect(button("Copy sync command")).toBeTruthy();
  });

  it("opens from the menu of the phone layout, for the control that has the menu", async () => {
    const openPage = vi.fn<NonNullable<SessionDiffProps["onOpenMobilePage"]>>();
    const { choose, get, settled } = mountPanel({
      mobile: true,
      onOpenMobilePage: openPage,
      loader: async () => ({ ...result("feature/a"), root: "/work" }),
    });
    await settled();
    const trigger = get('[aria-label="Change view options"]');
    await choose('[aria-label="Change view options"]', "sync");
    await waitFor(() => expect(openPage).toHaveBeenCalledTimes(1));
    const [page, from] = openPage.mock.calls[0] ?? [];
    expect(page).toMatchObject({ key: "session-diff-sync", title: "Sync locally" });
    expect(from).toBe(trigger);
  });
});

describe("the name of a file", () => {
  it.each([
    ["report.md", "report", ".md"],
    ["types.d.ts", "types", ".d.ts"],
    ["backup.tar.gz", "backup", ".tar.gz"],
    [".gitignore", ".gitignore", undefined],
    ["Makefile", "Makefile", undefined],
  ])("keeps the extension of %s", (name, stem, extension) => {
    const { element } = mountView(ReviewFilename, [inputBinding("name", () => name)]);
    expect(element.querySelector(".session-diff__basename")?.textContent).toBe(stem);
    expect(element.querySelector(".session-diff__extension")?.textContent).toBe(extension);
  });
});
