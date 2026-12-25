import { DestroyRef, inject, signal, untracked, type Signal } from "@angular/core";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import type { ToolsEffectiveResult } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { resolveEditableSnapshotConfig } from "@ui/lib/config/config-state-model.ts";
import type { McpToolsRead } from "@ui/lib/config/mcp-server-status.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";

type SavedConfig = Parameters<typeof resolveEditableSnapshotConfig>[0];

export function savedMcpServers(saved: SavedConfig): Readonly<Record<string, unknown>> {
  const mcp = asNullableRecord(resolveEditableSnapshotConfig(saved)?.["mcp"]);
  return asNullableRecord(mcp?.["servers"]) ?? {};
}

/**
 * The tools that the current session has from MCP servers, read once for each session and
 * connection. Null while unknown: a failed read says nothing about a server.
 */
export function createMcpTools({
  gateway,
  runtimeConfig,
}: Pick<ApplicationContext, "gateway" | "runtimeConfig">): Signal<McpToolsRead | null> {
  const tools = signal<McpToolsRead | null>(null);
  let readId = 0;
  let readKey: string | null = null;

  async function read(): Promise<void> {
    const { snapshot } = gateway;
    const { client } = snapshot;
    const sessionKey = snapshot.sessionKey?.trim();
    const saved = runtimeConfig.state.configSnapshot;
    if (
      !saved ||
      !client ||
      !sessionKey ||
      !canCallGatewayMethod(snapshot, "tools.effective", "operator.read")
    ) {
      readId += 1;
      readKey = null;
      tools.set(null);
      return;
    }
    const key = JSON.stringify([snapshot.hello?.server?.connId, sessionKey]);
    if (key === readKey) return;
    readKey = key;
    tools.set(null);
    const id = (readId += 1);
    const servers = savedMcpServers(saved);
    const result = await client
      .request<ToolsEffectiveResult>("tools.effective", { sessionKey })
      .catch(() => null);
    if (id === readId) tools.set(result && { result, servers });
  }

  const update = () => untracked(() => void read());
  const stops = [gateway.subscribe(update), runtimeConfig.subscribe(update)];
  update();
  inject(DestroyRef).onDestroy(() => {
    readId += 1;
    for (const stop of stops) stop();
  });
  return tools.asReadonly();
}
