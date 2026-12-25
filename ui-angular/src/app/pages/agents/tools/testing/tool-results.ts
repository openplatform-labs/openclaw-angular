import type { ToolsCatalogResult, ToolsEffectiveResult } from "@ui/api/types.ts";

type CatalogTool = ToolsCatalogResult["groups"][number]["tools"][number];
type SessionTool = ToolsEffectiveResult["groups"][number]["tools"][number];

export const catalogTool = (id: string, overrides: Partial<CatalogTool> = {}): CatalogTool => ({
  id,
  label: id,
  description: `${id} description`,
  source: "core",
  defaultProfiles: [],
  ...overrides,
});

export const sessionTool = (id: string, overrides: Partial<SessionTool> = {}): SessionTool => ({
  id,
  label: id,
  description: id,
  rawDescription: id,
  source: "core",
  ...overrides,
});

/** A catalog with one group per entry. */
export function toolsCatalog(
  groups: Record<string, readonly string[]>,
  profiles: ToolsCatalogResult["profiles"] = [
    { id: "minimal", label: "Minimal" },
    { id: "full", label: "Full" },
  ],
): ToolsCatalogResult {
  return {
    agentId: "main",
    profiles,
    groups: Object.entries(groups).map(([id, tools]) => ({
      id,
      label: `${id} tools`,
      source: "core",
      tools: tools.map((tool) => catalogTool(tool)),
    })),
  };
}

export function sessionTools(
  tools: readonly SessionTool[],
  overrides: Partial<ToolsEffectiveResult> = {},
): ToolsEffectiveResult {
  return {
    agentId: "main",
    profile: "full",
    groups: [{ id: "core", label: "Built-in tools", source: "core", tools: [...tools] }],
    ...overrides,
  };
}
