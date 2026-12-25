import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import type { ChatDetailsProps } from "@ui/pages/chat/components/chat-details-types.ts";
import { fnv1aUtf16 } from "@openclaw-src/shared/fnv1a.js";
import { createApplicationGateway } from "@ui/test-helpers/application-context-fixtures.ts";
import { expect, it, vi } from "vitest";
import {
  publication,
  pullRequest,
  sessionBranch,
} from "../../questions-approvals/delivery/testing/pull-requests";
import type { ChatCiAutomation } from "../../questions-approvals/delivery/views/chat-ci-automation";
import { flush, settle, waitFor } from "../../tools/cards/testing/settle";
import {
  DESKTOP_WORDS,
  mountDetailsSession,
  provideDetailsContext,
  stubAnimations,
} from "./testing/details-fixture";
import { componentOf, screen, words } from "./testing/screen";

/**
 * Port of ui/src/pages/chat/components/chat-details-session.test.ts. Its tests of the environment
 * by itself are in ../environment/chat-details-environment.spec.ts.
 */
async function mount(
  patch: Partial<ChatDetailsProps> = {},
  source?: { gateway: ApplicationGateway },
) {
  stubAnimations();
  provideDetailsContext(source);
  const view = await mountDetailsSession(patch);
  const element = view.query("openclaw-chat-details-session")!;
  return Object.assign(element, {
    facts: () => view.data,
    async update(next: Partial<ChatDetailsProps> = {}) {
      view.update(next);
      await settle();
    },
    async show(inputs: { desktop?: boolean; presented?: boolean }) {
      view.set(inputs);
      await settle();
    },
  });
}

const ciAutomation = (element: Element) => componentOf<ChatCiAutomation>(element);

it("hides only the authenticated viewer's complete self-only desktop People section", async () => {
  const self = { identity: { type: "profile", id: "alex" }, label: "Alex" } as const;
  const actor = { type: "human", id: "native-alex", ...self } as const;
  const { gateway, publish } = createApplicationGateway();
  const element = await mount(
    {
      sessionFactsReady: true,
      desktopPresentation: DESKTOP_WORDS,
    },
    { gateway },
  );
  await element.show({ desktop: true });
  const section = () => element.querySelector('[data-details-group="people"]');
  const select = async (facts: Partial<GatewaySessionRow>, visible: boolean) => {
    await element.update({
      selectedSession: { key: "agent:main:details", kind: "direct", ...facts },
    });
    expect(Boolean(section())).toBe(visible);
  };
  const onlySelf = {
    owner: { actor },
    createdActor: actor,
    participants: [self],
    participantCount: 1,
  };
  await select(onlySelf, true);
  publish({
    ...gateway.snapshot,
    selfUser: {
      id: "unrelated-native-id",
      identity: self.identity,
      name: "Different display name",
    },
  });
  await waitFor(() => expect(section()).toBeNull());
  await select({ owner: { actor }, createdActor: actor }, false);
  await select({ owner: { actor }, participants: [], participantCount: 0 }, false);
  await select({ ...onlySelf, participantCount: undefined }, false);
  await select({ ...onlySelf, participants: [self, { ...self, label: "Duplicate self" }] }, false);
  const other = { identity: { type: "profile", id: "other" }, label: "Alex" } as const;
  await select(
    { owner: { actor: { type: "human", id: "other", ...other } }, participantCount: 0 },
    true,
  );
  await select({ ...onlySelf, expandedParticipants: [self, other], participantCount: 2 }, true);
  for (const facts of [
    { ...onlySelf, participantCount: 2 },
    { ...onlySelf, owner: { actor: { type: "human" as const, id: "alex", label: "Alex" } } },
    { ...onlySelf, createdActor: { type: "human" as const, id: "alex", label: "Alex" } },
    {
      participantCount: 1,
      participants: [
        {
          identity: {
            type: "remote" as const,
            pluginId: "chat",
            domain: "team",
            idKind: "user",
            id: "alex",
          },
          label: "Alex",
        },
      ],
    },
  ]) {
    await select(facts, true);
  }
  await select(onlySelf, false);
  await element.update({ sessionFactsReady: false });
  expect(section()).not.toBeNull();
  await element.update({ sessionFactsReady: true });
  expect(section()).toBeNull();
  publish({ ...gateway.snapshot, selfUser: { id: "alex", name: "Alex" } });
  await waitFor(() => expect(section()).not.toBeNull());
  publish({ ...gateway.snapshot, selfUser: undefined });
  await waitFor(() => expect(section()).not.toBeNull());
  await element.update({ sessionFactsReady: false, userId: self.identity.id });
  expect(section()).not.toBeNull();
  await element.update({
    cachedDetails: {
      locale: "en",
      selfOnlyPeople: true,
      session: { createdActor: actor, participantCount: 0 },
    },
  });
  expect(section()).toBeNull();
  await select({ ...onlySelf, participantCount: 2 }, true);
  await select({ ...onlySelf, createdActor: { type: "human", id: "untyped" } }, true);
  await select({ ...onlySelf, participants: [other] }, true);
  await select(onlySelf, false);
  const sharing: NonNullable<ChatDetailsProps["sharing"]> = {
    loading: false,
    result: {
      sessionKey: "agent:main:details",
      members: [{ identityId: "silent", addedAt: 1 }],
      identities: [{ type: "human", id: "silent" }],
      role: "owner",
      allowedVisibilities: ["shared"],
    },
  };
  await element.update({ sharing });
  expect(section()).not.toBeNull();
  await element.update({ sharing: { ...sharing, sessionId: "previous-session" } });
  expect(section()).toBeNull();
  await element.update({ userId: other.identity.id });
  expect(section()).not.toBeNull();
  await element.update({ userId: self.identity.id });
  publish({ ...gateway.snapshot, selfUser: null });
  await waitFor(() => expect(section()).not.toBeNull());
});

it("omits empty linked-work disclosures and opens arriving pull requests", async () => {
  const element = await mount();
  const linkedWork = () =>
    element.querySelector(
      '[data-details-group="pull-requests"], [data-details-group="automations"], [data-details-group="subagents"], [data-details-group="processes"]',
    );
  expect(linkedWork()).toBeNull();
  await element.update({
    pullRequests: [pullRequest()],
  });
  const group = element.querySelector<HTMLDetailsElement>('[data-details-group="pull-requests"]')!;
  expect(group.open).toBe(true);
  expect(group.querySelector("summary")?.textContent).toContain("Pull requests");
  group.open = false;
  group.dispatchEvent(new Event("toggle"));
  flush();
  await element.update();
  expect(group.open).toBe(false);
  const pullRequests = element.facts().pullRequests;
  await element.update({ pullRequests: [] });
  expect(linkedWork()).toBeNull();
  expect(element.querySelector(".chat-details-session > summary")).toBeNull();
  const openChanges = vi.fn();
  await element.update({ onOpenSessionDiff: openChanges });
  expect(element.querySelector('[data-details-group="pull-requests"]')).toBeNull();
  expect(element.querySelector('[data-details-group="environment"]')).toBeNull();
  expect(openChanges).not.toHaveBeenCalled();
  await element.update({ onOpenSessionDiff: undefined });
  expect(linkedWork()).toBeNull();
  await element.update({ pullRequests });
  expect(
    element.querySelector<HTMLDetailsElement>('[data-details-group="pull-requests"]')?.open,
  ).toBe(true);
});

it("keeps immutable creator, mutable owner and participants distinct without claiming live presence", async () => {
  const element = await mount({
    selectedSession: {
      key: "agent:main:details",
      kind: "direct",
      createdActor: { type: "human", id: "creator", label: "Original creator" },
      owner: { actor: { type: "human", id: "owner", label: "Current owner" } },
      participants: [{ identity: { type: "profile", id: "participant" }, label: "Contributor" }],
      participantCount: 3,
    },
  });
  const creatorText = () => element.querySelector(".chat-details__creator")?.textContent;
  const participants = element.querySelector<HTMLDetailsElement>(".chat-details__participants")!;
  expect(creatorText()).toContain("Original creator");
  expect(creatorText()).not.toContain("Current owner");
  expect(participants.textContent).toContain("Current owner");
  expect(element.textContent).toContain("3 participants");
  expect(element.textContent).toContain("2 more participants");
  expect(element.textContent).not.toMatch(/online|viewers/iu);
  expect(participants.open).toBe(false);
  const replaceOwner = async (actor: NonNullable<GatewaySessionRow["owner"]>["actor"]) => {
    await element.update({
      selectedSession: { ...element.facts().selectedSession!, owner: { actor } },
    });
  };
  for (const desktop of [false, true]) {
    await element.show({ desktop });
    await element.update({
      desktopPresentation: desktop ? DESKTOP_WORDS : undefined,
      desktopDisclosures: { expanded: { people: true }, onExpandedChange() {} },
    });
    const owners: NonNullable<GatewaySessionRow["owner"]>["actor"][] = [
      { type: "human", id: "replacement", label: "Replacement owner" },
      { type: "agent", id: "fallback-id" },
      { type: "system" },
    ];
    for (const actor of owners) {
      await replaceOwner(actor);
      expect(words(element.querySelector(".chat-details__person"))).toBe(
        `Owner${actor.label || actor.id || actor.type}`,
      );
      expect(creatorText()).toContain("Original creator");
    }
  }
  await replaceOwner({
    type: "human",
    id: "projected",
    label: "Projected owner",
    identity: { type: "profile", id: "projected" },
  });
  await vi.dynamicImportSettled();
  await waitFor(() =>
    expect(element.querySelector(".chat-details-people")?.textContent).toContain("Projected owner"),
  );
  expect(element.querySelector(".chat-details__person")).toBeNull();
});

it("shows participant controls only while the session has participants", async () => {
  const element = await mount();
  expect(element.querySelector(".chat-details__meta-actions")).toBeNull();
  await element.update({
    selectedSession: {
      ...element.facts().selectedSession!,
      participants: [{ identity: { type: "profile", id: "participant" }, label: "Contributor" }],
    },
  });
  expect(element.querySelector(".chat-details__participants")?.textContent).toContain(
    "1 participants",
  );
  await element.update({
    selectedSession: { ...element.facts().selectedSession!, participantCount: 0 },
  });
  expect(element.querySelector(".chat-details__meta-actions")).toBeNull();
});

it("uses the current PR renderer and preserves CI session identity and branch dismissal", async () => {
  const element = await mount({
    pullRequestsSessionId: "incarnation-7",
    pullRequests: [
      pullRequest({
        title: "A compact PR title",
        additions: 84,
        deletions: 41,
        checks: undefined,
        checksUrl: undefined,
      }),
    ],
  });
  await waitFor(() =>
    expect(words(element.querySelector(".chat-pr__title"))).toBe("A compact PR title"),
  );
  const link = element.querySelector(".chat-pr__link")!;
  expect(link.getAttribute("href")).toBe("https://github.com/openclaw/openclaw/pull/103469");
  expect(element.querySelector("openclaw-chat-ci-automation")).toBeNull();
  const trigger = element.querySelector<HTMLButtonElement>(".chat-pr__actions button")!;
  trigger.click();
  await waitFor(() => expect(trigger.getAttribute("aria-expanded")).toBe("true"));
  const menu = document.querySelector(".chat-pr-menu")!;
  for (const fact of ["openclaw/openclaw", "#103469", "Open", "+84", "−41"]) {
    expect(words(menu)).toContain(fact);
  }
  screen(menu)
    .get("menuitem", /CI monitoring/u)
    .click();
  await vi.dynamicImportSettled();
  await waitFor(() =>
    expect(menu.querySelector('openclaw-chat-ci-automation [role="switch"]')).not.toBeNull(),
  );
  const automation = menu.querySelector("openclaw-chat-ci-automation")!;
  const inputs = () => ciAutomation(automation);
  expect(inputs().sessionId()).toBe("incarnation-7");
  expect(inputs().presented()).toBe(true);
  trigger.click();
  await waitFor(() => expect(inputs().presented()).toBe(false));
  expect(menu.contains(automation)).toBe(true);
  await element.update({
    pullRequests: [],
    pullRequestsBranch: sessionBranch(),
    pullRequestsBranchDismissed: true,
  });
  expect(element.querySelector(".chat-pr")).toBeNull();
});

it.each([false, true])(
  "omits subsessions from Details, including retained snapshots (desktop=%s)",
  async (desktop) => {
    const parent = "agent:main:details";
    const child = (key: string, label: string): GatewaySessionRow => ({
      key,
      label,
      kind: "direct",
      parentSessionKey: parent,
      status: "done",
    });
    const ordinary = child("agent:main:acp:coder", "Ordinary child");
    const native = child("agent:main:subagent:review", "Native review");
    const element = await mount({
      subagentSessions: [ordinary, native],
      subagentSessionsHydrated: true,
      onOpenSubagent: vi.fn(),
      onOpenSubagents: vi.fn(),
      desktopPresentation: DESKTOP_WORDS,
    });
    await element.show({ desktop });
    await waitFor(() => expect(element.textContent).toContain("Native review"));
    expect(element.textContent).not.toContain("Ordinary child");
    await element.update({ subagentSessions: [ordinary] });
    expect(element.querySelector('[data-details-group="subagents"]')).toBeNull();
    await element.update({
      subagentSessionsHydrated: false,
      cachedDetails: {
        locale: "en",
        subagents: {
          total: 1,
          rows: [{ key: ordinary.key, label: ordinary.label!, status: "done", listed: false }],
          counts: [{ status: "done", count: 1, listed: false }],
        },
      },
    });
    expect(element.querySelector('[data-details-group="subagents"]')).toBeNull();
  },
);

it("groups every direct subagent with counts, live activity first, and a bounded preview", async () => {
  const parent = "agent:main:details";
  const child = (slug: string, state: Partial<GatewaySessionRow>): GatewaySessionRow => ({
    key: `agent:main:subagent:${slug}`,
    kind: "direct",
    label: slug,
    spawnedBy: parent,
    ...state,
  });
  const active = child("review", {
    hasActiveRun: true,
    activeRunIds: ["run-1"],
    sessionId: "child-1",
    startedAt: Date.now() - 65_000,
    observerDigest: {
      runId: "run-1",
      revision: 1,
      updatedAt: 1,
      headline: "Comparing themes",
      health: "on-track",
    },
  });
  const openSubagents = vi.fn();
  const element = await mount({
    selectedSession: { key: parent, kind: "direct", hasActiveSubagentRun: true },
    subagentSessions: [
      active,
      child("queued", { status: "queued" }),
      child("docs", { status: "done" }),
      child("bench", { status: "timeout" }),
      child("lint", { status: "killed" }),
      child("archived", { status: "done", archived: true }),
      child("other-parent", { status: "done", spawnedBy: "agent:main:elsewhere" }),
    ],
    subagentSessionsHydrated: true,
    onOpenSubagents: openSubagents,
  });
  expect(element.querySelector('[data-details-group="processes"]')).toBeNull();
  const lane = element.querySelector<HTMLDetailsElement>('[data-details-group="subagents"]')!;
  expect(lane.open).toBe(true);
  const summary = lane.querySelector("summary")!;
  expect(words(summary.querySelector(".chat-details__tally-summary"))).toBe(
    "1 running · 1 queued · 1 done · 1 failed · 1 stopped",
  );
  expect(
    [...summary.querySelectorAll<HTMLElement>(".chat-details__tally-segment")].map(
      (segment) => segment.dataset.state,
    ),
  ).toEqual(["done", "failed", "stopped", "running", "queued"]);
  await vi.dynamicImportSettled();
  const live = lane.querySelector(".chat-subagent-activity")!;
  expect(live).not.toBeNull();
  expect(live.querySelector(".chat-details__agent-avatar")?.getAttribute("style")).toContain(
    String(fnv1aUtf16(active.key) % 360),
  );
  expect(words(live.querySelector(".chat-subagent-activity__name"))).toBe("review");
  const shownKeys = () =>
    [...live.querySelectorAll<HTMLElement>("[data-subagent-session-key]")].map((row) =>
      row.dataset.subagentSessionKey?.replace("agent:main:subagent:", ""),
    );
  expect(shownKeys()).toEqual(["review", "queued", "bench"]);
  const more = lane.querySelector<HTMLButtonElement>(".chat-details__more")!;
  expect(words(more)).toBe("Show 2 more");
  more.click();
  flush();
  expect(shownKeys()).toEqual(["review", "queued", "bench", "lint", "docs"]);
  expect(words(more)).toBe("Show less");
  expect(
    live
      .querySelector('[data-subagent-session-key="agent:main:subagent:bench"]')
      ?.querySelector(".chat-subagent-activity__status")?.textContent,
  ).toBe("Failed");
  const review = live.querySelector('[data-subagent-session-key="agent:main:subagent:review"]')!;
  expect(words(review.querySelector(".chat-subagent-activity__status"))).toBe("Comparing themes");
  expect(review.querySelector(".chat-subagent-activity__elapsed-compact")?.textContent).not.toBe(
    "",
  );
  lane.querySelector<HTMLButtonElement>(".chat-details__navigation")!.click();
  expect(openSubagents).toHaveBeenCalledOnce();
  await element.show({ presented: false });
  expect(element.querySelector(".chat-subagent-activity")).toBeNull();
  lane.querySelector<HTMLButtonElement>(".chat-details__navigation")?.click();
  expect(openSubagents).toHaveBeenCalledOnce();
  await element.show({ presented: true });
  await element.update({
    selectedSession: { key: parent, kind: "direct", hasActiveSubagentRun: false },
    subagentSessions: [child("done", { status: "done" })],
  });
  const finished = element.querySelector('[data-details-group="subagents"]')!;
  await waitFor(() =>
    expect(words(finished.querySelector(".chat-details__tally-summary"))).toBe("1 done"),
  );
  expect(finished.querySelector(".chat-details__more")).toBeNull();
  await waitFor(() => expect(finished.querySelector(".chat-subagent-activity")).not.toBeNull());
  const completed = finished.querySelector(".chat-subagent-activity")!;
  expect(words(completed.querySelector(".chat-subagent-activity__status"))).toBe("Completed");
  await element.update({ subagentSessionsHydrated: false });
  expect(element.querySelector('[data-details-group="subagents"]')).toBeNull();
});

it("shows live environment facts without duplicating composer context", async () => {
  const element = await mount({
    detailsWorkspace: { label: "project", root: "/workspace/project", branch: "feature/details" },
    selectedSession: {
      key: "agent:main:details",
      kind: "direct",
      execNode: "Design workstation",
      model: "demo-model",
      totalTokens: 64000,
      totalTokensFresh: true,
      contextTokens: 128000,
      inputTokens: 1200,
      outputTokens: 450,
    },
  });
  await vi.dynamicImportSettled();
  const environment = element.querySelector('[data-details-group="environment"]')!;
  await waitFor(() => expect(environment.textContent).toContain("feature/details"));
  expect(environment.textContent).not.toContain("Design workstation");
  expect(environment.textContent).not.toContain("/workspace/project");
  expect(environment.querySelector('[aria-label="Copy path"]')).toBeNull();
});

it.each([
  "/home/private-user/.openclaw/workspace/",
  "C:\\Users\\private-user\\.openclaw\\workspace\\",
])("keeps an unlabelled workspace's private parent path out of Details: %s", async (root) => {
  const element = await mount({
    detailsWorkspace: { root, label: null, branch: "feature/details" },
  });
  const environment = element.querySelector('[data-details-group="environment"]')!;
  await waitFor(() => expect(environment.textContent).toContain("feature/details"));
  expect(environment.textContent).not.toContain(root);
  expect(environment.textContent).not.toContain("private-user");
  for (const metadata of environment.querySelectorAll("[title], [aria-label]")) {
    expect(metadata.getAttribute("title") ?? "").not.toContain("private-user");
    expect(metadata.getAttribute("aria-label") ?? "").not.toContain("private-user");
  }
});

it.each([false, true])(
  "keeps branch publication on the existing Environment row (desktop=%s)",
  async (desktop) => {
    const branch = sessionBranch({
      branch: "feature/environment-publication",
      additions: 7,
      deletions: 2,
    });
    const onPublish = vi.fn();
    const onOpenSessionDiff = vi.fn();
    const element = await mount({
      detailsWorkspace: { root: "/synthetic/project", label: "project", branch: branch.branch },
      pullRequestsBranch: branch,
      githubPublication: publication({ onPublish }),
      onOpenSessionDiff,
    });
    await element.show({ desktop });
    const environment = element.querySelector('[data-details-group="environment"]')!;
    await vi.dynamicImportSettled();
    await waitFor(() =>
      expect(words(environment.querySelector("button.chat-pr__create"))).toBe("Create PR"),
    );
    const create = environment.querySelector<HTMLButtonElement>("button.chat-pr__create");
    expect(environment.textContent).toContain("+7");
    expect(environment.textContent).toContain("−2");
    expect(
      element.querySelector('[data-details-group="pull-requests"] .chat-pr--unpublished'),
    ).toBeNull();
    create!.click();
    expect(onPublish).toHaveBeenCalledOnce();
    environment.querySelector<HTMLButtonElement>(".chat-pr__diff")!.click();
    expect(onOpenSessionDiff).toHaveBeenCalledOnce();
    await element.update({
      pullRequestsBranch: { ...branch, additions: undefined, deletions: undefined },
    });
    expect(environment.querySelector(".chat-pr__diff")).toBeNull();
    expect(words(environment.querySelector("button.chat-pr__create"))).toBe("Create PR");
    expect(onOpenSessionDiff).toHaveBeenCalledOnce();
    await element.update({
      pullRequestsBranch: undefined,
      githubPublication: undefined,
      pullRequests: [pullRequest()],
    });
    await waitFor(() =>
      expect(
        element.querySelector('[data-details-group="pull-requests"] .chat-pr__link'),
      ).not.toBeNull(),
    );
    expect(environment.querySelector(".chat-pr__publication-actions")).toBeNull();
  },
);

it("keeps local Changes after publication and accepts a confirmed clean working tree", async () => {
  const branch = sessionBranch({ branch: "feature/published", additions: 7, deletions: 2 });
  const element = await mount({
    detailsWorkspace: { root: "/synthetic/project", label: "project", branch: branch.branch },
    pullRequestsBranch: branch,
    onOpenSessionDiff: vi.fn(),
    environment: {
      uncommitted: {
        sessionKey: "agent:main:details",
        files: [{ path: "app.ts", status: "modified", additions: 7, deletions: 2 }],
        additions: 7,
        deletions: 2,
      },
    },
    githubPublication: publication({
      result: {
        requestId: "published",
        status: "published",
        publisher: { source: "system-configured", accountId: 1, login: "system-bot" },
        repository: "openclaw/openclaw",
        branch: branch.branch,
        headCommit: "a".repeat(40),
        url: "https://github.com/openclaw/openclaw/pull/44",
      },
    }),
  });
  const environment = element.querySelector('[data-details-group="environment"]')!;
  await waitFor(() =>
    expect(environment.querySelector(".chat-pr__diff")?.textContent).toContain("+7"),
  );
  expect(environment.textContent).toContain(branch.branch);
  expect(environment.querySelector(".chat-pr__publication-actions")).toBeNull();
  expect(environment.querySelector(".chat-pr__diff")?.textContent).toContain("+7");
  expect(environment.querySelector(".chat-pr__diff")?.textContent).toContain("−2");
  await element.update({
    environment: {
      uncommitted: { sessionKey: "agent:main:details", files: [], additions: 0, deletions: 0 },
    },
  });
  expect(environment.querySelector(".chat-pr__diff")).toBeNull();
  expect(environment.textContent).toContain(branch.branch);
  await waitFor(() =>
    expect(
      element.querySelector('[data-details-group="pull-requests"] a[href$="/pull/44"]'),
    ).not.toBeNull(),
  );
});

it("keeps unresolved publication recovery and a different unpublished branch available", async () => {
  const failed = publication({
    result: {
      requestId: "failed",
      status: "failed",
      code: "unavailable",
      message: "Publication failed.",
      nextAction: "Check publication.",
    },
  });
  const element = await mount({
    detailsWorkspace: { root: "/synthetic/project", label: "project", branch: "feature/current" },
    pullRequests: [pullRequest({ branch: "feature/current" })],
    githubPublication: failed,
  });
  const environment = element.querySelector('[data-details-group="environment"]')!;
  expect(environment.querySelector(".chat-pr__publication-actions")).toBeNull();
  await element.update({
    githubPublication: publication({
      locked: true,
    }),
  });
  await waitFor(() =>
    expect(words(environment.querySelector(".chat-pr__create"))).toBe("Check publication"),
  );
  await element.update({
    githubPublication: failed,
    pullRequestsBranch: sessionBranch({ branch: "feature/next", additions: 3 }),
  });
  await waitFor(() => expect(words(environment.querySelector(".chat-pr__create"))).toBe("Retry"));
  expect(environment.querySelector(".chat-pr__diff")?.textContent).toContain("+3");
});

it("shows two members who have never sent, dedupes contributors, and removes revoked membership immediately", async () => {
  const owner = {
    type: "human",
    id: "owner",
    identity: { type: "profile", id: "owner" },
    label: "Owner Person",
  } as const;
  const member = (id: string) => ({
    type: "human" as const,
    id,
    identity: { type: "profile" as const, id },
    label: id,
  });
  const sharing = {
    sessionKey: "agent:main:details",
    role: "owner" as const,
    allowedVisibilities: [],
    members: ["speaker", "Silent One", "Silent Two"].map((identityId) => ({
      identityId,
      addedAt: 1,
    })),
    identities: [member("speaker"), member("Silent One"), member("Silent Two")],
  };
  const element = await mount({
    selectedSession: {
      key: sharing.sessionKey,
      kind: "direct",
      owner: { actor: owner },
      createdActor: owner,
      participants: [member("speaker")],
      participantCount: 1,
    },
    sharing: { loading: false, result: sharing },
    desktopPresentation: DESKTOP_WORDS,
    desktopDisclosures: { expanded: { people: true }, onExpandedChange() {} },
  });
  await element.show({ desktop: true });
  await element.update();
  await vi.dynamicImportSettled();
  await waitFor(() =>
    expect(element.querySelectorAll(".chat-details-people__row")).toHaveLength(4),
  );
  expect(element.querySelector(".chat-details-people")?.textContent).toContain("Silent One");
  expect(element.querySelector(".chat-details-people")?.textContent).toContain("Silent Two");
  expect(element.querySelector(".chat-details-people")?.textContent).not.toContain("Can send");
  await element.update({
    sharing: {
      loading: false,
      result: {
        ...sharing,
        members: sharing.members.filter(({ identityId }) => identityId !== "Silent Two"),
      },
    },
  });
  await waitFor(() =>
    expect(element.querySelectorAll(".chat-details-people__row")).toHaveLength(3),
  );
  expect(element.querySelector(".chat-details-people")?.textContent).not.toContain("Silent Two");
});
