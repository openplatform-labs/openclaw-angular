import { canonicalSkillsRouteLocation } from "@ui/pages/skills/route-location.ts";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import { loadSkillsRouteData } from "./route";
import {
  createReport,
  createSkill,
  mountSkills,
  remoteSkill,
  type MountedSkills,
} from "./testing/skills-page-fixture";

const names = ({ page }: MountedSkills) => page.inventory.skills().map(({ name }) => name);
const card = (sizeBytes: number) =>
  createReport([
    createSkill({
      primaryEnv: undefined,
      skillCard: { present: true, path: "/tmp/skill/skill-card.md", sizeBytes },
    }),
  ]);

it("opens older ClawHub links on the page of the skill", () => {
  expect(
    canonicalSkillsRouteLocation({
      pathname: "/skills",
      search: "?clawhub=%40steipete%2Fgog&agent=main",
      hash: "",
    }),
  ).toEqual({ pathname: "/skills/clawhub/@steipete/gog", search: "?agent=main", hash: "" });
});

describe("route data", () => {
  it("reads the linked agent after a cold start without overriding a later choice", async () => {
    const mounted = mountSkills({ "skills.status": () => createReport([]) }, "discovery", {
      pendingRoute: true,
      path: "/skills/clawhub/@alice/calendar?agent=research",
    });
    mounted.answers["skills.detail"] = () => ({ skill: null });
    const { context, publish, calls } = mounted;
    const { hello } = context.gateway.snapshot;
    const { agentSelection } = context;
    publish({ phase: "connecting", hello: null });
    await mounted.loadRoute("/skills/clawhub/@alice/calendar?agent=research");
    expect(calls("skills.status")).toEqual([]);

    publish({ phase: "connected", hello });
    await waitForSettled(() => expect(calls("skills.status")).toEqual([{ agentId: "research" }]));
    expect(agentSelection.state.selectedId).toBe("research");
    agentSelection.set("main");
    await waitForSettled(() => expect(calls("skills.status").at(-1)).toEqual({ agentId: "main" }));
    const before = calls("skills.status").length;
    publish({ phase: "reconnecting" });
    publish({ phase: "connected" });
    await waitForSettled(() =>
      expect(calls("skills.status").slice(before)).toEqual([{ agentId: "main" }]),
    );
    expect(agentSelection.state.selectedId).toBe("main");
  });

  it("shows the library before the inventory, and reads the inventory once", async () => {
    const status = Promise.withResolvers<ReturnType<typeof createReport>>();
    const mounted = mountSkills({ "skills.status": () => status.promise }, "discovery", {
      pendingRoute: true,
    });
    const { page } = mounted;
    expect(page.ready()).toBe(false);
    expect(mounted.calls("skills.library.list")).toEqual([]);
    await mounted.loadRoute("/skills");
    expect(page.ready()).toBe(true);
    await waitForSettled(() => expect(page.libraryEntries()).toEqual([]));
    expect(page.inventory.pending()).toBe(true);
    status.resolve(createReport([createSkill({ name: "Prefetched" })]));
    await waitForSettled(() => expect(names(mounted)).toEqual(["Prefetched"]));
    expect(page.inventory.pending()).toBe(false);
    expect(mounted.calls("skills.status")).toEqual([{ agentId: "main" }]);
  });

  it("does not start an inventory read for a location that was left, or without access", async () => {
    const mounted = mountSkills({ "skills.status": () => createReport() }, "settings");
    const location = { pathname: "/settings/skills", search: "?agent=research", hash: "" };
    const left = new AbortController();
    const loading = loadSkillsRouteData(mounted.context, "settings", location, left.signal);
    left.abort();
    expect(await loading).toMatchObject({ selectedAgentId: "research", error: null });
    expect((await loading).reportRead).toBeUndefined();
    const failing = mounted.context.agents.ensureList;
    vi.mocked(failing).mockRejectedValueOnce(new Error("Agents unavailable"));
    const { signal } = new AbortController();
    expect(await loadSkillsRouteData(mounted.context, "settings", location, signal)).toMatchObject({
      selectedAgentId: null,
      error: "Agents unavailable",
    });
    expect(mounted.calls("skills.status")).toEqual([]);
  });

  it("shows a failed read, and reads again with the next route", async () => {
    const mounted = mountSkills({ "skills.status": () => createReport() }, "settings");
    mounted.publishRoute({ error: "Agents unavailable" });
    expect(mounted.page.inventory.error()).toBe("Agents unavailable");
    expect(mounted.calls("skills.status")).toEqual([]);
    mounted.publishRoute({ report: createReport() });
    await waitForSettled(() => expect(names(mounted)).toEqual(["Repo Skill"]));
    expect(mounted.page.inventory.error()).toBeNull();
  });

  it("follows the agent selection of its surface only", async () => {
    const mounted = mountSkills(
      {
        "skills.status": (params) => createReport([createSkill({ name: JSON.stringify(params) })]),
      },
      "settings",
    );
    const { context, calls } = mounted;
    context.agentSelection.set("research");
    flush();
    expect(calls("skills.status")).toEqual([]);
    context.settingsAgentSelection.set("research");
    await waitForSettled(() => expect(names(mounted)).toEqual(['{"agentId":"research"}']));
  });
});

describe("skill pages", () => {
  it.each(["", "?agent=main"])("keeps the agent search %j in both directions", async (search) => {
    const mounted = mountSkills({}, "settings", { path: `/settings/skills${search}` });
    const { page, navigate, runtimeConfig } = mounted;
    mounted.publishRoute({ report: createReport() });
    await waitForSettled(() => expect(names(mounted)).toEqual(["Repo Skill"]));
    const { pages } = page;
    expect(pages.installedHref("repo-skill")).toBe(`/settings/skills/repo-skill${search}`);
    expect(pages.listHref()).toBe(`/settings/skills${search}`);
    pages.openInstalled("repo-skill");
    expect(navigate).toHaveBeenLastCalledWith("skill-settings", {
      pathname: "/settings/skills/repo-skill",
      search,
    });
    expect(pages.open()).toEqual({ kind: "installed", skillKey: "repo-skill" });
    expect(pages.installed()).toMatchObject({ skill: { name: "Repo Skill" }, pending: false });
    expect(runtimeConfig.ensureDisplayLoaded).toHaveBeenCalledOnce();
    pages.close();
    expect(navigate).toHaveBeenLastCalledWith("skill-settings", { search });
    expect(pages.installed()).toBeNull();
  });

  it("names a skill that is not installed only once the inventory is known", async () => {
    const status = Promise.withResolvers<ReturnType<typeof createReport>>();
    const { page, publishRoute } = mountSkills({}, "settings", {
      path: "/settings/skills/missing-skill",
      pendingRoute: true,
    });
    publishRoute({ reportRead: status.promise });
    expect(page.pages.installed()).toEqual({
      skillKey: "missing-skill",
      skill: null,
      pending: true,
    });
    status.resolve(createReport());
    await waitForSettled(() => expect(page.pages.installed()?.pending).toBe(false));
    expect(page.pages.installed()?.skill).toBeNull();
  });

  it("carries a chosen agent to the other surface", () => {
    const { page, navigate, context } = mountSkills({}, "settings");
    page.pages.openDiscovery();
    expect(navigate).toHaveBeenLastCalledWith("skills", { search: "?agent=main" });
    expect(page.pages.clawHubHref("@alice/repo")).toBe("/skills/clawhub/@alice/repo?agent=main");
    page.pages.openHubTab("plugins");
    expect(context.navigate).toHaveBeenLastCalledWith("plugins");
  });

  it("reads the card on opening, and again when its revision changes", async () => {
    let reads = 0;
    const mounted = mountSkills(
      {
        "skills.skillCard": () => {
          reads += 1;
          return { skillKey: "repo-skill", content: `# Card ${reads}` };
        },
      },
      "settings",
    );
    const { page, publishRoute } = mounted;
    publishRoute({ report: card(12) });
    await waitForSettled(() => expect(names(mounted)).toHaveLength(1));
    expect(reads).toBe(0);
    page.pages.openInstalled("repo-skill");
    const content = () => page.state().skillCardContents["repo-skill"];
    await waitForSettled(() => expect(content()).toBe("# Card 1"));
    publishRoute({ report: card(24) });
    await waitForSettled(() => expect(content()).toBe("# Card 2"));
    expect(reads).toBe(2);
  });

  it("reads a ClawHub skill for the current agent and connection", async () => {
    const answer = Promise.withResolvers<unknown>();
    const detail = vi
      .fn((): unknown => ({ skill: { ...remoteSkill(), createdAt: 1, updatedAt: 2 } }))
      .mockReturnValueOnce(answer.promise);
    const mounted = mountSkills(
      { "skills.detail": detail, "skills.status": () => createReport() },
      "discovery",
    );
    const { page, context } = mounted;
    page.pages.openClawHub("@alice/repo");
    const read = () => page.discovery.detail();
    expect(read()).toEqual({ pending: true, value: null, error: null });
    answer.reject(new Error("Registry unavailable"));
    await waitForSettled(() =>
      expect(read()).toEqual({ pending: false, value: null, error: "Registry unavailable" }),
    );
    context.agentSelection.set("research");
    await waitForSettled(() => expect(read().value?.skill?.displayName).toBe("Repo"));
    expect(detail).toHaveBeenCalledTimes(2);
    mounted.replaceClient();
    await waitForSettled(() => expect(detail).toHaveBeenCalledTimes(3));
    page.pages.close();
    expect(page.state().clawhubDetailRef).toBeNull();
    expect(read()).toEqual({ pending: false, value: null, error: null });
  });

  it("reports verdicts as pending until they were read", async () => {
    const verdicts = Promise.withResolvers<unknown>();
    const linked = createSkill({
      clawhub: {
        status: "linked",
        valid: true,
        registry: "https://clawhub.ai",
        slug: "repo",
        ownerHandle: "alice",
        installedVersion: "1.0.0",
        installedAt: 1,
        originPath: "/tmp/origin",
        lockPath: "/tmp/lock",
      },
    });
    const { page, publishRoute } = mountSkills(
      { "skills.securityVerdicts": () => verdicts.promise },
      "settings",
    );
    expect(page.verdictsPending()).toBe(false);
    publishRoute({ report: createReport([linked]) });
    await waitForSettled(() => expect(page.verdictsPending()).toBe(true));
    verdicts.resolve({ items: [] });
    await waitForSettled(() => expect(page.verdictsPending()).toBe(false));
  });
});
