import type { SidebarSessionHovercardRow } from "@ui/components/app-sidebar-session-types.ts";
import { i18n } from "@ui/i18n/index.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TestBed } from "@angular/core/testing";
import { prepareJsdomForCarbon } from "../../carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../floating/testing/popover-dom";
import type { SessionHovercardInput } from "./session-hovercard";
import { renderCard } from "./testing/hovercard-fixture";

/** Port of ui/src/components/session-hovercard.locale.test.tsx. */

const request = {
  owner: "example",
  repo: "project",
  number: 7,
  branch: "feature",
  title: "Example request",
  url: "https://github.com/example/project/pull/7",
  state: "open",
} as const;

function mountCard(input: SessionHovercardInput) {
  const container = renderCard(input);
  const find = (suffix = "") =>
    container.querySelector<HTMLElement>(`.session-hovercard${suffix}`);
  return {
    find,
    set: (next: SessionHovercardInput) => renderCard(next, container),
    parts: () => ({ channel: find("__channel"), creator: find("__creator-avatar") }),
  };
}

const eventually = (check: () => void) =>
  vi.waitFor(() => {
    TestBed.tick();
    check();
  });

beforeEach(() => {
  prepareJsdomForCarbon();
  prepareJsdomForPopovers();
});

afterEach(async () => {
  vi.restoreAllMocks();
  await i18n.setLocale("en");
});

it("preserves live hovercard content, focus, and translated actions across updates", async () => {
  await i18n.setLocale("en");
  const row: SidebarSessionHovercardRow = {
    label: "Example session",
    createdActor: { type: "human", id: "ada", label: "Ada" },
    hasActiveRun: false,
    hasAutomation: false,
    createdAt: Date.now() - 2 * 60 * 60_000,
    channelPresentation: { channel: "slack", channelLabel: "Slack", kind: "group" },
    workContext: { kind: "project", name: "Example", path: "/workspace/example" },
    placementProviderId: "local",
    placementProfileId: "default",
    attention: { kind: "error", reason: "Failure", sourceSessionKey: "agent:main:example" },
  };
  const { find, set, parts } = mountCard({
    row,
    pullRequests: { status: "ready", rateLimited: false, pullRequests: [request] },
  });
  const card = find();
  const populated = { channel: expect.any(Element), creator: expect.any(Element) };
  expect(parts()).toMatchObject(populated);
  const link = find("__pr-row")!;
  link.focus();
  await i18n.setLocale("de");
  await eventually(() => {
    expect(card?.textContent).toContain("Mit Slack verknüpft");
    for (const label of ["Projekt: Example", "Läuft auf local · default"]) {
      expect(card?.querySelector(`[aria-label="${label}"]`)).not.toBeNull();
    }
    expect(find("__created-age")).toMatchObject({ textContent: "2 Std.", title: "vor 2 Std." });
    expect(find()).toBe(card);
    expect(document.activeElement).toBe(link);
  });
  await i18n.setLocale("fr");
  await eventually(() => {
    expect(find("__created-age")?.textContent).toContain("2");
    expect(find("__section-title")?.textContent).not.toContain("Pull requests");
    expect(document.activeElement).toBe(link);
  });

  const header = find("__header");
  set({ row: { ...row, label: "Updated synthetic session" } });
  expect(find("__header")).toBe(header);
  expect(header?.textContent).toContain("Updated synthetic session");
  set({ row: { label: "Plain synthetic session", hasActiveRun: false, hasAutomation: false } });
  expect(find("__header")).toBe(header);
  expect(parts()).toEqual({ channel: null, creator: null });
  set({});
  expect(find()).toBeNull();
  set({ row });
  expect(find("__header")?.textContent).toContain("Example session");
  expect(parts()).toMatchObject(populated);
});

it("formats pull request additions and deletions with the UI locale", () => {
  vi.spyOn(i18n, "getLocale").mockReturnValue("de");
  const { find } = mountCard({
    row: { label: "Example session", hasActiveRun: false, hasAutomation: false },
    pullRequests: {
      status: "ready",
      rateLimited: false,
      pullRequests: [{ ...request, additions: 12345, deletions: 6789 }],
    },
  });
  const label = find("__pr-row")?.getAttribute("aria-label");
  expect(label).toContain("+" + new Intl.NumberFormat("de").format(12345));
  expect(label).toContain("−" + new Intl.NumberFormat("de").format(6789));
});
