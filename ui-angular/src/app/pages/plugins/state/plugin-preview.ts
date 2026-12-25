import { DestroyRef, inject } from "@angular/core";
import type {
  PluginsSkillsReadParams,
  PluginsSkillsReadResult,
} from "@ui/../../packages/gateway-protocol/src/schema/plugin-skills.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import type { GatewayPageBinding } from "@ui/lib/gateway-page-binding.ts";
import type { PluginDiscoveryDetailResult } from "@ui/lib/plugins/index.ts";
import { projectCallbackOwner } from "@ui/lib/reactive/callback-owner.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";

registerEnglishCatalog(registerPluginManagementEnglish);

export type PluginToolPreview = {
  id: string;
  label: string;
  description?: string;
  parameters?: Array<{ name: string; required: boolean; type?: string; description?: string }>;
};

export type PluginMcpPreview = NonNullable<
  PluginDiscoveryDetailResult["detail"]["mcpServerDetails"]
>[number] & { app?: { name: string; description?: string; iconUrl?: string } };

export type PluginCapabilityPreview =
  { kind: "tool"; tool: PluginToolPreview } | { kind: "mcp"; server: PluginMcpPreview };

type SkillRequest =
  | Omit<Extract<PluginsSkillsReadParams, { source: "installed" }>, "path">
  | Omit<Extract<PluginsSkillsReadParams, { source: "catalog" }>, "path">;

type SkillDocument =
  | { status: "loading" }
  | { status: "ready"; content: string }
  | { status: "error"; message: string; retryable: boolean };

type SkillPreviewIdentity = { description?: string; publisher?: string };
export type PluginSkillPreviewState = {
  request: SkillRequest;
  identity?: SkillPreviewIdentity;
  document: SkillDocument;
};

export function createPluginPreview(gateway: Pick<GatewayPageBinding, "capture" | "isCurrent">) {
  const { owner, view } = projectCallbackOwner(
    (notify) => createPluginPreviewOwner(gateway, notify),
    (preview) => ({ skill: preview.state, capability: preview.capability }),
  );
  return Object.assign(owner, { read: view.read });
}

function createPluginPreviewOwner(
  gateway: Pick<GatewayPageBinding, "capture" | "isCurrent">,
  onChange: () => void,
) {
  let active: PluginSkillPreviewState | null = null;
  let capability: PluginCapabilityPreview | null = null;
  inject(DestroyRef).onDestroy(() => {
    active = null;
    capability = null;
  });
  const preview = {
    get state() {
      return active;
    },
    /** The tool or MCP server whose details are open. */
    get capability() {
      return capability;
    },
    async open(request: SkillRequest, identity?: SkillPreviewIdentity): Promise<void> {
      capability = null;
      const pending: PluginSkillPreviewState = {
        request,
        identity,
        document: { status: "loading" },
      };
      active = pending;
      onChange();
      const connection = gateway.capture();
      let skill: SkillDocument;
      let selected = request;
      if (!connection) {
        skill = { status: "error", message: t("pluginsPage.connectToManage"), retryable: true };
      } else {
        try {
          const result = await connection.client.request<PluginsSkillsReadResult>(
            "plugins.skills.read",
            request,
          );
          const entry = result.files.find((file) => file.path === result.entryPath);
          if (result.version) {
            selected = { ...request, version: result.version };
          }
          if (entry?.status === "ready" && entry.content !== undefined) {
            skill = { status: "ready", content: entry.content };
          } else {
            const tooLarge = entry?.status === "too-large";
            skill = {
              status: "error",
              message: t(
                tooLarge
                  ? "pluginsPage.skillPreview.tooLarge"
                  : "pluginsPage.skillPreview.unavailable",
              ),
              retryable: !tooLarge,
            };
          }
        } catch (error) {
          skill = { status: "error", message: formatUiError(error), retryable: true };
        }
      }
      if (active === pending && (!connection || gateway.isCurrent(connection))) {
        active = { request: selected, identity, document: skill };
        onChange();
      }
    },

    openTool(tool: PluginToolPreview): void {
      preview.close();
      if (tool.description?.trim() || tool.parameters?.length) {
        capability = { kind: "tool", tool };
        onChange();
      }
    },

    openMcpServer(server: PluginMcpPreview): void {
      preview.close();
      capability = { kind: "mcp", server };
      onChange();
    },

    retry(): void {
      if (active?.document.status === "error" && active.document.retryable) {
        void preview.open(active.request, active.identity);
      }
    },

    close(this: void): void {
      active = null;
      capability = null;
      onChange();
    },
  };
  return preview;
}
