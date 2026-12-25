import { pathForRoute } from "@ui/app-route-paths.ts";
import { registerChatComposerMenuEnglish } from "@ui/i18n/locales/en-chat-composer-menu.ts";
import { mcpServerDiagnostic, type McpToolEntry } from "@ui/lib/config/mcp-server-status.ts";
import { getLocale, registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { SessionToolOverrides } from "@ui/lib/sessions/patch.ts";
import {
  countSessionToolOverrides,
  nextBooleanToolOverrides,
  nextMcpToolsDenyOverrides,
  readOwnEntry,
  resolveToolOverrideState,
} from "@ui/lib/sessions/tool-overrides.ts";
import {
  labelsForMcpTools,
  mcpDiscoveryNotice,
  toolsForServer,
} from "@ui/pages/chat/components/chat-composer-menu-inputs.ts";
import {
  backItem,
  divider,
  group,
  item,
  message,
  scrollGroup,
  section,
  toggleItem,
  type PlusMenuEntry,
  type PlusMenuServer,
} from "./plus-menu-entries";
import type { CapabilityInput } from "./plus-menu-options";

registerEnglishCatalog(registerChatComposerMenuEnglish);

type Server = CapabilityInput["capabilities"]["mcpServers"][number];

/** The overrides of the session count. Without any, the Gateway says what it denied. */
const isToolDenied = (
  overrides: SessionToolOverrides | null | undefined,
  tool: McpToolEntry,
): boolean =>
  overrides != null
    ? (readOwnEntry(overrides.mcpToolsDeny, tool.mcpServer)?.includes(tool.mcpToolName) ?? false)
    : tool.deniedBySession === true;

const isServerEnabled = ({ toolOverrides }: CapabilityInput, server: Server) =>
  resolveToolOverrideState(server.enabled, readOwnEntry(toolOverrides?.mcpServers, server.name));

export function toggleServer(input: CapabilityInput, server: Server): void {
  const { capabilities, toolOverrides } = input;
  if (!capabilities.mutationBlockedReason) {
    capabilities.onPatchToolOverrides(
      nextBooleanToolOverrides(
        toolOverrides,
        "mcpServers",
        server.name,
        !isServerEnabled(input, server),
        server.enabled,
      ),
    );
  }
}

/** Turns one tool of a server on or off, or all of them for "tools-all". */
export function toggleTools(input: CapabilityInput, server: string, id: string): void {
  const { capabilities, toolOverrides } = input;
  if (capabilities.toolAccessMutationBlockedReason) {
    return;
  }
  const tools: McpToolEntry[] = toolsForServer(capabilities.toolsEffectiveResult, server);
  if (id === "tools-all") {
    const deny = tools.every((tool) => !isToolDenied(toolOverrides, tool));
    capabilities.onPatchToolOverrides(
      tools.reduce<SessionToolOverrides | null | undefined>(
        (next, tool) => nextMcpToolsDenyOverrides(next, server, tool.mcpToolName, deny),
        toolOverrides,
      ) ?? null,
    );
    return;
  }
  const tool = tools.find((entry) => `mcp-tool:${entry.mcpToolName}` === id);
  if (tool) {
    capabilities.onPatchToolOverrides(
      nextMcpToolsDenyOverrides(
        toolOverrides,
        server,
        tool.mcpToolName,
        !isToolDenied(toolOverrides, tool),
      ),
    );
  }
}

function toolEntries(input: CapabilityInput, server: Server): readonly PlusMenuEntry[] {
  const { capabilities, toolOverrides } = input;
  const { name } = server;
  const { toolsEffectiveResult: result } = capabilities;
  if (capabilities.toolsEffectiveLoading) {
    return [message("tools-loading", t("chat.composer.menu.toolAccess.loading"), "status")];
  }
  if (capabilities.toolsEffectiveError) {
    return [
      {
        ...message("tools-error", t("chat.composer.menu.serverNoResponse"), "status"),
        action: {
          label: t("common.retry"),
          run: () => capabilities.onOpenToolAccess?.(name),
        },
      },
    ];
  }
  const diagnostic = isServerEnabled(input, server) ? mcpServerDiagnostic(result, name) : undefined;
  const warnings: readonly PlusMenuEntry[] = diagnostic
    ? [
        {
          ...message(
            "server-diagnostic",
            t("chat.composer.menu.serverStartFailed", { name }),
            "status",
          ),
          details: diagnostic,
        },
      ]
    : [];
  const tools: McpToolEntry[] = toolsForServer(result, name);
  if (tools.length === 0) {
    const notice = mcpDiscoveryNotice(result, name);
    return warnings.length > 0
      ? warnings
      : [
          message(
            "tools-empty",
            notice ?? t("chat.composer.menu.toolAccess.noTools"),
            notice ? "status" : undefined,
          ),
        ];
  }
  const labels = labelsForMcpTools(tools);
  const blocked = capabilities.toolAccessMutationBlockedReason;
  const allOn = tools.every((tool) => !isToolDenied(toolOverrides, tool));
  const action = t(allOn ? "chat.composer.menu.turnAllOff" : "chat.composer.menu.turnAllOn");
  return [
    ...warnings,
    item("tools-all", action, {
      text: t("chat.composer.menu.tools"),
      detail: action,
      disabled: blocked !== null,
    }),
    ...tools.map((tool) =>
      toggleItem(`mcp-tool:${tool.mcpToolName}`, labels.get(tool.mcpToolName) ?? tool.mcpToolName, {
        checked: !isToolDenied(toolOverrides, tool),
        disabled: blocked !== null,
        reason: blocked,
      }),
    ),
  ];
}

function serverEntry(
  input: CapabilityInput,
  server: Server,
  expanded: string | null,
): PlusMenuServer {
  const { capabilities } = input;
  const enabled = isServerEnabled(input, server);
  return {
    kind: "server",
    id: `server:${server.name}`,
    label: server.name,
    enabled,
    attention:
      enabled && mcpServerDiagnostic(capabilities.toolsEffectiveResult, server.name)
        ? t("pluginsPage.needsAttention")
        : undefined,
    expanded: capabilities.onOpenToolAccess ? expanded === server.name : undefined,
    disabled: capabilities.mutationBlockedReason !== null,
    reason: capabilities.mutationBlockedReason ?? undefined,
    toggle: () => toggleServer(input, server),
  };
}

function connectorStatus({ capabilities }: CapabilityInput): readonly PlusMenuEntry[] {
  switch (capabilities.mcpServersReadState) {
    case "ready":
      return capabilities.mcpServers.length > 0
        ? []
        : [
            message(
              "no-connectors",
              t(
                capabilities.canAdmin
                  ? "chat.composer.menu.noServers"
                  : "chat.composer.menu.noConnectors",
              ),
            ),
          ];
    case "restricted":
      return [message("connectors-unavailable", t("chat.composer.menu.pluginSettingsRestricted"))];
    case "loading":
      return [message("connectors-unavailable", t("common.loading"), "status")];
    case "unavailable":
      return [message("connectors-unavailable", t("chat.composer.menu.pluginSettingsUnavailable"))];
  }
}

/** Port of ui/src/pages/chat/components/chat-composer-plugins-menu.tsx. */
export function connectorEntries(
  input: CapabilityInput,
  expanded: string | null,
): readonly PlusMenuEntry[] {
  const { capabilities } = input;
  return [
    backItem(t("chat.composer.menu.connectors")),
    divider("connectors-header"),
    scrollGroup("connectors-list", [
      ...connectorStatus(input),
      ...capabilities.mcpServers.flatMap((server) => [
        serverEntry(input, server, expanded),
        ...(expanded === server.name ? toolEntries(input, server) : []),
      ]),
    ]),
    group("connectors-footer-group", [
      divider("connectors-footer"),
      ...(capabilities.onAddServer
        ? [
            item("add-server", t("chat.composer.menu.addMcpServer"), {
              icon: "plus",
              disabled: !capabilities.canAdmin,
              reason: capabilities.adminBlockedReason ?? undefined,
            }),
          ]
        : []),
      item("manage-plugins", t("chat.composer.menu.managePlugins"), {
        icon: "settings",
        href: pathForRoute("plugins", capabilities.basePath),
      }),
    ]),
  ];
}

function savedSettings({ capabilities, toolOverrides }: CapabilityInput): PlusMenuEntry[] {
  const state = (enabled: boolean) =>
    t(enabled ? "chat.composer.menu.savedOn" : "chat.composer.menu.savedOff");
  const { webSearch, skills = {}, mcpServers = {}, mcpToolsDeny = {} } = toolOverrides ?? {};
  const settings: PlusMenuEntry[] = [];
  if (webSearch !== undefined) {
    settings.push(
      section(
        "web-search-setting",
        t("chat.composer.menu.webSearch"),
        webSearch && !capabilities.webSearchBaseEnabled
          ? t("chat.composer.menu.webSearchOffInSettings")
          : state(webSearch),
      ),
    );
  }
  for (const [key, enabled] of Object.entries(skills)) {
    const skill = capabilities.skills?.find((entry) => entry.key === key);
    settings.push(
      section(
        `skill-setting:${key}`,
        skill?.name ?? key,
        enabled && (skill?.missingDeps || skill?.blocked)
          ? t("chat.composer.menu.savedOnUnavailable")
          : state(enabled),
      ),
    );
  }
  for (const [name, enabled] of Object.entries(mcpServers)) {
    settings.push(section(`plugin-setting:${name}`, name, state(enabled)));
  }
  for (const [name, denied] of Object.entries(mcpToolsDeny)) {
    const tools: McpToolEntry[] = toolsForServer(capabilities.toolsEffectiveResult, name);
    const labels = labelsForMcpTools(tools, denied);
    settings.push(
      section(`tool-setting:${name}`, t("chat.composer.menu.toolsOffInPlugin", { name })),
      message(
        `disabled-tools:${name}`,
        new Intl.ListFormat(getLocale()).format(denied.map((tool) => labels.get(tool) ?? tool)),
      ),
    );
  }
  return settings;
}

/** What this session changed. Port of `sessionToolItems` in chat-composer-plus-menu-subview.tsx. */
export function sessionToolEntries(input: CapabilityInput): readonly PlusMenuEntry[] {
  const { mutationBlockedReason: blocked } = input.capabilities;
  const title = t("chat.composer.menu.sessionTools");
  const header = backItem(t("common.back"), title);
  const count = countSessionToolOverrides(input.toolOverrides);
  if (count === 0) {
    return [header, message("tool-defaults", t("chat.composer.menu.usingToolDefaults"), "status")];
  }
  return [
    header,
    divider("tools-header-divider"),
    message(
      "custom-settings",
      t(count === 1 ? "chat.composer.menu.customSetting" : "chat.composer.menu.customSettings", {
        count: String(count),
      }),
    ),
    scrollGroup("saved-tools", savedSettings(input), title),
    divider("restore-divider"),
    item("clear-overrides", t("chat.composer.menu.restoreToolDefaults"), {
      icon: "rotateCcw",
      disabled: blocked !== null,
      reason: blocked ?? undefined,
    }),
  ];
}
