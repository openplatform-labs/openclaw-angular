import { describe, expect, it } from "vitest";
import { agentScopeChoice, agentTreeOptions, selectAgentScope } from "./agent-options";
import { createIdentityContext } from "./testing/identity-context";

const agents = [
  { id: "main", name: "Main agent" },
  { id: "writer", name: "Writer" },
];
const withSystem = [
  ...agents.map((agent) => ({ ...agent, kind: "agent" as const })),
  { id: "ordinary-looking-id", kind: "system" as const, name: "System" },
];

describe("agentTreeOptions", () => {
  it("puts an agent after its creator and says so", () => {
    const options = agentTreeOptions([
      { id: "child", name: "Child", creatorAgentId: "Main" },
      { id: "other", name: "Other" },
      { id: "main", name: "Main agent" },
      { id: "grandchild", name: "Grandchild", creatorAgentId: "child" },
    ]);
    expect(options.map(({ value, description }) => [value, description])).toEqual([
      ["other", undefined],
      ["main", undefined],
      ["child", "Created by Main agent"],
      ["grandchild", "Created by Child"],
    ]);
  });

  it("tells agents of the same name apart by their ids", () => {
    const options = agentTreeOptions([
      { id: "scout-1", name: "Scout" },
      { id: "scout-2", name: "Scout", creatorAgentId: "scout-1" },
      { id: "baker", name: "Baker", creatorAgentId: "scout-1" },
    ]);
    expect(options.map(({ description }) => description)).toEqual([
      "scout-1",
      "scout-2 · Created by Scout (scout-1)",
      "Created by Scout (scout-1)",
    ]);
  });

  it("lists every agent once, whatever the roster says about their creators", () => {
    const options = agentTreeOptions([
      { id: "a", name: "A", creatorAgentId: "b" },
      { id: "b", name: "B", creatorAgentId: "a" },
      { id: "self", name: "Self", creatorAgentId: "self" },
      { id: "orphan", name: "Orphan", creatorAgentId: "gone" },
      ...withSystem,
    ]);
    expect(options.map(({ value }) => value).toSorted()).toEqual([
      "a",
      "b",
      "main",
      "orphan",
      "self",
      "writer",
    ]);
    expect(options.find(({ value }) => value === "orphan")!.description).toBeUndefined();
  });
});

describe("agentScopeChoice", () => {
  const { selection } = createIdentityContext();
  const values = (choice: ReturnType<typeof agentScopeChoice>) =>
    choice?.options.map((option) => option.value);

  it("has no choice with a single agent", () => {
    expect(agentScopeChoice({ agents: [], selection })).toBeNull();
    expect(agentScopeChoice({ agents: [withSystem[0]!, withSystem[2]!], selection })).toBeNull();
  });

  it("adds agents that are gone, and all agents where that is allowed", () => {
    const additionalAgentIds = ["retired", "main"];
    const all = agentScopeChoice({ agents, additionalAgentIds, selection });
    expect(values(all)).toEqual(["", "main", "retired", "writer"]);
    expect(all).toMatchObject({ selected: "", allowAll: true });
    const one = agentScopeChoice({ agents, selection, allowAll: false, selectedId: "elsewhere" });
    expect(values(one)).toEqual(["elsewhere", "main", "writer"]);
    expect(one!.selected).toBe("elsewhere");
  });

  it.each([true, false])("never offers a system agent (allowAll: %s)", (allowAll) => {
    const choice = agentScopeChoice({
      agents: withSystem,
      additionalAgentIds: ["ordinary-looking-id"],
      selection,
      allowAll,
      selectedId: "ordinary-looking-id",
    });
    expect(values(choice)).toEqual(allowAll ? ["", "main", "writer"] : ["main", "writer"]);
    expect(choice!.selected).toBe(allowAll ? "" : "main");
  });

  it("writes the scope of a page, or the agent itself", () => {
    selectAgentScope({ selection }, true, "writer");
    expect(selection.state).toEqual({ selectedId: null, scopeId: "writer" });
    selectAgentScope({ selection }, true, "");
    expect(selection.state.scopeId).toBeNull();
    selectAgentScope({ selection }, false, "main");
    expect(selection.state.selectedId).toBe("main");
  });
});
