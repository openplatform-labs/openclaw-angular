import type { ToolsEffectiveResult } from "@ui/api/types.ts";
import type { McpServerSummary } from "@ui/lib/config/mcp-servers.ts";
import type { ChatComposerCapabilityMenuProps } from "@ui/pages/chat/composer-capability-types.ts";
import type { MicrophonePickerProps } from "@ui/pages/chat/composer-microphone-picker.ts";
import { vi } from "vitest";

// Test support only. Port of ui/src/pages/chat/components/chat-composer-menu.test-support.ts.

export function capabilitiesOf(
  overrides: Partial<ChatComposerCapabilityMenuProps> = {},
): ChatComposerCapabilityMenuProps {
  return {
    basePath: "/control",
    skills: [],
    skillsRead: null,
    mcpServers: [],
    mcpServersReadState: "ready",
    toolsEffectiveResult: null,
    toolsEffectiveLoading: false,
    toolsEffectiveError: false,
    toolAccessMutationBlockedReason: null,
    webSearchBaseEnabled: true,
    mutationBlockedReason: null,
    canAdmin: true,
    adminBlockedReason: null,
    onLoadSkills: vi.fn(),
    onPatchToolOverrides: vi.fn(),
    onNavigate: vi.fn(),
    ...overrides,
  };
}

export function docsServer(enabled: boolean): McpServerSummary {
  return {
    name: "docs",
    enabled,
    transport: "stdio",
    target: "docs-server",
    auth: null,
    signIn: null,
    toolFilter: false,
    parallel: false,
    tls: null,
  };
}

export function docsTools(includeList = false): ToolsEffectiveResult {
  const tool = (name: string, label: string, description: string) => ({
    id: `docs_${name}`,
    label,
    description,
    rawDescription: description,
    source: "mcp" as const,
    mcpServer: "docs",
    mcpToolName: name,
  });
  return {
    agentId: "main",
    profile: "full",
    groups: [
      {
        id: "mcp",
        label: "MCP",
        source: "mcp",
        tools: [
          tool("search", "Search documents", "Search"),
          ...(includeList ? [tool("list", "list", "List")] : []),
        ],
      },
    ],
  };
}

/** A microphone picker that knows its devices and lacks nothing. */
export function microphoneOf(
  overrides: Partial<MicrophonePickerProps> = {},
): MicrophonePickerProps {
  return {
    devices: [],
    loading: false,
    open: false,
    selectedDeviceId: "",
    voiceActive: false,
    issue: null,
    realtimeStatus: "ready",
    dictationStatus: "ready",
    onOpen: vi.fn(),
    onClose: vi.fn(),
    onSelect: vi.fn(),
    ...overrides,
  };
}
