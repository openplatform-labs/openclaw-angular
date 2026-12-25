import { signal } from "@angular/core";
import { createDeferredCore } from "@openclaw-src/shared/deferred.ts";
import type { TemplatePackagePreview } from "@ui/pages/templates/creator-publication.ts";
import { describe, expect, it, vi } from "vitest";
import { createRoot, flush, waitForSettled } from "../../agents/state/testing/page-root";
import {
  createTemplateReviewCard,
  type TemplateReviewCard,
  type TemplateReviewData,
} from "./template-review-card";
import {
  createCreatorFixture,
  openCreatorReview,
  pluginSummary,
  reviewed,
  skillContent,
} from "./testing/creator-fixture";

function mountCard(
  data: TemplateReviewData = reviewed,
  readPackagePreview: () => Promise<TemplatePackagePreview | null> = () => Promise.resolve(null),
) {
  const review = signal(data);
  const read = vi.fn(readPackagePreview);
  return {
    review,
    read,
    card: createRoot(() => createTemplateReviewCard({ review, readPackagePreview: read })),
  };
}

const openSection = (card: TemplateReviewCard, title: string) => {
  const section = card.overview()?.sections.find((candidate) => candidate.title === title);
  expect(section, title).toBeDefined();
  section!.open();
};
const openRow = (card: TemplateReviewCard, label: string) => {
  const row = card.contents()?.rows.find((candidate) => candidate.label === label);
  expect(row, label).toBeDefined();
  row!.open();
};

describe("Template review card", () => {
  it("walks from the overview to one file and back", () => {
    const { card } = mountCard();
    expect(card.title()).toBe("Research Brief");
    expect(card.backLabel()).toBeNull();
    expect(card.contents()).toBeNull();
    expect(card.overview()?.sections.map(({ kind, names, count }) => [kind, names, count])).toEqual(
      [
        ["file", "CLAW.md, workspace/AGENTS.md", 2],
        ["skill", "Release notes", 1],
        ["plugin", "GitHub", 1],
        ["mcp", "Docs", 1],
        ["automation", "Morning brief", 1],
      ],
    );
    const start = card.navigation();
    openSection(card, "Workspace files");
    expect(card.navigation()).toBe(start + 1);
    expect(card.overview()).toBeNull();
    expect(card.backLabel()).toBe("Back to Template");
    expect(card.contents()).toMatchObject({
      hint: "Instructions and reference material.",
      rows: [
        { label: "AGENTS.md", icon: "botText", summary: reviewed.items[0]!.detail },
        { label: "TOOLS.md", icon: "wrench" },
      ],
    });
    card.contents()!.viewAll!();
    expect(card.title()).toBe("Package files");
    expect(card.contents()?.viewAll).toBeNull();
    openRow(card, "CLAW.md");
    expect(card.title()).toBe("CLAW.md");
    expect(card.details()).toMatchObject({
      kind: "file",
      path: "CLAW.md",
      content: expect.stringContaining("supplied repository"),
      note: null,
    });
    expect(card.backLabel()).toBe("Back to contents");
    card.back();
    expect(card.title()).toBe("Package files");
    card.back();
    expect(card.title()).toBe("Workspace files");
    card.back();
    expect(card.title()).toBe("Research Brief");
  });

  it("lists optional scripts of a draft apart from its files", () => {
    const files = [
      { path: "template-scripts/setup.sh", content: "echo ready" },
      { path: "template-scripts/guide.md", content: "Guide", workspacePaths: ["AGENTS.md"] },
      { path: "assets/icon.png", workspacePaths: ["avatars/avatar.png"] },
    ];
    const { card } = mountCard({ ...reviewed, files });
    openSection(card, "Optional scripts");
    expect(card.contents()?.rows.map((row) => row.label)).toEqual(["setup.sh"]);
    openRow(card, "setup.sh");
    expect(card.details()).toMatchObject({
      path: "setup.sh",
      content: "echo ready",
    });
    card.back();
    card.back();
    openSection(card, "Workspace files");
    card.contents()!.viewAll!();
    openRow(card, "assets/icon.png");
    expect(card.details()).toEqual({
      kind: "file",
      path: "assets/icon.png",
      content: null,
      note: "This preview isn’t available.",
    });

    // An archive does not say who made it, so its scripts stay among the files.
    const { displayName, description } = reviewed;
    const archive = mountCard({ displayName, description, items: [], files });
    expect(archive.card.overview()?.sections).toMatchObject([
      { kind: "file", names: files.map((file) => file.path).join(", ") },
    ]);
  });

  it("leaves out items that the author excluded", () => {
    const { card } = mountCard({
      ...reviewed,
      items: reviewed.items.map((item) => ({ ...item, included: item.kind === "mcp" })),
    });
    expect(card.overview()?.sections.map((section) => section.kind)).toEqual(["file", "mcp"]);
  });

  it("shows the connection of a server in words", () => {
    const { card } = mountCard();
    openSection(card, "MCP servers");
    expect(card.contents()?.rows[0]?.summary).toBe("https://example.test/mcp");
    openRow(card, "Docs");
    expect(card.details()).toEqual({
      kind: "connection",
      properties: [
        { label: "Server", value: "Docs" },
        { label: "Transport", value: "Streamable HTTP" },
        { label: "Endpoint", value: "https://example.test/mcp" },
        { label: "Authentication", value: "OAuth · Sign-in required" },
      ],
    });
  });

  it("keeps working with server details it cannot read", () => {
    const { card } = mountCard({
      ...reviewed,
      items: [{ id: "mcp:x", kind: "mcp", label: "X", detail: "not json", included: true }],
    });
    openSection(card, "MCP servers");
    expect(card.contents()?.rows).toMatchObject([{ label: "X", summary: "" }]);
    openRow(card, "X");
    expect(card.details()).toMatchObject({ properties: [{ label: "Server", value: "X" }] });
  });

  it("shows schedule, session and prompt of an automation", () => {
    const { card } = mountCard();
    openSection(card, "Automations");
    expect(card.contents()?.rows[0]?.summary).toMatch(/ · America\/Los_Angeles$/u);
    openRow(card, "Morning brief");
    expect(card.details()).toMatchObject({
      kind: "automation",
      name: "Morning brief",
      installation: "Separate session · Paused when installed",
      message: expect.stringContaining("concise morning brief"),
    });
  });

  it("reads a package preview when its item opens, again on retry, and ignores a closed one", async () => {
    const first = createDeferredCore<TemplatePackagePreview | null>();
    const replies = [first.promise, Promise.reject(new Error("offline"))];
    const { card, read } = mountCard(
      reviewed,
      () => replies.shift() ?? Promise.resolve({ description: "Notes", content: "# Skill" }),
    );
    openSection(card, "Skills");
    flush();
    expect(read).not.toHaveBeenCalled();
    openRow(card, "Release notes");
    flush();
    expect(read).toHaveBeenCalledExactlyOnceWith(reviewed.items[1]);
    expect(card.details()).toMatchObject({ status: "loading", message: "Loading…", skill: null });
    card.back();
    first.resolve({ content: "Late" });
    flush();
    openRow(card, "Release notes");
    await waitForSettled(() =>
      expect(card.details()).toMatchObject({
        status: "error",
        message: "This preview isn’t available.",
        skill: null,
      }),
    );
    card.retryDetails();
    await waitForSettled(() =>
      expect(card.details()).toMatchObject({
        status: "ready",
        description: "Notes",
        skill: {
          title: "SKILL.md · @maker/release-notes · 1.2.3",
          content: "# Skill",
          note: null,
        },
      }),
    );
  });

  it.each(["skill", "plugin"] as const)(
    "reads the preview of a pinned and of a bundled %s",
    async (kind) => {
      for (const bundled of [false, true]) {
        const review = structuredClone(reviewed);
        const item = review.items.find((entry) => entry.kind === kind)!;
        if (bundled) {
          item.requirement = { source: "bundled", path: "bundled" };
          review.files.push({ path: "bundled/SKILL.md", content: "Bundled with template" });
        }
        const fixture = createCreatorFixture({ review });
        const { review: view } = openCreatorReview(fixture);
        await waitForSettled(() => expect(view.card()?.action?.kind).toBe("publish"));
        const action = view.card()!.action!;
        if (action.kind === "publish") {
          action.openPreview();
        }
        const preview = view.preview()!;
        const card = createRoot(() =>
          createTemplateReviewCard({
            review: () => preview.review,
            readPackagePreview: preview.readPackagePreview,
          }),
        );
        openSection(card, kind === "skill" ? "Skills" : "Plugins");
        openRow(card, item.label);
        await waitForSettled(() => expect(card.details()).toMatchObject({ status: "ready" }));
        const text = JSON.stringify(card.details());
        expect(text).toContain(
          bundled ? "Bundled with template" : kind === "skill" ? skillContent : pluginSummary,
        );
        const pinned =
          kind === "skill"
            ? ["skills.detail", { slug: "@maker/release-notes", version: "1.2.3" }]
            : ["plugins.catalog.get", { id: "ch_QG1ha2VyL2dpdGh1Yg", version: "2.0.0" }];
        expect(
          fixture.request.mock.calls.filter(([method]) =>
            ["skills.detail", "plugins.catalog.get"].includes(method),
          ),
        ).toEqual(bundled ? [] : [pinned]);
        expect(fixture.calls("templates.drafts.publish")).toHaveLength(0);
      }
    },
  );
});
