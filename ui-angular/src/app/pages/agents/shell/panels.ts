import type { Type } from "@angular/core";
import type { AgentsPanel } from "@ui/lib/agents/panels.ts";
import type { AgentPanel } from "./agent-panel";

export type LazyAgentPanel = Exclude<AgentsPanel, "overview" | "files">;

/**
 * The code of the panels that load when they are opened. The page draws them with
 * `ngComponentOutlet` and the inputs `page` and `agent` of `AgentPanel`.
 */
export const LAZY_AGENT_PANELS: {
  readonly [Panel in LazyAgentPanel]?: () => Promise<Type<AgentPanel>>;
} = {
  tools: () => import("../tools/agent-tools").then((m) => m.AgentTools),
  skills: () => import("../status-panels/agent-skills").then((m) => m.AgentSkills),
  channels: () => import("../status-panels/agent-channels").then((m) => m.AgentChannels),
  cron: () => import("../status-panels/agent-cron").then((m) => m.AgentCron),
  memory: () => import("../memory/agent-memory").then((m) => m.AgentMemory),
};
