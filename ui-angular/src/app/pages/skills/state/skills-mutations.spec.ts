import type { SkillStatusReport } from "@ui/api/types.ts";
import { updateSkillEnabled, type SkillsState } from "@ui/lib/skills/index.ts";
import { createSkillsData } from "@ui/pages/skills/skills-page-state.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { createRoot, flush, waitForSettled } from "../../agents/state/testing/page-root";
import { createSkillsMutationPresentation } from "./skills-mutation-presentation";
import {
  createReport,
  createSkill,
  mountSkills,
  personalLibrary,
  remoteSkill,
  workspaceLibrary,
  type MountedSkills,
} from "./testing/skills-page-fixture";

const deferred = <T = unknown>() => Promise.withResolvers<T>();
const installed = ({ page }: MountedSkills) => page.pages.installed()?.skill ?? null;
const names = ({ page }: MountedSkills) => page.inventory.skills().map(({ name }) => name);

async function openInventory(mounted: MountedSkills, report: SkillStatusReport) {
  mounted.publishRoute({ report });
  await waitForSettled(() => expect(names(mounted)).toEqual(report.skills.map(({ name }) => name)));
  mounted.page.pages.openInstalled("repo-skill");
  flush();
  expect(installed(mounted)).not.toBeNull();
}

describe("mutation presentation", () => {
  it("finishes an admitted change whose page was left at once", async () => {
    const pending = deferred();
    const report = createReport([createSkill({ disabled: true })]);
    const answers: Record<string, () => unknown> = {
      "skills.update": () => pending.promise,
      "skills.status": () => report,
    };
    const request = vi.fn(async (method: string) => answers[method]?.());
    const client = createTestGatewayClient((method) => request(method));
    const state: SkillsState = {
      ...createSkillsData(),
      client,
      connected: true,
      skillsAgentId: "main",
      runtimeConfig: {
        runExternalMutation: async (task) => ({
          ok: true,
          value: await task(client),
          refresh: { ok: true },
        }),
      },
    };
    const { mutations, dispose } = createRoot((end) => ({
      dispose: end,
      mutations: createSkillsMutationPresentation({
        state,
        readSkills: () => state.skillsReport,
        scope: () => ({ client, epoch: 1, agentId: "main", agentRevision: 0 }),
        readEpoch: () => 1,
        active: () => true,
      }),
    }));
    const operation = mutations.run(() => updateSkillEnabled(state, "repo-skill", false), {
      skillKey: "repo-skill",
      enabled: false,
    });
    expect(mutations.saving()).toBe(true);
    mutations.retire();
    dispose();
    expect(mutations.saving()).toBe(false);
    pending.resolve({});
    await operation;
    expect(state.skillsReport?.skills[0]?.disabled).toBe(true);
    expect(state.skillOperation).toBeNull();
    expect(request.mock.calls.map(([method]) => method)).toEqual([
      "skills.update",
      "skills.status",
    ]);
  });

  it.each(["connection", "agent", "route"])(
    "releases a held toggle when the %s changes",
    async (change) => {
      const pending = deferred();
      const mounted = mountSkills(
        {
          "skills.update": () => pending.promise,
          "skills.status": () => createReport([createSkill({ name: "Replacement" })]),
        },
        "settings",
      );
      await openInventory(mounted, createReport([createSkill({ name: "Original" })]));
      const { page } = mounted;
      void page.toggle("repo-skill", false);
      expect(installed(mounted)?.disabled).toBe(true);
      expect(page.savingSkillKey()).toBe("repo-skill");
      expect(page.toggleDisabled()).toBe(false);

      if (change === "connection") {
        mounted.replaceClient();
      } else if (change === "agent") {
        mounted.context.settingsAgentSelection.set("research");
        flush();
        expect(names(mounted)).toEqual([]);
        expect(mounted.calls("skills.status")).toEqual([]);
        pending.resolve({});
      } else {
        mounted.visit("/skills");
        mounted.publishRoute({ report: createReport([]) }, "discovery");
      }
      expect(page.saving()).toBe(false);
      expect(page.savingSkillKey()).toBeNull();
      if (change !== "route") {
        await waitForSettled(() => expect(names(mounted)).toEqual(["Replacement"]));
        expect(installed(mounted)?.disabled).toBe(false);
      }
      pending.resolve({});
      await pending.promise;
      await waitForSettled(() => expect(page.controlsLocked()).toBe(false));
      if (change !== "route") {
        expect(installed(mounted)).toMatchObject({ name: "Replacement", disabled: false });
        expect(page.state().skillMessages).toEqual({});
      }
    },
  );

  it.each(["success", "error"])("reconciles an optimistic toggle after %s", async (outcome) => {
    const pending = deferred();
    const refreshed = deferred<SkillStatusReport>();
    let next = refreshed.promise;
    const mounted = mountSkills(
      { "skills.update": () => pending.promise, "skills.status": () => next },
      "settings",
    );
    const { page } = mounted;
    await openInventory(mounted, createReport());
    const toggling = page.toggle("repo-skill", false);
    expect(installed(mounted)?.disabled).toBe(true);
    void page.toggle("repo-skill", true);
    expect(installed(mounted)?.disabled).toBe(true);
    expect(mounted.calls("skills.update")).toEqual([{ skillKey: "repo-skill", enabled: false }]);
    if (outcome === "success") {
      pending.resolve({});
      await waitForSettled(() => expect(mounted.calls("skills.status")).toHaveLength(1));
      expect(installed(mounted)?.disabled).toBe(true);
      expect(page.saving()).toBe(true);
      refreshed.resolve(createReport([createSkill({ disabled: true })]));
    } else {
      pending.reject(new Error("Synthetic rejected skill update"));
    }
    await toggling;
    flush();
    expect(page.saving()).toBe(false);
    expect(installed(mounted)?.disabled).toBe(outcome === "success");
    expect(page.state().skillMessages["repo-skill"]?.message).toContain(
      outcome === "success" ? "Skill disabled" : "Synthetic rejected skill update",
    );
    if (outcome === "success") {
      next = Promise.resolve(createReport());
      mounted.connection.publishEvent({ type: "event", event: "skills.changed", payload: {} });
      await waitForSettled(() => expect(installed(mounted)?.disabled).toBe(false));
    }
  });

  it.each(["key", "dependency", "clawhub"])(
    "keeps the controls locked until the inventory after a %s change arrived",
    async (kind) => {
      const mutation = deferred();
      const refreshed = deferred<SkillStatusReport>();
      const report = createReport();
      const mounted = mountSkills(
        {
          "skills.update": () => mutation.promise,
          "skills.install": () => mutation.promise,
          "skills.status": () => refreshed.promise,
          "skills.search": () => ({ results: [remoteSkill()] }),
        },
        kind === "clawhub" ? "discovery" : "settings",
      );
      const { page } = mounted;
      mounted.publishRoute({ report });
      await waitForSettled(() => expect(page.installLocked()).toBe(false));
      let running: Promise<void>;
      if (kind === "clawhub") {
        running = page.discovery.install("@alice/repo", "1.2.0");
      } else if (kind === "key") {
        page.apiKey.edit("repo-skill", " synthetic-replacement ");
        expect(page.apiKey.field("repo-skill")).toMatchObject({ canSave: true, source: null });
        running = page.apiKey.save("repo-skill");
      } else {
        running = page.install("repo-skill", "Repo Skill", "fixture-cli");
      }
      const locked = () => [
        page.saving(),
        page.controlsLocked(),
        page.installLocked(),
        page.toggleDisabled(),
        page.apiKey.field("repo-skill").disabled,
        page.inventory.refreshDisabled(),
      ];
      expect(new Set(locked())).toEqual(new Set([true]));
      mutation.resolve({});
      await waitForSettled(() => expect(mounted.calls("skills.status")).toHaveLength(1));
      expect(new Set(locked())).toEqual(new Set([true]));
      refreshed.resolve(report);
      await running;
      flush();
      expect(new Set(locked())).toEqual(new Set([false]));
      expect(mounted.calls("skills.status")).toHaveLength(1);
      expect(mounted.calls(kind === "key" ? "skills.update" : "skills.install")).toEqual([
        kind === "key"
          ? { skillKey: "repo-skill", apiKey: "synthetic-replacement" }
          : kind === "clawhub"
            ? { agentId: "main", source: "clawhub", slug: "@alice/repo", version: "1.2.0" }
            : {
                agentId: "main",
                name: "Repo Skill",
                installId: "fixture-cli",
                dangerouslyForceUnsafeInstall: false,
              },
      ]);
    },
  );
});

describe("access", () => {
  it("does not change skills without the permission or the method", async () => {
    const mounted = mountSkills({}, "settings", { methods: ["skills.status"] });
    await waitForSettled(() => expect(mounted.page.libraryEntries()).toEqual([]));
    const { page } = mounted;
    expect(page.canUpdate()).toBe(false);
    expect(page.updateBlockedReason()).toBe("You need admin access to change this skill.");
    expect(page.canInstall()).toBe(false);
    await page.toggle("repo-skill", false);
    page.apiKey.edit("repo-skill", "synthetic");
    await page.apiKey.save("repo-skill");
    await page.install("repo-skill", "Repo Skill", "cli");
    await page.discovery.install("@alice/repo");
    expect(page.state().skillEdits).toEqual({});
    expect(mounted.request.mock.calls.map(([method]) => method)).toEqual(["skills.library.list"]);
  });

  it("imports into a personal library instead of installing for everyone", async () => {
    const mounted = mountSkills({ "skills.library.list": () => personalLibrary }, "discovery", {
      methods: [],
    });
    const { page, library } = mounted;
    await waitForSettled(() => expect(page.canInstall()).toBe(true));
    expect(page.inventory.shown()).toBe(false);
    await page.discovery.install("@alice/calendar", "2.0.0");
    expect(library.draft).toEqual({
      importSlug: "",
      importSource: { slug: "@alice/calendar", version: "2.0.0" },
    });
    expect(library.calls.importOpen).toHaveBeenCalledExactlyOnceWith(true);
    expect(mounted.calls("skills.install")).toEqual([]);
  });

  it("drops key drafts with admin access, the library with write access, all with read access", async () => {
    const methods = ["skills.install", "skills.update"];
    const mounted = mountSkills({ "skills.status": () => createReport() }, "settings");
    const { page, library, publish } = mounted;
    mounted.publishRoute({ report: createReport() });
    await waitForSettled(() => expect(names(mounted)).toEqual(["Repo Skill"]));
    page.apiKey.edit("repo-skill", "synthetic-draft");
    expect(page.apiKey.field("repo-skill").value).toBe("synthetic-draft");
    library.calls.reset.mockClear();

    publish({ hello: gatewayHelloForMethods(methods, ["operator.read", "operator.write"]) });
    expect(page.state().skillEdits).toEqual({});
    expect(library.calls.reset).not.toHaveBeenCalled();
    expect(names(mounted)).toEqual(["Repo Skill"]);
    publish({ hello: gatewayHelloForMethods(methods, ["operator.read"]) });
    expect(library.calls.reset).toHaveBeenCalledOnce();
    expect(names(mounted)).toEqual(["Repo Skill"]);
    publish({ hello: gatewayHelloForMethods(methods, []) });
    expect(names(mounted)).toEqual([]);
  });
});

describe("API key", () => {
  async function openKey(config: Record<string, unknown> | null) {
    const mounted = mountSkills(
      { "skills.update": () => ({}), "skills.status": () => createReport() },
      "settings",
      { config },
    );
    await openInventory(mounted, createReport());
    return mounted;
  }
  const stored = (apiKey: unknown) => ({ skills: { entries: { "repo-skill": { apiKey } } } });

  it("forgets the draft once it was saved", async () => {
    const { page, calls } = await openKey(stored("__OPENCLAW_REDACTED__"));
    expect(page.apiKey.field("repo-skill")).toMatchObject({
      value: "",
      source: { kind: "literal" },
      disabled: false,
      canSave: false,
    });
    page.apiKey.edit("repo-skill", "synthetic-key");
    await page.apiKey.save("repo-skill");
    expect(calls("skills.update")).toEqual([{ skillKey: "repo-skill", apiKey: "synthetic-key" }]);
    expect(page.state().skillMessages["repo-skill"]?.kind).toBe("success");
    expect(page.state().skillEdits).toEqual({});
  });

  it("keeps the draft of a save that failed", async () => {
    const mounted = await openKey({});
    mounted.answers["skills.update"] = () => {
      throw new Error("Synthetic rejected key");
    };
    mounted.page.apiKey.edit("repo-skill", "synthetic-key");
    await mounted.page.apiKey.save("repo-skill");
    expect(mounted.page.state().skillMessages["repo-skill"]).toEqual({
      kind: "error",
      message: "Synthetic rejected key",
    });
    expect(mounted.page.apiKey.field("repo-skill").value).toBe("synthetic-key");
    mounted.close();
    expect(JSON.stringify(mounted.page.state().skillEdits)).not.toContain("synthetic-key");
  });

  it.each([
    ["an environment variable", "${SKILL_KEY}", { kind: "environment", name: "SKILL_KEY" }],
    ["a reference", { source: "env", provider: "default", id: "SKILL_KEY" }, undefined],
  ])("does not replace %s", async (_name, apiKey, source) => {
    const { page, calls } = await openKey(stored(apiKey));
    const field = page.apiKey.field("repo-skill");
    expect(field.disabled).toBe(true);
    if (source) {
      expect(field.source).toEqual(source);
    }
    page.apiKey.edit("repo-skill", "synthetic-key");
    expect(page.apiKey.field("repo-skill").canSave).toBe(false);
    await page.apiKey.save("repo-skill");
    expect(calls("skills.update")).toEqual([]);
    expect(page.state().skillMessages["repo-skill"]?.kind).toBe("error");
  });

  it("does not save before the configuration was read", async () => {
    const { page, calls, runtimeConfig } = await openKey(null);
    runtimeConfig.state.lastError = "Configuration unavailable";
    expect(page.apiKey.field("repo-skill")).toMatchObject({
      source: undefined,
      disabled: true,
      loadError: "Configuration unavailable",
    });
    runtimeConfig.state.lastError = "Rejected OPENAI_API_KEY=sk-1234567890abcdef";
    expect(page.apiKey.field("repo-skill").loadError).not.toContain("sk-1234567890abcdef");
    page.apiKey.edit("repo-skill", "synthetic-key");
    await page.apiKey.save("repo-skill");
    expect(calls("skills.update")).toEqual([]);
    page.apiKey.retryLoad();
    expect(runtimeConfig.refreshDisplay).toHaveBeenCalledOnce();
  });
});

it("ends the presentation with the application, and refreshes everything on request", async () => {
  const pending = deferred();
  const mounted = mountSkills(
    { "skills.update": () => pending.promise, "skills.status": () => createReport() },
    "settings",
  );
  await openInventory(mounted, createReport());
  const { page } = mounted;
  await page.inventory.refresh();
  expect(mounted.calls("skills.status")).toEqual([{ agentId: "main", refresh: true }]);
  expect(mounted.calls("skills.library.list")).toHaveLength(2);
  expect(page.inventory.workspaceVisible()).toBe(workspaceLibrary.canManageWorkspace);
  void page.toggle("repo-skill", false);
  expect(page.saving()).toBe(true);
  mounted.endApplication();
  expect(page.saving()).toBe(false);
  pending.resolve({});
});
