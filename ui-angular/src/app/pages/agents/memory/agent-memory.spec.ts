import { i18n } from "@ui/i18n/index.ts";
import { beforeEach, expect, it, vi } from "vitest";
import { eventually, openAgentsPage, prepareDom } from "../testing/open-page";
import { INSIGHTS, OVERVIEW } from "./testing/wiki";

prepareDom();
beforeEach(() => i18n.setLocale("en"));

it("leads to the settings and the import, and reads the wiki of the agent that is shown", async () => {
  const onOpenMemorySettings = vi.fn();
  const onOpenMemoryImport = vi.fn();
  const page = await openAgentsPage({
    path: "/settings/agents/main/memory",
    config: { plugins: { entries: { "memory-wiki": { enabled: true } } } },
    handlers: { "wiki.overview": () => OVERVIEW, "wiki.importInsights": () => INSIGHTS },
    adjust: (view) => ({ ...view, onOpenMemorySettings, onOpenMemoryImport }),
  });
  await eventually(() => page.get("app-agent-memory"));
  page.get("[id='agentsPage.memorySettings']").click();
  expect(onOpenMemorySettings).toHaveBeenCalledOnce();
  page.get("[id='agentsPage.memoryImport']").click();
  expect(onOpenMemoryImport).toHaveBeenCalledOnce();
  page.get("[id='agentsPage.memoryWikiPanelWiki']").click();
  await eventually(() => page.get("[data-wiki-page='syntheses/travel-system.md']"));
  await page.visit("/settings/agents/writer/memory");
  await eventually(() =>
    expect(page.gateway.calls("wiki.overview")).toEqual([
      expect.objectContaining({ agentId: "main" }),
      expect.objectContaining({ agentId: "writer" }),
    ]),
  );
});
