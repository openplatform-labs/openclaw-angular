import { GATEWAY_OWNER_PROFILE_ID } from "@openclaw/gateway-protocol/schema/user-profile-constants";
import { setAvatarGatewayOrigin } from "@ui/lib/identity-avatar-context.ts";
import type { PresenceViewer } from "@ui/lib/presence-users.ts";
import { SESSION_NAVIGATION_KEY_PARAM } from "@ui/lib/sessions/route-navigation.ts";
import { ACTIVITY_PHONE_QUERY } from "@ui/pages/activity/session-activity.ts";
import { createMediaQueryList } from "@ui/test-helpers/media-query.ts";
import { waitForFast } from "@ui/test-helpers/wait-for.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  all,
  attr,
  connectedContext,
  find,
  mountView,
  profile,
  row,
  RUNNING,
  sessionSelector,
  text,
  viewProps,
} from "../testing/activity-fixtures";

const hue = (root: HTMLElement) =>
  find(root, ".activity-profile")?.style.getPropertyValue("--activity-profile-hue");
const headings = (root: HTMLElement) =>
  all(root, ".activity-feed__day h3").map((node) => node.textContent.trim());
const keys = (root: ParentNode, selector = "[data-activity-session]") =>
  all(root, selector).map((node) =>
    node.closest("[data-activity-session]")?.getAttribute("data-activity-session"),
  );

afterEach(() => {
  setAvatarGatewayOrigin(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("session activity semantics", () => {
  it("ages a visible session without refreshing its activity", async ({ onTestFinished }) => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    onTestFinished(() => void vi.useRealTimers());
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    const key = "agent:main:quiet";
    const { root, settle } = await mountView({
      rows: [row(key, { id: "online" }, Date.now() - 2 * 60_000)],
    });
    const time = sessionSelector(key, "app-session-state-slot .time");
    expect(text(root, time)).toBe("2m");

    await vi.advanceTimersByTimeAsync(6 * 60_000);
    await settle();
    expect(text(root, time)).toBe("8m");
  });

  it("reserves the profile above recent sessions until a short link resolves", async () => {
    const id = "11223344-abcd-4abc-8def-000000001449";
    const filters = { personId: "11223344abcd", query: "", time: "30d" as const };
    const pending = { filters, result: undefined, loading: true };
    const { root, show } = await mountView(pending);
    expect(hue(root)).toBe("");
    expect(find(root, ".activity-profile__avatar.skeleton")).not.toBeNull();
    expect(
      find(root, ".activity-profile__toolbar + app-activity-loading-rows .activity-feed__loading"),
    ).not.toBeNull();
    expect(find(root, ".activity-profile__curve")).toBeNull();
    const search = find(root, ".activity-profile__toolbar cds-search");
    expect(search).not.toBeNull();
    const person = profile(id, { name: "Maya" });
    await show({ ...pending, presenceViewers: [person] });
    expect(text(root, ".activity-profile__name")).toBe("Maya");
    expect(hue(root)).toBe("270");
    expect(find(root, ".activity-profile__toolbar cds-search")).toBe(search);
    expect(find(root, ".activity-feed__loading")).not.toBeNull();
    await show({ ...pending, presenceViewers: [person, profile(`${id.slice(0, -1)}0`)] });
    expect(hue(root)).toBe("");
    expect(root.textContent).not.toContain("Maya");
    const failed = { filters, presenceViewers: [person], result: undefined, error: "Unavailable" };
    await show(failed);
    expect(text(root, ".activity-profile__name")).toBe("Maya");
    expect(find(root, ".activity-feed__loading")).toBeNull();
    expect(text(root, '[role="alert"]')).toBe("Unavailable");
    await show({ ...failed, denied: true });
    expect(hue(root)).toBe("");
    expect(root.textContent).not.toContain("Maya");
  });

  it("stops showing a busy profile when there is no active read", async () => {
    const filters = { personId: "11223344abcd", query: "", time: "30d" as const };
    const { root, show } = await mountView({ filters, result: undefined, reserveProfile: true });
    expect(find(root, ".activity-profile__avatar.skeleton")).not.toBeNull();
    expect(find(root, '.activity-feed__loading [role="status"]')).toBeNull();
    expect(find(root, '.activity-profile [aria-busy="true"]')).toBeNull();
    await show({ filters, result: undefined, loading: true });
    expect(find(root, '.activity-profile [aria-busy="true"]')).not.toBeNull();
    const person = profile("11223344-abcd-4abc-8def-000000001449", { name: "Maya" });
    for (const personId of [filters.personId, person.id]) {
      await show({
        filters: { ...filters, personId },
        result: undefined,
        presenceViewers: [person],
      });
      expect(find(root, "[data-activity-identity]")).toBeNull();
      expect(hue(root)).toBe("");
    }
    expect(find(root, ".activity-profile .skeleton")).toBeNull();
    expect(find(root, '.activity-profile [aria-busy="true"]')).toBeNull();
    expect(find(root, ".activity-profile__crumb a")).not.toBeNull();
  });

  it("keeps a real zero hue and clears it when switching to an unresolved profile", async () => {
    const filters = {
      personId: "55667788-abcd-4abc-8def-000000000130",
      query: "",
      time: "30d" as const,
    };
    const { root, show } = await mountView({ filters, loading: true, result: undefined });
    expect(hue(root)).toBe("");
    const person = profile(filters.personId, { name: "Priya" });
    await show({ filters, presenceViewers: [person], result: undefined, loading: true });
    expect(hue(root)).toBe("0");
    await show({ filters, presenceViewers: [person] });
    expect(hue(root)).toBe("0");
    await show({
      filters: { ...filters, personId: "11223344abcd" },
      loading: true,
      result: undefined,
    });
    expect(hue(root)).toBe("");
    expect(root.textContent).not.toContain("Priya");
  });

  it("shows denied person activity without a misleading empty timeline", async () => {
    const filters = { personId: "online", query: "", time: "30d" as const };
    const key = "agent:main:private-timeline";
    const { root, show } = await mountView({ filters, rows: [row(key, { id: "online" }, 100)] });
    expect(find(root, sessionSelector(key))).not.toBeNull();
    const error =
      "Other people's activity is private. You can still open sessions shared with you.";
    await show({ filters, result: undefined, error, denied: true });
    expect(text(root, '[role="alert"]')).toBe(error);
    expect(find(root, "[data-activity-identity]")).toBeNull();
    expect(find(root, "[data-activity-session]")).toBeNull();
    expect(root.textContent).not.toContain("No sessions");
  });

  it("keeps the admitted profile and its search when a filtered read fails", async () => {
    const filters = { personId: "online", query: "", time: "30d" as const };
    const { root, show } = await mountView({
      filters,
      rows: [row("agent:main:timeline", { id: "online" }, 100)],
    });
    const online = '[data-activity-identity="online"]';
    expect(find(root, online)).not.toBeNull();
    const failed = { result: undefined, error: "Gateway busy" };
    await show({ filters: { ...filters, query: "release" }, ...failed });
    expect(find(root, online)).not.toBeNull();
    expect(find(root, ".activity-profile cds-search")).not.toBeNull();
    expect(text(root, '[role="alert"]')).toBe("Gateway busy");
    await show({ filters: { ...filters, personId: "other" }, ...failed });
    expect(find(root, online)).toBeNull();
  });

  it("shows an unavailable Running list with a retry instead of an empty feed", async () => {
    const onRetry = vi.fn();
    const region = "[data-activity-running-unavailable]";
    const { root, show } = await mountView({ runningUnavailable: true, onRetry });
    expect(headings(root)).toEqual(["Running"]);
    expect(text(root, `${region} [role='alert']`)).toBe("Running sessions unavailable");
    expect(root.textContent).not.toContain("No sessions match");
    expect(attr(root, `${region} button`, "aria-label")).toBe("Retry running sessions");
    find(root, `${region} button`)?.click();
    expect(onRetry).toHaveBeenCalledTimes(1);
    const onRunningRetry = vi.fn();
    await show({ runningUnavailable: true, onRetry, onRunningRetry });
    find(root, `${region} button`)?.click();
    expect(onRunningRetry).toHaveBeenCalledTimes(1);
    expect(onRetry).toHaveBeenCalledTimes(1);
    await show({ runningUnavailable: true, runningRetrying: true });
    expect(find(root, `${region} button`)?.hasAttribute("disabled")).toBe(true);
    const recent = row("agent:main:notes", { id: "owner" }, Date.now() - 10);
    await show({ rows: [recent], runningUnavailable: true });
    expect(headings(root)).toEqual(["Running", "Recent"]);
    expect(find(root, sessionSelector("agent:main:notes"))).not.toBeNull();
  });

  it("keeps the history footer when a running row from outside the window is merged", async () => {
    const recent = Array.from({ length: 100 }, (_, index) =>
      row(`agent:main:recent-${index}`, { id: "owner" }, Date.now() - index - 10),
    );
    const extra = row("agent:main:older-run", { id: "owner" }, 1, { hasActiveRun: true });
    const { result } = viewProps({ rows: [extra, ...recent] });
    const input = { result: { ...result!, totalCount: 101 } };
    const { root, show } = await mountView({ ...input, runningExtras: new Set<string>() });
    const footer = () => text(root, ".activity-feed__main > .activity-feed__footer");
    expect(footer()).toBeUndefined();

    await show({ ...input, runningExtras: new Set([JSON.stringify(["main", extra.key])]) });
    expect(footer()).toBe("Showing 100 of 101");

    await show({ ...input, runningExtras: new Set<string>() });
    expect(footer()).toBeUndefined();
  });

  it("lists agent-owned global sessions separately and notes a truncated running list", async () => {
    const running = (agentId: string) =>
      row("global", { id: "owner" }, Date.now(), {
        agentId,
        sessionId: `global-${agentId}`,
        hasActiveRun: true,
        label: `Global ${agentId}`,
      });
    const { root } = await mountView({
      rows: [running("main"), running("work")],
      runningLimit: { total: 101 },
    });
    expect(all(root, '[data-activity-session="global"]')).toHaveLength(2);
    expect(text(root, ".activity-feed__day .activity-feed__footer")).toBe(
      "Showing 2 of 101 running sessions.",
    );
  });

  it.each([
    [
      { personId: null, query: "", time: "7d" },
      "No sessions in the last 7 days. Choose a longer period to see older sessions.",
    ],
    [{ personId: null, query: "", time: "90d" }, "No sessions in the last 90 days."],
    [{ personId: null, query: "deploy", time: "7d" }, "No sessions match these filters."],
    [{ personId: "online", query: "", time: "30d" }, "No sessions match these filters."],
  ] as const)("names why the feed is empty for %o", async (filters, expected) => {
    const { root } = await mountView({ filters, presenceViewers: [profile("online")] });
    expect(text(root, ".activity-feed__empty")).toBe(expected);
  });

  it("shows the list footer when matching sessions exceed the visible rows", async () => {
    const { result } = viewProps({ rows: [row("Visible session", { id: "owner" }, Date.now())] });
    const { root } = await mountView({ result: { ...result!, totalCount: 885 } });
    const footer = find(root, ".activity-feed__main .activity-feed__footer");
    expect(footer?.textContent.trim()).toBe("Showing 1 of 885");
    expect(find(root, ".activity-feed__main")?.lastElementChild).toBe(footer);
  });

  it.each(["stale sidebar", "catalog:native:gateway%3Alocal:Thread-1"] as const)(
    "opens displayed rows with configured routing for %s",
    async (key) => {
      const stale = key === "stale sidebar";
      const rows = stale
        ? (["chat", "dashboard"] as const).map((face, index) =>
            row(
              `agent:research:${face}:12345678-90ab-cdef-1234-567890abcde${index}`,
              { id: "owner" },
              Date.now(),
              { boardFace: face, displayName: `Research ${face}` },
            ),
          )
        : [row(key, { id: "owner" }, Date.now())];
      const context = connectedContext({
        basePath: "/control",
        agentsList: {
          defaultId: "main",
          mainKey: stale ? "main" : "workspace",
          scope: "per-sender",
          agents: [],
        },
      });
      Object.assign(context, {
        agentSelection: {
          state: { selectedId: stale ? "other" : "research" },
          subscribe: () => () => undefined,
        },
        ...(stale
          ? {
              sessions: {
                state: {
                  agentId: "other",
                  result: {
                    sessions: rows.map((session) => ({ ...session, displayName: "Old title" })),
                  },
                },
                subscribe: () => () => undefined,
              },
            }
          : {}),
      });
      const { root } = await mountView({ rows }, context);
      const links = all(root, "[data-activity-session] a.activity-feed__session-title");
      expect(links).toHaveLength(rows.length);
      for (const [index, session] of rows.entries()) {
        const link = links[index];
        const pathname = stale
          ? `/control/${session.boardFace}/research/research-${session.boardFace}-1234567890abcdef1234567890abcde${index}`
          : "/control/chat/research";
        const search = stale
          ? `?${SESSION_NAVIGATION_KEY_PARAM}=${encodeURIComponent(session.key)}`
          : "?catalog=native&host=gateway%3Alocal&thread=Thread-1";
        expect(link?.getAttribute("href")).toBe(`${pathname}${stale ? "" : search}`);
        link?.click();
        expect(context.navigate).toHaveBeenLastCalledWith(stale ? session.boardFace : "chat", {
          pathname,
          search,
        });
      }
    },
  );

  it.each([
    ["global", false, null],
    ["global", true, "/chat/qa-writer"],
  ] as const)("preserves %s with global scope %s", async (key, globalScope, href) => {
    const context = connectedContext({
      agentsList: {
        defaultId: "main",
        mainKey: "main",
        scope: globalScope ? "global" : "per-sender",
        agents: [],
      },
    });
    const { root } = await mountView(
      {
        rows: [
          row(key, { id: "owner" }, Date.now(), {
            agentId: "qa-writer",
            displayName: "Stored session",
          }),
        ],
      },
      context,
    );
    const item = find(root, "[data-activity-session] .activity-feed__session-title");
    expect(item?.textContent).toContain("Stored session");
    expect(item?.getAttribute("href")).toBe(href);
    if (!href) {
      item?.click();
      expect(context.navigate).not.toHaveBeenCalled();
    }
  });

  it("uses the creator's own identity before falling back to the owner", async () => {
    const owner = { actor: { type: "human" as const, id: "owner", label: "Avery" } };
    const unnamed = { id: "private@example.test" };
    const { root } = await mountView({
      rows: [
        row("Reassigned", { id: "creator", label: "Maya" }, 3, {
          owner: { actor: { type: "human", id: "other" } },
        }),
        row("Unnamed", unnamed, 2, { owner }),
        row("Owner only", unnamed, 1, { owner, createdActor: undefined }),
      ],
    });
    const label = (key: string) =>
      attr(root, sessionSelector(key, ".session-owner-chip"), "aria-label");
    expect(label("Reassigned")).toContain("Maya");
    expect(label("Owner only")).toContain("Avery");
    expect(find(root, sessionSelector("Unnamed", ".activity-feed__unknown-avatar"))).not.toBeNull();
    expect(label("Unnamed")).toBeUndefined();
  });

  it("renders agent-owned sessions and profile pictures without making agents or channels people", async () => {
    setAvatarGatewayOrigin("https://gateway.example.test");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = input instanceof Request ? input.url : input.toString();
      return new Response(new Uint8Array([1, 2, 3]), {
        headers: { "content-type": url.endsWith("/avatar/research") ? "image/jpeg" : "image/png" },
      });
    });
    URL.createObjectURL ??= () => "";
    URL.revokeObjectURL ??= () => undefined;
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob) =>
      "type" in blob && blob.type === "image/png" ? "blob:human" : "blob:agent",
    );
    const agent = {
      type: "agent" as const,
      id: "research",
      identity: { type: "agent" as const, id: "research" },
      avatarUrl: "/avatar/research",
    };
    const human = {
      type: "human" as const,
      id: "person",
      identity: { type: "profile" as const, id: "person" },
      label: "Person",
      avatarUrl: "/api/users/person/avatar",
    };
    const channel = {
      ...human,
      identity: { type: "legacy" as const, actorType: "human", source: "channel", id: "person" },
    };
    const rows = [
      row("Human session", human, 3, { owner: { actor: human }, channel: "discord" }),
      row("Agent session", agent, 2, { owner: { actor: agent } }),
      row("Unattributed session", agent, Date.now() - 2, {
        owner: undefined,
        createdActor: undefined,
        agentId: "research",
      }),
      row("Channel session", channel, 1, { owner: { actor: channel } }),
    ];
    const context = connectedContext({
      agentsList: {
        defaultId: "main",
        mainKey: "main",
        scope: "per-sender",
        agents: [
          { id: "main", kind: "agent" },
          { id: "research", kind: "agent", identity: { avatarUrl: "/avatar/research" } },
        ],
      },
    });
    const { result } = viewProps({ rows });
    const { root, settle } = await mountView(
      {
        result: {
          ...result!,
          people: [
            {
              identity: human.identity,
              label: human.label,
              avatarUrl: human.avatarUrl,
              sessionCount: 1,
            },
          ],
        },
      },
      context,
    );
    find(root, ".activity-feed__people-trigger")?.click();
    await settle();
    await waitForFast(async () => {
      await settle();
      expect(
        attr(root, '[data-activity-session="Human session"] .session-owner-chip img', "src"),
      ).toBe("blob:human");
      expect(attr(root, '[data-activity-person="person"] img', "src")).toBe("blob:human");
    });
    expect(find(root, '[data-activity-person="research"]')).toBeNull();
    for (const key of ["Agent session", "Unattributed session"]) {
      expect(find(root, sessionSelector(key, ".session-owner-chip"))).toBeNull();
      expect(find(root, sessionSelector(key, ".activity-feed__unknown-avatar"))).toBeNull();
      expect(find(root, sessionSelector(key, ".session-row__agent"))).not.toBeNull();
    }
  });
});

describe("session activity people filter", () => {
  it.each([false, true])(
    "keeps unnamed identities private and unresolved (phone: %s)",
    async (phone) => {
      vi.stubGlobal("matchMedia", (query: string) =>
        createMediaQueryList(query, phone && query === ACTIVITY_PHONE_QUERY),
      );
      const privateId = "private-login@example.test";
      const opaqueId = "0123456789abcdef";
      const { result } = viewProps({
        rows: [
          row("Unresolved session", { id: privateId }, 1),
          row("Shared owner session", { id: GATEWAY_OWNER_PROFILE_ID }, 2),
        ],
      });
      const input = {
        presenceViewers: [profile(opaqueId, { name: " ", email: "other-private@example.test" })],
        result: {
          ...result!,
          people: [
            { id: privateId },
            { id: opaqueId },
            { id: "named", label: "Public person" },
            { id: GATEWAY_OWNER_PROFILE_ID },
          ].map(({ id, label }) => ({
            identity: { type: "profile" as const, id },
            label,
            sessionCount: 1,
          })),
        },
      };
      const { root, settle, show } = await mountView(input);
      find(root, ".activity-feed__people-trigger")?.click();
      await settle();
      const unresolved = find(root, "[data-activity-unresolved]")!;
      expect(all(unresolved, "[data-activity-person]")).toHaveLength(2);
      const name = (id: string) =>
        text(root, `[data-activity-person="${id}"] .activity-feed__people-name`);
      expect(name(privateId)).toBe("Person");
      expect(
        find(unresolved, `[data-activity-person="${privateId}"] .activity-feed__unknown-avatar`),
      ).not.toBeNull();
      expect(name(opaqueId)).toBe("01234567…");
      expect(find(unresolved, '[data-activity-person="named"]')).toBeNull();
      expect(name(GATEWAY_OWNER_PROFILE_ID)).toBe("Shared owner");
      expect(find(unresolved, `[data-activity-person="${GATEWAY_OWNER_PROFILE_ID}"]`)).toBeNull();
      expect(document.body.textContent).not.toContain("private-");
      const session = find(root, sessionSelector("Unresolved session"))!;
      expect(find(session, ".activity-feed__unknown-avatar")).not.toBeNull();
      expect(find(session, ".session-owner-chip")).toBeNull();
      await show({ ...input, filters: { personId: privateId, query: "", time: "7d" } });
      expect(text(root, ".activity-profile__name")).toBe("Person");
      expect(document.body.textContent).not.toContain("private-");
    },
  );

  it("marks the chosen person and gives a new person the longer period", async () => {
    const onFiltersChange = vi.fn();
    const { root, settle } = await mountView({
      filters: { personId: null, query: "release", time: "7d" },
      onFiltersChange,
    });
    const trigger = find(root, "#activity-feed-people-trigger")!;
    trigger.click();
    await settle();
    expect(attr(root, '[data-activity-person=""]', "aria-pressed")).toBe("true");
    find(root, '[data-activity-person="offline"]')?.click();
    await settle();
    expect(onFiltersChange).toHaveBeenCalledWith({
      personId: "offline",
      query: "release",
      time: "30d",
    });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });

  it("groups connection diagnostics behind the presence and marks the sessions the person is viewing", async () => {
    const entry = {
      ts: 1,
      host: "openclaw-control-ui",
      clientId: "openclaw-control-ui",
      mode: "webchat",
      deviceFamily: "Mac",
      platform: "MacIntel",
      ip: "203.0.113.7",
      timeZone: "Europe/Vienna",
    };
    const person: PresenceViewer = {
      id: "online",
      identity: { type: "profile", id: "online" },
      email: "online@example.test",
      watchedSessions: ["agent:main:first", "agent:main:second", "missing"],
      entries: [
        entry,
        { ...entry, lastInputSeconds: 30 },
        { ...entry, lastInputSeconds: 5 },
        { ...entry, ip: "203.0.113.8" },
        { ts: 1, host: "Alice's Mac", platform: "Win32", deviceFamily: "Mac16,6" },
        { ts: 2, host: "Alice's phone" },
      ],
    };
    const { root, settle } = await mountView({
      filters: { personId: "online", query: "", time: "7d" },
      rows: ["first", "second", "unwatched"].map((name, index) =>
        row("agent:main:" + name, { id: "online" }, (index + 1) * 10),
      ),
      presenceViewers: [person],
    });
    expect(text(root, '[data-activity-identity="online"] h1')).toBe("Person");
    expect(text(root, ".activity-profile__presence-state")).toBe("Online");
    const trigger = find(root, ".activity-profile__presence-trigger")!;
    trigger.click();
    await settle();
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(find(root, '[aria-label="Connection details · 6"]')).not.toBeNull();
    const groups = all(root, ".activity-profile__connection");
    expect(groups).toHaveLength(4);
    expect(groups[0]?.textContent).toContain("3 connections");
    expect(groups[0]?.textContent).toContain("Last input 5s ago");
    expect(groups[0]?.textContent).toContain("203.0.113.7");
    expect(groups[0]?.textContent).toContain("Europe/Vienna");
    expect(groups[1]?.textContent).toContain("1 connection");
    expect(groups[1]?.textContent).toContain("203.0.113.8");
    expect(groups.map((group) => text(group, "strong"))).toEqual([
      "Mac · Web app",
      "Mac · Web app",
      "Mac16,6 · Windows",
      "Alice's phone",
    ]);
    expect(keys(root, ".activity-feed__session-viewing")).toEqual([
      "agent:main:first",
      "agent:main:second",
    ]);
  });

  it("requires exact case when resolving a selected server profile facet", async () => {
    const personId = "Offline";
    const input = {
      filters: { personId, query: "", time: "7d" as const },
      rows: [
        row("Visible session", { id: personId, label: "Row actor" }, 10, {
          participants: [{ identity: { type: "profile", id: personId }, label: "Preview actor" }],
        }),
      ],
    };
    const { root, show } = await mountView({ ...input, result: undefined, loading: true });
    expect(find(root, ".activity-feed__not-found")).toBeNull();
    expect(text(root, '.activity-feed__loading [role="status"]')).toContain("Loading");

    await show(input);
    expect(text(root, ".activity-feed__not-found p")).toBe(
      "This person doesn’t appear in your Activity results.",
    );
    expect(find(root, "[data-activity-identity]")).toBeNull();
    expect(find(root, "[data-activity-session]")).toBeNull();
  });

  it("never joins raw presence into an online profile Activity page", async () => {
    const { root, settle } = await mountView({
      filters: { personId: "online", query: "", time: "7d" },
      rows: [row("raw-watch", { id: "online" }, 10)],
      presenceViewers: [
        profile("online", { name: "Profile person", entries: [{ host: "Profile device", ts: 1 }] }),
        {
          id: "online",
          name: "Raw collider",
          watchedSessions: ["raw-watch"],
          entries: [{ host: "Raw device", ts: 1 }],
        },
      ],
    });
    const identity = find(root, "[data-activity-identity]")!;
    expect(text(identity, "h1")).toBe("Profile person");
    expect(text(identity, ".activity-profile__presence-state")).toBe("Online");
    find(identity, ".activity-profile__presence-trigger")?.click();
    await settle();
    expect(text(root, ".activity-profile__connection")).toContain("Profile device");
    expect(root.textContent).not.toContain("Raw device");
    expect(find(root, ".activity-feed__session-viewing")).toBeNull();
  });

  it("leaves the profile through its back link and changes the period in place", async () => {
    const onFiltersChange = vi.fn();
    const { root, settle } = await mountView({
      filters: { personId: "online", query: "release", time: "30d" },
      rows: [row("Release session", { id: "online", label: "Online person" }, Date.now())],
      onFiltersChange,
    });
    expect(find(root, ".activity-feed__people-trigger")).toBeNull();
    expect(attr(root, ".activity-profile__crumb a", "href")).toBe("/activity");
    expect(text(root, ".activity-feed__period-full")).toBe("Last 30 days");
    find(root, ".activity-feed__period-trigger")?.click();
    await settle();
    all(root, '[role="menuitemradio"]')
      .find((item) => item.textContent.includes("90"))
      ?.click();
    await settle();
    expect(onFiltersChange).toHaveBeenCalledWith({
      personId: "online",
      query: "release",
      time: "90d",
    });
  });

  it("goes back to the list with its filters and its place, and to the People button", async () => {
    const list = { personId: null, query: "", time: "90d" as const };
    const rows = [row("agent:main:first", { id: "online" }, Date.now())];
    const { root, show, settle } = await mountView({ filters: list, rows });
    const main = find(root, ".activity-feed__main")!;
    main.scrollTop = 240;
    main.dispatchEvent(new Event("scroll"));
    await settle();

    await show({ filters: { ...list, personId: "online", time: "30d" }, rows });
    expect(main.scrollTop).toBe(0);
    const back = find(root, ".activity-profile__crumb a")!;
    expect(back.getAttribute("href")).toBe("/activity?time=90d");
    // The shell follows the link. A key press counts as a click without a pointer.
    back.addEventListener("click", (event) => event.preventDefault());
    back.click();

    await show({ filters: list, rows });
    expect(main.scrollTop).toBe(240);
    expect(document.activeElement).toBe(find(root, "#activity-feed-people-trigger"));
  });
});

describe("session activity search", () => {
  const search = (root: HTMLElement, value: string) =>
    find(root, "cds-search")?.dispatchEvent(
      new CustomEvent("cds-search-input", { detail: { value }, bubbles: true, composed: true }),
    );

  it("waits for a pause in typing", async ({ onTestFinished }) => {
    const onFiltersChange = vi.fn();
    const { root } = await mountView({ onFiltersChange });
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    search(root, "rel");
    search(root, "release");
    await vi.advanceTimersByTimeAsync(199);
    expect(onFiltersChange).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(onFiltersChange).toHaveBeenCalledExactlyOnceWith({
      personId: null,
      query: "release",
      time: "7d",
    });

    onFiltersChange.mockClear();
    search(root, "");
    expect(onFiltersChange).toHaveBeenCalledExactlyOnceWith({
      personId: null,
      query: "",
      time: "7d",
    });
  });

  it("applies the text at once with a filter that is chosen before the pause", async () => {
    const onFiltersChange = vi.fn();
    const { root, settle } = await mountView({ onFiltersChange });
    find(root, ".activity-feed__period-trigger")?.click();
    await settle();
    search(root, "deploy");
    all(root, '[role="menuitemradio"]')
      .find((item) => item.textContent.includes("90"))
      ?.click();
    expect(onFiltersChange).toHaveBeenCalledExactlyOnceWith({
      personId: null,
      query: "deploy",
      time: "90d",
    });
  });
});

it("keeps the order of rows that somebody reads until they are back at the top", async () => {
  const first = row("agent:main:first", { id: "owner" }, 20);
  const second = row("agent:main:second", { id: "owner" }, 10);
  const { root, show, settle } = await mountView({ rows: [first, second] });
  expect(keys(root)).toEqual([first.key, second.key]);
  const main = find(root, ".activity-feed__main")!;
  main.scrollTop = 120;
  main.dispatchEvent(new Event("scroll"));
  await settle();
  await show({ rows: [{ ...second, updatedAt: 30, displayName: "Second again" }, first] });
  expect(keys(root)).toEqual([first.key, second.key]);
  expect(text(root, sessionSelector(second.key, ".activity-feed__session-title"))).toBe(
    "Second again",
  );
  main.scrollTop = 0;
  main.dispatchEvent(new Event("scroll"));
  await waitForFast(async () => {
    await settle();
    expect(keys(root)).toEqual([second.key, first.key]);
  });
});

it("keeps chats with attached automations visible as ordinary sessions", async () => {
  const owner = { id: "owner", label: "Owner" };
  const { root } = await mountView({
    rows: ["Plan reports", "Check schedules"].map((label) =>
      row(label, owner, Date.now(), { hasAutomation: true }),
    ),
  });
  expect(all(root, "[data-activity-session]")).toHaveLength(2);
  expect(root.textContent).not.toContain("via automation");
});

describe("session activity live status", () => {
  it("keeps awaited commands in Running without promoting detached or descendant work", async () => {
    const owner = { id: "owner" };
    const waiting = row("agent:main:awaited", owner, 1, {
      hasActiveRun: false,
      activeRunIds: [],
      backgroundProcessCount: 1,
      waitingForBackgroundProcess: true,
      yieldWaitReasons: ["background-command"],
    });
    const detached = row("agent:main:detached", owner, 2, {
      hasActiveRun: false,
      backgroundProcessCount: 1,
    });
    const parent = row("agent:main:parent", owner, 3, {
      hasActiveRun: false,
      hasActiveSubagentRun: true,
      yieldWaitReasons: ["children"],
    });
    const { root, show } = await mountView({ rows: [parent, detached, waiting] });
    const running = find(root, ".activity-feed__day")!;
    expect(text(running, "h3")).toBe("Running");
    expect(keys(running)).toEqual([waiting.key]);
    const spinner = (key: string) => find(root, sessionSelector(key, RUNNING));
    expect(spinner(waiting.key)).not.toBeNull();
    expect(spinner(detached.key)).toBeNull();
    expect(spinner(parent.key)).toBeNull();
    await show({
      rows: [
        parent,
        detached,
        { ...waiting, waitingForBackgroundProcess: undefined, yieldWaitReasons: undefined },
      ],
    });
    expect(headings(root)).toEqual(["Recent"]);
    expect(spinner(waiting.key)).toBeNull();
  });

  it("shows the live headline only for exact active observer membership", async () => {
    const now = Date.now();
    const owner = { id: "owner", label: "Owner" };
    const digest = (runId: string) => ({
      headline: "  Waiting on a fake approval  ",
      health: "waiting-on-user" as const,
      revision: 1,
      runId,
      updatedAt: now,
    });
    const rows = (
      [
        ["Digest run", ["fallback-run", "digest run:a/b"], "digest run:a/b", true],
        ["Stale digest", ["current-run"], "ended-run", true],
        ["Active run fallback", ["fallback run:a/b"], null, true],
        ["Inactive run", ["inactive-run"], "inactive-run", undefined],
      ] satisfies [string, string[], string | null, boolean | undefined][]
    ).map(([key, activeRunIds, digestId, hasActiveRun], index) =>
      row(key, owner, now - index * 500, {
        activeRunIds,
        hasActiveRun,
        ...(digestId ? { observerDigest: digest(digestId) } : {}),
        ...(key === "Inactive run" ? { status: "running" } : {}),
      }),
    );
    const { root } = await mountView({ rows });
    expect(find(root, sessionSelector("Digest run", RUNNING))).not.toBeNull();
    const headline = (key: string) =>
      find(root, `[data-activity-recap="${key}"] .activity-feed__session-headline`);
    expect(headline("Digest run")?.textContent.trim()).toBe("Waiting on a fake approval");
    expect(headline("Digest run")?.dataset["health"]).toBe("waiting-on-user");
    for (const key of ["Stale digest", "Active run fallback", "Inactive run"]) {
      expect(headline(key)).toBeNull();
    }
  });
});
