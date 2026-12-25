import {
  createEnvironmentInjector,
  EnvironmentInjector,
  runInInjectionContext,
  signal,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { SkillStatusReport } from "@ui/api/types.ts";
import { ReportedAgentSkillsResetError } from "@ui/pages/agents/skills.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { createAgentSkillsPanel, type AgentSkillsInput } from "./skills-panel";
import { eventually } from "./testing/page-fixture";

const skill = (name: string, source = "openclaw-bundled"): SkillStatusReport["skills"][number] => ({
  name,
  description: `${name} skill`,
  source,
  bundled: source === "openclaw-bundled",
  filePath: `/skills/${name}`,
  baseDir: "/skills",
  skillKey: name,
  always: false,
  disabled: false,
  blockedByAllowlist: false,
  blockedByAgentFilter: false,
  platformIncompatible: false,
  modelVisible: true,
  userInvocable: true,
  commandVisible: true,
  eligible: true,
  requirements: { bins: [], anyBins: [], env: [], config: [], os: [] },
  missing: { bins: [], anyBins: [], env: [], config: [], os: [] },
  configChecks: [],
  install: [],
});

const skillReport = (...names: string[]): SkillStatusReport => ({
  workspaceDir: "/workspace",
  managedSkillsDir: "/managed",
  skills: names.map((name) => skill(name)),
});

function mount(overrides: Partial<AgentSkillsInput> = {}, entry: object = {}) {
  const calls = {
    onClear: vi.fn<AgentSkillsInput["onClear"]>(),
    onDisableAll: vi.fn<AgentSkillsInput["onDisableAll"]>(),
    onFilterChange: vi.fn<AgentSkillsInput["onFilterChange"]>(),
    onRefresh: vi.fn<AgentSkillsInput["onRefresh"]>(),
    onToggle: vi.fn<AgentSkillsInput["onToggle"]>(),
  };
  const input = signal<AgentSkillsInput>({
    agentId: "beta",
    canPatchConfig: true,
    canUpdateConfig: true,
    configForm: { agents: { defaults: { skills: ["github"] }, entries: { beta: entry } } },
    configLoading: false,
    configSaving: false,
    data: {
      agentSkillsAgentId: "beta",
      agentSkillsRead: null,
      agentSkillsReport: skillReport("github", "weather"),
      requestGeneration: 1,
    },
    filter: "",
    ...calls,
    ...overrides,
  });
  const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  onTestFinished(() => injector.destroy());
  const panel = runInInjectionContext(injector, () => createAgentSkillsPanel(input));
  TestBed.tick();
  return {
    ...calls,
    panel,
    set(patch: Partial<AgentSkillsInput>) {
      input.update((current) => ({ ...current, ...patch }));
      TestBed.tick();
    },
    setData(patch: Partial<AgentSkillsInput["data"]>) {
      input.update((current) => ({ ...current, data: { ...current.data, ...patch } }));
      TestBed.tick();
    },
    enabled: () =>
      panel
        .groups()
        .flatMap((group) => group.skills)
        .filter((row) => row.enabled)
        .map((row) => row.skill.name),
  };
}

function skillsRead(agentId = "beta") {
  const { promise, reject, resolve } = Promise.withResolvers<SkillStatusReport | undefined>();
  return { read: { agentId, result: promise }, reject, resolve };
}

describe("skill report", () => {
  it("keeps the known report while a new one loads and after it fails", async () => {
    const page = mount();
    const failing = skillsRead();
    page.setData({ agentSkillsRead: failing.read });
    expect(page.panel.pending()).toBe(true);
    page.panel.refresh();
    expect(page.onRefresh).not.toHaveBeenCalled();
    expect(page.panel.enabled()).toEqual({ count: 1, total: 2 });
    failing.reject(new Error("unreachable"));
    await eventually(() => expect(page.panel.error()).toContain("unreachable"));
    expect(page.panel.enabled()?.total).toBe(2);
    expect(page.panel.shownCount()).toBeUndefined();
    const next = skillsRead();
    page.setData({ agentSkillsRead: next.read });
    expect(page.panel.error()).toBeUndefined();
    next.resolve(skillReport("github"));
    await eventually(() => expect(page.panel.shownCount()).toBe(1));
  });

  it("ignores the report of an agent that is no longer shown", async () => {
    const page = mount();
    const late = skillsRead();
    page.setData({ agentSkillsRead: late.read });
    page.set({ agentId: "alpha" });
    expect(page.panel.pending()).toBe(false);
    expect(page.panel.missingReport()).toBe(true);
    late.resolve(skillReport("late"));
    await late.read.result;
    expect(page.panel.groups()).toEqual([]);
  });

  it("filters by name, description or source", () => {
    const page = mount({ filter: " WEATHER " });
    expect(page.panel.shownCount()).toBe(1);
    expect(page.panel.groups()[0]?.startsOpen).toBe(true);
    page.set({ filter: "nothing" });
    expect(page.panel.shownCount()).toBe(0);
  });
});

describe("skill choice", () => {
  it("takes the choice of the defaults, or its own", () => {
    expect(mount().enabled()).toEqual(["github"]);
    expect(mount({}, { skills: ["weather"] }).enabled()).toEqual(["weather"]);
    expect(mount({ configForm: {} }).enabled()).toEqual(["github", "weather"]);
  });

  it("keeps a learned skill on", () => {
    const learned = skill("habit", "openclaw-workshop");
    const page = mount(
      {
        data: {
          agentSkillsAgentId: "beta",
          agentSkillsRead: null,
          agentSkillsReport: { ...skillReport("github"), skills: [skill("github"), learned] },
          requestGeneration: 1,
        },
      },
      { skills: [] },
    );
    expect(page.enabled()).toEqual(["habit"]);
    page.panel.toggle("habit", false);
    page.panel.toggle("unknown", true);
    expect(page.onToggle).not.toHaveBeenCalled();
    page.panel.toggle("github", true);
    expect(page.onToggle).toHaveBeenCalledExactlyOnceWith("beta", "github", true);
  });

  it.each<Partial<AgentSkillsInput>>([
    { canUpdateConfig: false },
    { configLoading: true },
    { configSaving: true },
    { configForm: null },
  ])("changes nothing for %o", (overrides) => {
    const page = mount(overrides, { skills: [] });
    page.panel.toggle("github", true);
    page.panel.disableAll();
    expect(page.onToggle).not.toHaveBeenCalled();
    expect(page.onDisableAll).not.toHaveBeenCalled();
  });
});

describe("reset", () => {
  it("shows the defaults at once and the own choice again when it fails", async () => {
    const running = Promise.withResolvers<void>();
    const page = mount({}, { skills: ["weather"] });
    page.onClear.mockReturnValue(running.promise);
    const done = page.panel.reset();
    expect(page.enabled()).toEqual(["github"]);
    expect(page.panel.resetting()).toBe(true);
    void page.panel.reset();
    page.panel.toggle("github", false);
    expect(page.onClear).toHaveBeenCalledExactlyOnceWith("beta");
    expect(page.onToggle).not.toHaveBeenCalled();
    running.reject(new Error("conflict"));
    await done;
    expect(page.enabled()).toEqual(["weather"]);
    expect(page.panel.error()).toContain("conflict");
  });

  it("does not repeat a failure that was already reported", async () => {
    const page = mount({}, { skills: [] });
    page.onClear.mockReturnValue(Promise.reject(new ReportedAgentSkillsResetError("shown")));
    await page.panel.reset();
    expect(page.panel.error()).toBeUndefined();
    expect(page.panel.resetting()).toBe(false);
  });

  it("does not carry over to another agent", async () => {
    const running = Promise.withResolvers<void>();
    const page = mount({}, { skills: ["weather"] });
    page.onClear.mockReturnValue(running.promise);
    const done = page.panel.reset();
    page.setData({ requestGeneration: 2 });
    expect(page.panel.resetting()).toBe(false);
    expect(page.enabled()).toEqual(["weather"]);
    running.reject(new Error("late"));
    await done;
    expect(page.panel.error()).toBeUndefined();
  });

  it("needs an own choice and permission", async () => {
    await mount().panel.reset();
    const page = mount({ canPatchConfig: false }, { skills: [] });
    await page.panel.reset();
    expect(page.onClear).not.toHaveBeenCalled();
  });
});
