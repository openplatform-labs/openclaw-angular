import { signal } from "@angular/core";
import { i18n } from "@ui/i18n/index.ts";
import type { MemoryWikiPanelReviewPanel } from "@ui/pages/agents/memory/wiki-resources.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, type } from "../../../features/github-connections/testing/view-queries";
import { installDialogDom, openModals, press } from "../../../shared/dialogs/testing/dialog-dom";
import type { AgentMemory } from "../state/memory-panel";
import { AgentWiki } from "./agent-wiki";
import { INSIGHTS, OVERVIEW, REPORTS } from "./testing/wiki";

type View = ReturnType<AgentMemory["view"]>;

let dom: ReturnType<typeof installDialogDom>;
beforeEach(async () => {
  await i18n.setLocale("en");
  dom = installDialogDom();
});
afterEach(() => dom.restore());

const loaded = <T>(value: T) => ({ value, loading: false, error: null });

function openWiki(changes: Partial<View> = {}, open: MemoryWikiPanelReviewPanel | null = null) {
  const view = signal<View>({
    agentId: "main",
    enabled: true,
    canOpenConfig: true,
    configOpening: false,
    hasKnowledge: false,
    imports: loaded(INSIGHTS),
    overview: loaded(OVERVIEW),
    preview: null,
    ...changes,
  });
  const openReviewPanel = signal(open);
  const expanded = signal<ReadonlySet<string>>(new Set());
  const memory = {
    view,
    openReviewPanel,
    toggleReviewPanel: vi.fn((panel) =>
      openReviewPanel.update((current) => (current === panel ? null : panel)),
    ),
    isExpanded: (panel, path) => expanded().has(panel + path),
    toggleCard: vi.fn((panel, path) => expanded.set(new Set([panel + path]))),
    refreshImports: vi.fn(async () => {}),
    refreshOverview: vi.fn(async () => {}),
    openPage: vi.fn(async () => {}),
    closePage: vi.fn(() => view.update((current) => ({ ...current, preview: null }))),
    openConfig: vi.fn(async () => {}),
    openKnowledge: vi.fn(),
  } satisfies AgentMemory;
  return {
    ...mount(AgentWiki, { memory }),
    memory,
    change(next: Partial<View>): void {
      view.update((current) => ({ ...current, ...next }));
      dom.completeFrames();
    },
  };
}
const click = (element: HTMLElement) => {
  element.click();
  return dom.completeFrames();
};

describe("the wiki of an agent", () => {
  it("unfolds the imported chats and one of them", async () => {
    const wiki = openWiki();
    const insights = wiki.row("Imported insights");
    expect(insights.getAttribute("aria-expanded")).toBe("false");
    expect(wiki.all("[data-import-page]")).toEqual([]);
    await click(insights);
    expect(insights.getAttribute("aria-expanded")).toBe("true");
    expect(wiki.get(`#${insights.getAttribute("aria-controls")}`)).toBeTruthy();
    expect(wiki.texts("h3")).toEqual([
      "Travel · 1 conversation · 1 signal",
      "Health · 1 conversation · 1 sensitive",
    ]);
    const chat = wiki.all("[data-import-page]")[0]!;
    expect(wiki.text(chat)).toContain("Use the BA request-a-receipt flow first.");
    expect(wiki.text(chat)).toContain("low risk");
    expect(wiki.text(chat)).not.toContain("Potentially useful signals");
    await click(chat.querySelector("button")!);
    expect(wiki.memory.toggleCard).toHaveBeenCalledExactlyOnceWith(
      "insights",
      "sources/chatgpt-2026-04-10-alpha.md",
    );
    expect(wiki.text(chat)).toContain("Potentially useful signals");
    await click(chat.querySelector<HTMLElement>("app-wiki-card-detail button")!);
    expect(wiki.memory.openPage).toHaveBeenCalledExactlyOnceWith(
      "sources/chatgpt-2026-04-10-alpha.md",
    );
  });

  it("unfolds a page, but opens a report at once", async () => {
    const wiki = openWiki({}, "wiki");
    const page = wiki.get("[data-wiki-page='syntheses/travel-system.md']");
    await click(page.querySelector("button")!);
    expect(wiki.text(page)).toContain("Claims");
    expect(wiki.memory.openPage).not.toHaveBeenCalled();
    wiki.change({ overview: loaded(REPORTS) });
    const report = wiki.get("[data-wiki-page='reports/weekly-stock.md'] button");
    expect(report.hasAttribute("aria-expanded")).toBe(false);
    await click(report);
    expect(wiki.memory.openPage).toHaveBeenCalledExactlyOnceWith("reports/weekly-stock.md");
  });

  it("keeps the last answer beside a failure, and reads only that part again", async () => {
    const wiki = openWiki({ overview: { value: null, loading: true, error: null } }, "wiki");
    expect(wiki.texts("#memory-review-wiki [role='status']")).toHaveLength(1);
    wiki.change({ overview: { value: null, loading: false, error: "Wiki unavailable" } });
    expect(wiki.texts("[role='alert']")).toEqual([expect.stringContaining("Wiki unavailable")]);
    expect(wiki.query("app-wiki-clusters")).toBeNull();
    await click(wiki.button("Retry"));
    expect(wiki.memory.refreshOverview).toHaveBeenCalledOnce();
    expect(wiki.memory.refreshImports).not.toHaveBeenCalled();
    wiki.change({ overview: { value: OVERVIEW, loading: false, error: "Wiki unavailable" } });
    expect(wiki.query("[data-wiki-page]")).not.toBeNull();
    expect(wiki.query("[role='alert']")).not.toBeNull();
  });

  it("leads to the knowledge plugin, also without cards", async () => {
    const empty = { ...OVERVIEW, clusters: [], totalPages: 318, totalClaims: 0 };
    const wiki = openWiki({ hasKnowledge: true, overview: loaded(empty) }, "wiki");
    expect(wiki.text()).toContain("No overview cards yet");
    const form = wiki.get<HTMLFormElement>("form[role='search']");
    const search = form.querySelector("cds-search")!;
    await search.updateComplete;
    const input = search.shadowRoot!.querySelector("input")!;
    const submit = () =>
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    submit();
    expect(wiki.memory.openKnowledge).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(search);
    type(input, " Quartzmeadow ");
    submit();
    expect(wiki.memory.openKnowledge).toHaveBeenLastCalledWith("Quartzmeadow");
    await click(wiki.button("Browse Knowledge"));
    expect(wiki.memory.openKnowledge).toHaveBeenLastCalledWith();
  });

  it("says how to turn it on", async () => {
    const wiki = openWiki({ enabled: false });
    expect(wiki.text(wiki.row("Memory wiki is not enabled"))).toContain(
      "Imported insights and the memory wiki come from the bundled memory-wiki plugin. Enable plugins.entries.memory-wiki.enabled = true, then refresh.",
    );
    expect(wiki.query("[aria-controls]")).toBeNull();
    await click(wiki.button("Open config"));
    expect(wiki.memory.openConfig).toHaveBeenCalledOnce();
    wiki.change({ configOpening: true });
    expect(wiki.button("Open config").getAttribute("aria-busy")).toBe("true");
    wiki.change({ configOpening: false, canOpenConfig: false });
    expect(wiki.button("Open config").disabled).toBe(true);
  });
});

describe("a page of the wiki", () => {
  const page = { title: "Weekly stock report", path: "reports/weekly.md", content: "" };

  it("shows that it is read, why it failed, and its text", async () => {
    const wiki = openWiki({ preview: { page, loading: true, error: null } });
    await dom.completeFrames();
    expect(openModals()).toHaveLength(1);
    const body = () => wiki.text(wiki.get("openclaw-modal-dialog .body"));
    expect(wiki.texts(".body [role='status']")).toHaveLength(1);
    wiki.change({ preview: { page, loading: false, error: "Page unavailable" } });
    expect(wiki.texts("[role='alert']")).toEqual(["Page unavailable"]);
    const content = "# Weekly stock\n\nSummary content.";
    wiki.change({ preview: { page: { ...page, content }, loading: false, error: null } });
    expect(wiki.get("pre").textContent).toBe(content);
    expect(body()).not.toContain("Showing the first chunk");
    wiki.change({
      preview: {
        page: { ...page, content, truncated: true, totalLines: 6001 },
        loading: false,
        error: null,
      },
    });
    expect(body()).toContain("Showing the first chunk of this page (6001 total lines).");
  });

  it("closes with its button and with Escape", async () => {
    const preview = { page: { ...page, content: "Text" }, loading: false, error: null };
    const wiki = openWiki({ preview });
    await dom.completeFrames();
    const actions = wiki.get("openclaw-modal-actions");
    expect(actions.parentElement?.lastElementChild).toBe(actions);
    await click(actions.querySelector("button")!);
    expect(wiki.memory.closePage).toHaveBeenCalledOnce();
    wiki.change({ preview });
    await dom.completeFrames();
    press("Escape", wiki.get("dialog"));
    expect(wiki.memory.closePage).toHaveBeenCalledTimes(2);
  });
});
