import type { RouteLocation } from "@openclaw/uirouter";
import { findControlUiSetting } from "@openclaw-src/shared/control-ui-settings/index.ts";
import type { AgentSelectionCapability } from "@ui/app/agent-selection.ts";
import { configSettingSection } from "@ui/lib/config-setting-id.ts";
import { CONFIG_PAGE_IDS, type ConfigPageId } from "@ui/pages/config/config-sections.ts";
import { configRouteData, type ConfigRouteData } from "@ui/pages/config/route-data.ts";

export function configPageIdForRoute(routeId: string): ConfigPageId | null {
  return CONFIG_PAGE_IDS.find((pageId) => pageId === routeId) ?? null;
}

/**
 * What an address says about a config page. A link to one setting opens the section of that setting,
 * with its advanced settings when only the generated form has it. Moved sections and retired paths
 * are redirected by core/routing/canonical-location.ts before a page opens.
 */
export function configPageRouteData(
  pageId: ConfigPageId,
  location: RouteLocation,
  settingsAgentSelection: AgentSelectionCapability,
): ConfigRouteData {
  const data: ConfigRouteData = {
    ...configRouteData(location),
    ...(pageId === "memory"
      ? {
          agentSelectionIntent: {
            owner: settingsAgentSelection,
            revision: settingsAgentSelection.intentRevision,
          },
        }
      : {}),
  };
  const place = data.targetBlockId ? findControlUiSetting(data.targetBlockId) : undefined;
  const section = place?.entry.section ?? configSettingSection(data.targetBlockId);
  return section === null
    ? data
    : { ...data, section: data.section ?? section, advanced: data.advanced || !place };
}
