import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { describe, expect, it, vi } from "vitest";
import type { RequestHandler } from "../../../core/adapters/testing/gateway-fixture";
import { PANE_PANEL_VIEWS, type PanePanelData } from "../../../pages/chat/panels/panel-views";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { mountView } from "../testing/picker-page";
import {
  ChatContextPanel,
  type ChatContextPanelDetails,
  PaneContextPanel,
  providePaneContextPanel,
} from "./chat-context-panel";
import {
  contextReportFixture,
  sessionRow,
  usageGateway,
  usageResult,
} from "./testing/context-fixture";

prepareJsdomForPopovers();

const row = (id: string) => `[data-context-category="${id}"]`;
const manySkills = (count: number) => ({
  ...contextReportFixture,
  skills: {
    promptChars: count * 100,
    entries: Array.from({ length: count }, (_, index) => ({
      name: `skill-${index}`,
      blockChars: 100,
    })),
  },
});

const detailsOf = (
  gateway: ChatContextPanelDetails["pullRequestsGateway"],
  patch: Partial<ChatContextPanelDetails> = {},
): ChatContextPanelDetails => ({
  currentAgentId: "main",
  pullRequestsGateway: gateway,
  runActive: false,
  selectedSession: sessionRow({
    key: "agent:main:first",
    sessionId: "first",
    totalTokens: 50_000,
    totalTokensFresh: true,
    contextTokens: 100_000,
  }),
  ...patch,
});

async function mountPage(
  request: RequestHandler = async () => usageResult("first"),
  inputs: Record<string, unknown> = {},
) {
  const { gateway } = usageGateway(request);
  const view = await mountView(ChatContextPanel, {
    details: detailsOf(gateway),
    presented: true,
    ...inputs,
  });
  return { ...view, gateway };
}

describe("context panel", () => {
  const shown = (check: () => void) => vi.waitFor(check, { timeout: 2_000 });

  it("opens one part at a time and gives the focus back to its row on Escape", async () => {
    const view = await mountPage();
    await view.appears(row("system"));
    await vi.waitFor(async () => {
      await view.settle();
      expect(view.get<HTMLButtonElement>(row("files")).disabled).toBe(false);
    });
    await view.click(row("files"));
    await view.click(row("tools"));
    expect(
      view.all("[data-context-section]").map((part) => part.dataset["contextSection"]),
    ).toEqual(["tools"]);
    view.get(row("skills")).focus();
    await shown(() =>
      expect(view.get(row("skills")).classList).toContain("chat-context__highlighted"),
    );
    const escape = await view.press("Escape");
    expect(escape.defaultPrevented).toBe(true);
    expect(view.find("[data-context-section]")).toBeNull();
    expect(document.activeElement).toBe(view.get(row("tools")));
    // Nothing is open any more, so the key belongs to the panel around it.
    expect((await view.press("Escape")).defaultPrevented).toBe(false);

    view.get(".chat-context__refresh").focus();
    await shown(() => expect(view.find(".chat-context-page--highlight")).toBeNull());
  });

  it("moves the focus to the search after all entries are shown", async () => {
    const view = await mountPage(async () => usageResult("first", "first", manySkills(40)));
    await view.appears(row("skills"));
    await vi.waitFor(async () => {
      await view.settle();
      expect(view.get<HTMLButtonElement>(row("skills")).disabled).toBe(false);
    });
    await view.click(row("skills"));
    expect(view.all(".chat-context__entry")).toHaveLength(8);
    view.get(".chat-context__show-all").focus();
    await view.click(".chat-context__show-all");
    expect(view.all(".chat-context__entry")).toHaveLength(40);
    const search = view.get<HTMLInputElement>('.chat-context__search input[type="search"]');
    expect(document.activeElement).toBe(search);
    search.value = "skill-39";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await view.settle();
    expect(view.all(".chat-context__entry")).toHaveLength(1);
    search.value = "nothing like it";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await view.settle();
    expect(view.find(".chat-context__no-matches")).not.toBeNull();
  });

  it("offers another try after a failure", async () => {
    let fail = true;
    const view = await mountPage(async () => {
      if (fail) {
        throw new Error("unavailable");
      }
      return usageResult("first");
    });
    const retry = await view.appears("app-panel-empty-state .chat-context__refresh");
    fail = false;
    retry.click();
    await view.appears(row("system"));
    expect(view.find("app-panel-empty-state")).toBeNull();
  });

  it("hands out the element that scrolls, and takes it back", async () => {
    const release = vi.fn();
    const onScrollPortRef = vi.fn(() => release);
    const view = await mountPage(undefined, { onScrollPortRef });
    const port = await view.appears(".chat-context-panel__scroll");
    expect(onScrollPortRef).toHaveBeenCalledExactlyOnceWith(port);
    await view.update({ details: undefined });
    expect(release).toHaveBeenCalledOnce();
  });

  it("is the context panel of a pane", async () => {
    const { gateway } = usageGateway(async () => usageResult("first"));
    TestBed.configureTestingModule({ providers: [providePaneContextPanel()] });
    const [source] = TestBed.inject(PANE_PANEL_VIEWS);
    expect(source?.slot).toBe("context");
    const presented = signal(false);
    const request = vi.spyOn(gateway.snapshot.client ?? { request: vi.fn() }, "request");
    // SAFETY: the panel reads only these members.
    const data = {
      contextDetails: detailsOf(gateway),
      contextPresented: { owner: new EventTarget(), isPresented: presented },
      onScrollPortRef: undefined,
      state: { compactionStatus: null },
    } as unknown as PanePanelData;
    const view = source?.view(data, "context");
    expect(view).toEqual({ component: PaneContextPanel, inputs: { data } });
    const page = await mountView(PaneContextPanel, { data });
    expect(request).not.toHaveBeenCalled();
    presented.set(true);
    await page.appears(row("system"));
    expect(request).toHaveBeenCalled();
  });
});
