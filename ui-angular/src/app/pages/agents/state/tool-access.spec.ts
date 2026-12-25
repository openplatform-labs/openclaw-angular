import { signal } from "@angular/core";
import type { ToolsCatalogResult, ToolsEffectiveResult } from "@ui/api/types.ts";
import { describe, expect, it, vi } from "vitest";
import {
  createAgentToolAccess,
  profileInheritance,
  toolAnchorId,
  type AgentToolAccessInput,
} from "./tool-access";

const catalog: ToolsCatalogResult = {
  agentId: "beta",
  profiles: [
    { id: "minimal", label: "Minimal" },
    { id: "full", label: "Full" },
  ],
  groups: [
    {
      id: "fs",
      label: "Files",
      source: "core",
      tools: ["write", "read", "edit", "apply_patch", "exec"].map((id) => ({
        id,
        label: id,
        description: `${id} tool`,
        source: "core",
        defaultProfiles: [],
      })),
    },
    {
      id: "plugin:notes",
      label: "Notes",
      source: "plugin",
      pluginId: "notes",
      tools: [
        {
          id: "notes_add",
          label: "notes_add",
          description: "Adds a note",
          source: "plugin",
          pluginId: "notes",
          optional: true,
          defaultProfiles: [],
        },
      ],
    },
  ],
};

const effective = (overrides: Partial<ToolsEffectiveResult> = {}): ToolsEffectiveResult => ({
  agentId: "beta",
  profile: "full",
  groups: [
    {
      id: "core",
      label: "Built-in",
      source: "core",
      tools: [
        { id: "read", label: "read", description: "", rawDescription: "", source: "core" },
        {
          id: "exec",
          label: "exec",
          description: "",
          rawDescription: "",
          source: "core",
          deniedBySession: true,
        },
      ],
    },
  ],
  ...overrides,
});

function mount(tools: object = {}, overrides: Partial<AgentToolAccessInput> = {}, root = {}) {
  const calls = {
    onMachinesChange: vi.fn<AgentToolAccessInput["onMachinesChange"]>(),
    onOverridesChange: vi.fn<AgentToolAccessInput["onOverridesChange"]>(),
    onProfileChange: vi.fn<AgentToolAccessInput["onProfileChange"]>(),
    onRetryCatalog: vi.fn<AgentToolAccessInput["onRetryCatalog"]>(),
  };
  const input = signal<AgentToolAccessInput>({
    agentId: "beta",
    canReadConfig: true,
    canUpdateConfig: true,
    catalog: { agentId: "beta", result: catalog, pending: false, error: null },
    configDirty: false,
    configForm: { agents: { entries: { beta: { tools } } }, ...root },
    configLoading: false,
    configSaving: false,
    effectiveTools: { result: effective(), pending: false, failed: false },
    rawDraftPending: false,
    runtimeSessionMatchesSelectedAgent: true,
    ...calls,
    ...overrides,
  });
  const access = createAgentToolAccess(input);
  const tool = (id: string) =>
    access
      .sections()
      .flatMap((section) => section.tools)
      .find((entry) => entry.id === id);
  return {
    ...calls,
    access,
    tool,
    set: (patch: Partial<AgentToolAccessInput>) =>
      input.update((current) => ({ ...current, ...patch })),
  };
}

describe("tool switches", () => {
  it("writes one tool or all tools as overrides of the profile", () => {
    const { access, tool, onOverridesChange } = mount({ deny: ["read"] });
    expect(tool("read")).toMatchObject({ allowed: false, toggle: { disabled: false } });
    access.toggle("read", true);
    expect(onOverridesChange).toHaveBeenLastCalledWith("beta", undefined, []);
    access.toggle("write", false);
    expect(onOverridesChange).toHaveBeenLastCalledWith(
      "beta",
      undefined,
      expect.arrayContaining(["read", "write"]),
    );
    access.setAll(false);
    expect(onOverridesChange.mock.lastCall?.[2]).toHaveLength(6);
  });

  it("does not switch a tool that the whole installation blocks", () => {
    const { access, tool, onOverridesChange } = mount({}, {}, { tools: { deny: ["exec"] } });
    expect(tool("exec")).toMatchObject({ allowed: false, toggle: null });
    access.toggle("exec", true);
    expect(onOverridesChange).not.toHaveBeenCalled();
  });

  it.each<[string, object, Partial<AgentToolAccessInput>]>([
    ["without write access", {}, { canUpdateConfig: false }],
    ["over a raw draft", {}, { rawDraftPending: true }],
    ["while the config is saved", {}, { configSaving: true }],
    [
      "before the catalog is known",
      {},
      { catalog: { agentId: "beta", result: null, pending: true, error: null } },
    ],
    ["next to an explicit allowlist", { allow: ["read"] }, {}],
  ])("changes nothing %s", (_, tools, overrides) => {
    const { access, onOverridesChange, onProfileChange } = mount(tools, overrides);
    access.toggle("read", false);
    access.setAll(false);
    access.chooseProfile("minimal");
    expect(onOverridesChange).not.toHaveBeenCalled();
    expect(onProfileChange).not.toHaveBeenCalled();
  });

  it("explains an allowlist and a failed catalog with where to change them", () => {
    const { access } = mount(
      { allow: ["read"] },
      { catalog: { agentId: "beta", result: null, pending: false, error: new Error("down") } },
    );
    expect(access.notices().map(({ path }) => path)).toEqual([
      "agents.entries.beta.tools.allow",
      undefined,
    ]);
    expect(access.sections().length).toBeGreaterThan(0);
  });

  it("chooses a profile or takes the one of the defaults", () => {
    const { access, onProfileChange } = mount({ profile: "minimal" });
    expect(access.profile()).toBe("minimal");
    access.chooseProfile("full");
    access.chooseProfile(null);
    expect(onProfileChange.mock.calls).toEqual([
      ["beta", "full", true],
      ["beta", null, false],
    ]);
  });

  it("sorts a group, counts what is on and finds a tool by either address", () => {
    const { access } = mount({ deny: ["read"] });
    const files = access.sections()[0];
    expect(files).toMatchObject({
      enabled: 4,
      more: 1,
      preview: ["apply_patch", "edit", "exec", "read"],
    });
    const found = { sectionId: "plugin:notes", toolId: "notes_add" };
    expect(access.locate(toolAnchorId("notes_add"))).toEqual(found);
    expect(access.locate("agent.tools.access.notes_add")).toEqual(found);
    expect(access.locate("agent-tool-unknown")).toBeNull();
  });
});

describe("session preview", () => {
  it("lists what the session really has", () => {
    const { access, tool } = mount();
    expect(access.preview()).toMatchObject({ count: 1, message: null, status: null });
    expect(access.preview().tools.map(({ id }) => id)).toEqual(["read"]);
    expect(tool("exec")?.availability).not.toBe(tool("read")?.availability);
  });

  it("claims nothing about tools for another agent or an unsaved draft", () => {
    const report: ToolsEffectiveResult["toolAccess"] = {
      checked: "live-session",
      profiles: [],
      tools: [
        {
          id: "write",
          status: "excluded",
          reasons: [{ kind: "deny", label: "Denied", source: "tools.deny" }],
        },
      ],
    };
    const page = mount(
      {},
      {
        effectiveTools: {
          result: effective({ toolAccess: report }),
          pending: false,
          failed: false,
        },
      },
    );
    expect(page.tool("write")).toMatchObject({
      availability: "Denied",
      policy: { reasons: [{ label: "Denied", source: "tools.deny" }] },
    });
    page.set({ configDirty: true });
    expect(page.tool("write")).toMatchObject({ policy: null });
    expect(page.tool("write")?.availability).not.toBe("Denied");
    page.set({ configDirty: false, runtimeSessionMatchesSelectedAgent: false });
    expect(page.tool("write")).toMatchObject({ policy: null });
    expect(page.access.preview()).toMatchObject({ count: null, tools: [] });
  });

  it("keeps the older list while a new one loads and drops it after a failure", () => {
    const { access, set } = mount(
      {},
      { effectiveTools: { result: effective(), pending: true, failed: false } },
    );
    expect(access.preview()).toMatchObject({ loading: true, message: null });
    expect(access.preview().tools).toHaveLength(1);
    set({ effectiveTools: { result: effective(), pending: false, failed: true } });
    expect(access.preview().tools).toEqual([]);
    expect(access.preview().message).toBeTruthy();
  });

  it("puts the profile of an agent under the one it replaces", () => {
    const [base, provider] = profileInheritance([
      { source: "tools.profile", profile: "full", active: false },
      { source: "agents.entries.beta.tools.profile", profile: "minimal", active: true },
      { source: "agents.entries.beta.tools.byProvider.x.profile", profile: "coding", active: true },
    ]);
    expect(base).toMatchObject({ profile: "full", override: { profile: "minimal" } });
    expect(provider).toMatchObject({ profile: "coding", override: null });
  });
});

describe("machines", () => {
  const root = { gateway: { nodes: { ssh: { build: {}, desk: {} } } } };

  it("allows all, some, or removed machines to be switched off", () => {
    const all = mount({}, {}, root);
    expect(all.access.machines.rows()).toEqual([]);
    all.access.machines.restrict(true);
    expect(all.onMachinesChange).toHaveBeenCalledExactlyOnceWith("beta", []);

    const some = mount({ exec: { allowMachines: ["desk", "gone"] } }, {}, root);
    expect(some.access.machines.rows()).toEqual([
      { name: "build", allowed: false, removed: false },
      { name: "desk", allowed: true, removed: false },
      { name: "gone", allowed: true, removed: true },
    ]);
    some.access.machines.toggle("gone", false);
    some.access.machines.toggle("build", true);
    some.access.machines.restrict(false);
    expect(some.onMachinesChange.mock.calls).toEqual([
      ["beta", ["desk"]],
      ["beta", ["desk", "gone", "build"]],
      ["beta", undefined],
    ]);
  });

  it("changes nothing without write access", () => {
    const { access, onMachinesChange } = mount(
      { exec: { allowMachines: [] } },
      { canUpdateConfig: false },
      root,
    );
    access.machines.toggle("desk", true);
    access.machines.restrict(false);
    expect(onMachinesChange).not.toHaveBeenCalled();
  });
});
