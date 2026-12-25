import { TestBed } from "@angular/core/testing";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { page, row } from "../session-data/testing/sidebar-fixture";
import { startSessionList } from "./testing/session-list-fixture";

const PARENT = "agent:main:parent";
const childKeys = Array.from({ length: 6 }, (_, i) => `agent:main:dashboard:child-${i + 1}`);
const children = (extra: (index: number) => Partial<GatewaySessionRow>) =>
  childKeys.map((key, index) => ({
    ...row(`dashboard:child-${index + 1}`),
    key,
    spawnedBy: PARENT,
    ...extra(index),
  }));

async function startWithChildren(
  extra: (index: number) => Partial<GatewaySessionRow> = (index) => ({ updatedAt: index + 1 }),
  load?: () => unknown,
) {
  const parent = row("parent", { updatedAt: 1, childSessions: childKeys });
  const harness = await startSessionList({
    handlers: {
      "sessions.list": (params) => {
        // SAFETY: the client sends the list options.
        const { spawnedBy } = params as { spawnedBy?: string };
        return spawnedBy ? (load?.() ?? page(children(extra))) : page([parent]);
      },
    },
  });
  const toggle = () => harness.find<HTMLButtonElement>("[data-child-session-toggle]")!;
  const shown = () => harness.all(".sidebar-recent-session--child").length;
  const expectChildren = (count: number) =>
    vi.waitFor(() => {
      TestBed.tick();
      expect(shown()).toBe(count);
    });
  return { ...harness, toggle, expectChildren };
}

it("opens the child sessions, at first a few, and all on request", async () => {
  const { expectChildren, find, settle, toggle } = await startWithChildren();
  expect(toggle().getAttribute("aria-expanded")).toBe("false");
  expect(toggle().getAttribute("aria-label")).toBe("Show 6 child sessions for parent");
  toggle().click();
  await settle();
  expect(toggle().getAttribute("aria-expanded")).toBe("true");
  await expectChildren(4);
  expect(find(".sidebar-session-tree__list")?.getAttribute("role")).toBe("list");

  const more = find<HTMLButtonElement>("[data-show-more-children]")!;
  expect(more.textContent?.trim()).toBe("Show more");
  more.click();
  await expectChildren(6);
  expect(find("[data-show-more-children]")).toBeNull();

  toggle().click();
  await expectChildren(0);
  toggle().click();
  await expectChildren(4);
});

it("shows a child that runs even past the limit", async () => {
  const { expectChildren, find, settle, toggle } = await startWithChildren((index) => ({
    updatedAt: 100 - index,
    ...(index === 5 && { hasActiveRun: true, status: "running" as const }),
  }));
  toggle().click();
  await settle();
  await expectChildren(5);
  expect(find(`[data-session-key="${childKeys[5]}"]`)).not.toBeNull();
  expect(find(`[data-session-key="${childKeys[4]}"]`)).toBeNull();
});

it("says that the child sessions did not load, and tries again", async () => {
  let fails = true;
  const { expectChildren, find, settle, toggle } = await startWithChildren(undefined, () => {
    if (fails) {
      throw new Error("Children are out");
    }
    return undefined;
  });
  toggle().click();
  await settle();
  const retry = () => find<HTMLButtonElement>(`[data-retry-child-sessions="${PARENT}"]`);
  await vi.waitFor(() => {
    TestBed.tick();
    expect(retry()).not.toBeNull();
  });
  expect(find(`[data-child-session-error="${PARENT}"]`)?.getAttribute("role")).toBe("alert");
  expect(retry()?.getAttribute("aria-label")).toBe("Retry: parent");
  fails = false;
  retry()!.click();
  await expectChildren(4);
  expect(retry()).toBeNull();
});

it("shows no secret in the reason of a failure", async () => {
  const { content, find, settle, toggle } = await startWithChildren(undefined, () => {
    throw new Error("OPENAI_API_KEY=sk-1234567890abcdef");
  });
  toggle().click();
  await settle();
  await vi.waitFor(() => {
    TestBed.tick();
    expect(find("[data-child-session-error]")?.textContent).toContain(
      "OPENAI_API_KEY=sk-123...cdef",
    );
  });
  expect(content.innerHTML).not.toContain("sk-1234567890abcdef");
});

it("offers for a child session its menu and the archive, but no pin and no place", async () => {
  const { expectChildren, find, settle, toggle } = await startWithChildren();
  toggle().click();
  await settle();
  await expectChildren(4);
  const child = find(".sidebar-recent-session--child")!;
  expect(child.closest('[role="list"]')?.getAttribute("aria-label")).toBe("Child sessions");
  expect(child.closest("app-session-tree")?.getAttribute("role")).toBe("listitem");
  expect(child.getAttribute("draggable")).toBe("false");
  expect(child.querySelector("[data-sidebar-session-archive]")).not.toBeNull();
  expect(child.querySelector("[data-sidebar-session-menu]")).not.toBeNull();
  expect(child.querySelector("[data-sidebar-session-pin]")).toBeNull();
});

it("does not select child sessions", async () => {
  const { expectChildren, find, settle, toggle } = await startWithChildren();
  toggle().click();
  await settle();
  await expectChildren(4);
  const link = (key: string) => find(`[data-session-key="${key}"] .sidebar-recent-session__link`);
  const child = find(".sidebar-recent-session--child")!.dataset["sessionKey"]!;
  expect(link(child)?.hasAttribute("data-session-select")).toBe(false);
  expect(link(PARENT)?.hasAttribute("data-session-select")).toBe(true);
});
