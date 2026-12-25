import { TestBed } from "@angular/core/testing";
import type { ChatSourcePreview } from "@ui/lib/chat/source-previews.ts";
import { afterEach, expect, it, vi } from "vitest";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { mountView } from "../players/testing/player-page";
import { ChatSourcePreviews } from "./chat-source-previews";
import { eventually } from "./testing/preview-page";

prepareJsdomForPopovers();

afterEach(() => {
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
});

const source = (host: string, more: Partial<ChatSourcePreview> = {}): ChatSourcePreview => ({
  url: `https://${host}/page`,
  title: `About ${host}`,
  domain: host,
  ...more,
});
const open = (sources: ChatSourcePreview[], inputs: Record<string, unknown> = {}) =>
  mountView(ChatSourcePreviews, { sources, ...inputs });

it("shows nothing without sources", () => {
  expect(open([]).element.textContent).toBe("");
});

it("asks for an icon once and releases one that comes too late", async () => {
  const pending = Promise.withResolvers<string | null>();
  const fetchFavicon = vi.fn(() => pending.promise);
  const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  const page = open([source("held.test")], { fetchFavicon });
  await eventually(() => expect(fetchFavicon).toHaveBeenCalledOnce());
  expect(page.element.querySelector("img")).toBeNull();
  expect(page.element.querySelector(".chat-source-card__icon svg")).not.toBeNull();
  page.remove();
  pending.resolve("blob:retired-source-favicon");
  await pending.promise;
  await Promise.resolve();
  await Promise.resolve();
  expect(revoke).toHaveBeenCalledWith("blob:retired-source-favicon");
});

it("shows what the reply took from a page, and closes with the page", async () => {
  const page = open([
    source("page.test", { excerpt: "From the page", excerptKind: "page" }),
    source("search.test", { excerpt: "From the search", excerptKind: "search" }),
    source("bare.test"),
  ]);
  const cards = [...page.element.querySelectorAll<HTMLButtonElement>(".chat-source-card")];
  expect(cards.map((card) => card.textContent?.replace(/\s+/gu, " ").trim())).toEqual([
    "About page.test page.test",
    "About search.test search.test",
    "About bare.test bare.test",
  ]);
  const close = async (dialog: HTMLElement, index: number) => {
    dialog.querySelector<HTMLButtonElement>(".chat-source-popover__close")!.click();
    await eventually(() => expect(cards[index]!.getAttribute("aria-expanded")).toBe("false"));
  };
  const shown = async (index: number) => {
    cards[index]!.click();
    await eventually(() => expect(cards[index]!.getAttribute("aria-expanded")).toBe("true"));
    return [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].find((dialog) =>
      dialog.matches(":popover-open"),
    )!;
  };
  const first = await shown(0);
  expect(first.classList).toContain("chat-source-popover");
  expect(first.querySelector(".chat-source-popover__excerpt")?.textContent).toBe("From the page");
  const kind = first.querySelector(".chat-source-popover__kind")?.textContent;
  const link = first.querySelector<HTMLAnchorElement>("a")!;
  expect(link).toMatchObject({
    href: "https://page.test/page",
    target: "_blank",
    rel: "noopener noreferrer",
  });
  await close(first, 0);
  const second = await shown(1);
  expect(second.querySelector(".chat-source-popover__kind")?.textContent).not.toBe(kind);
  await close(second, 1);
  const third = await shown(2);
  expect(third.querySelector(".chat-source-popover__unavailable")).not.toBeNull();
  page.set({ sources: [] });
  await eventually(() => expect(third.isConnected).toBe(false));
  expect(document.querySelector(".chat-source-card")).toBeNull();
});
