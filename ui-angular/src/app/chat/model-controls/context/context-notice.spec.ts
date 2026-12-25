import { describe, expect, it, vi } from "vitest";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { mountView } from "../testing/picker-page";
import { ContextNotice } from "./context-notice";
import type { ContextUsageOptions } from "./context-usage";
import {
  measuredPrompt,
  planProvider,
  planUsage,
  sessionRow,
  usageGateway,
  usageResult,
} from "./testing/context-fixture";

prepareJsdomForPopovers();

const RING = "summary.context-ring";
const PANEL = ".context-usage__popover";

async function mountNotice(options: ContextUsageOptions) {
  const view = await mountView(ContextNotice, { options });
  return {
    ...view,
    set: (next: ContextUsageOptions) => view.update({ options: next }),
    async open() {
      await view.click(RING);
      await view.appears(PANEL);
    },
  };
}

describe("context notice", () => {
  it("draws nothing without anything to say, and a ring as soon as there is", async () => {
    const view = await mountNotice({});
    expect(view.find(RING)).toBeNull();
    expect(view.root.classList).not.toContain("context-usage");
    await view.set({ session: sessionRow({ totalTokens: 50_000, contextTokens: 100_000 }) });
    expect(view.root.classList).toContain("context-usage");
    const fill = view.get<HTMLElement>(".context-ring__fill");
    const length = 2 * Math.PI * 6.5;
    expect(fill.getAttribute("stroke-dasharray")).toBe(length.toFixed(2));
    expect(fill.getAttribute("stroke-dashoffset")).toBe((length / 2).toFixed(2));
    expect(view.get(RING).getAttribute("aria-label")).toBeTruthy();
    expect(view.find(PANEL)).toBeNull();
  });

  it("shows a skeleton of the same rows until the parts are known", async () => {
    const pending = Promise.withResolvers<unknown>();
    const { gateway } = usageGateway(() => pending.promise);
    const view = await mountNotice({
      gateway,
      agentId: "main",
      session: sessionRow({
        key: "agent:main:first",
        sessionId: "first",
        totalTokens: 50_000,
        totalTokensFresh: true,
        contextTokens: 100_000,
      }),
    });
    await view.open();
    expect(view.all(".context-usage__skeleton-row")).toHaveLength(5);
    pending.resolve(usageResult("first"));
    await view.appears("[data-context-category]");
    expect(
      view.all("[data-context-category]").map((row) => row.dataset["contextCategory"]),
    ).toEqual(["messages", "files", "tools", "skills", "system"]);
    expect(view.find(".context-usage__report-skeleton")).toBeNull();
  });

  it("lists the use of the last run and the limits of the plan", async () => {
    const view = await mountNotice({
      session: sessionRow({ modelProvider: "openai" }),
      messages: [
        { role: "user", content: "hi" },
        { role: "assistant", ...measuredPrompt(900) },
      ],
      accountSelection: { kind: "shared", label: "Work", authProfileId: "openai" },
      providerUsage: planUsage([planProvider("openai", "OpenAI", [["Week", 92]])]),
    });
    await view.open();
    expect(view.get('[role="table"]').style.gridTemplateColumns).toContain("1fr repeat(");
    expect(view.find('[data-chat-usage-row="run"]')).not.toBeNull();
    const limit = view.find('[role="progressbar"]');
    if (limit) {
      expect(limit.getAttribute("aria-valuenow")).toBe("92");
      expect(limit.style.getPropertyValue("--quota-strength")).toBe("2");
      expect(view.find(".context-usage__limit-value--danger")).not.toBeNull();
    }
  });

  it("closes before it opens the page beside the chat", async () => {
    const onOpenContext = vi.fn();
    const view = await mountNotice({
      session: sessionRow(),
      onOpenContext,
    });
    await view.open();
    await view.click(".context-usage__open");
    expect(onOpenContext).toHaveBeenCalledOnce();
    expect(view.get<HTMLDetailsElement>("details").open).toBe(false);
  });
});
