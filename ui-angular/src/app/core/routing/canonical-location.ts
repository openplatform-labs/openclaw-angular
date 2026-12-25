import {
  agentRouteFromPath,
  canonicalPluginTabLocation,
  isApplicationEntryPath,
  pathForAgentPanel,
  pathForRoute,
  routeIdFromPath,
  type RouteId,
} from "@ui/app-route-paths.ts";
import { isNativeEmbedHost } from "@ui/app/native-web-chrome.ts";
import { retiredAccessPluginLocation } from "@ui/pages/access/access-location.ts";
import { CONFIG_PAGE_IDS } from "@ui/pages/config/config-sections.ts";
import { canonicalGeneralSettingsLocation, configRouteData } from "@ui/pages/config/route-data.ts";
import { canonicalPluginsRouteLocation } from "@ui/pages/plugins/route-data.ts";
import { canonicalSkillsRouteLocation } from "@ui/pages/skills/route-location.ts";
import { resolveWorkboardRouteLocation } from "@ui/pages/workboard/route-location.ts";
import type { RouteLocation } from "./route-location";

// Mirrors ui/src/pages/config/route.ts, which reaches Solid pages.
const MOVED_SECTIONS: Readonly<Record<string, readonly [routeId: RouteId, search?: string]>> = {
  "communications:__notifications__": ["notifications", ""],
  "communications:channels": ["channels", ""],
  "communications:broadcast": ["advanced"],
  "communications:talk": ["talk"],
  "appearance:wizard": ["advanced"],
  "advanced:transcripts": ["communications", "?section=transcripts&advanced=1"],
  "automation:approvals": ["security"],
  "automation:plugins": ["plugin-settings", "?tab=advanced"],
  "ai-agents:memory": ["memory"],
  "ai-agents:models": ["model-providers", ""],
};

function movedSectionLocation(
  routeId: RouteId,
  location: RouteLocation,
  basePath: string,
): RouteLocation {
  if (!CONFIG_PAGE_IDS.some((pageId) => pageId === routeId)) {
    return location;
  }
  const { section, hash } = configRouteData(location);
  const moved = MOVED_SECTIONS[`${routeId}:${section}`];
  return moved
    ? {
        pathname: pathForRoute(moved[0], basePath),
        search: moved[1] ?? `?section=${section}`,
        hash,
      }
    : location;
}

// Mirrors ui/src/pages/model-setup/route.ts.
function modelSetupLocation(location: RouteLocation, basePath: string): RouteLocation {
  const firstRun = new URLSearchParams(location.search).get("firstRun") ?? "";
  return {
    pathname: pathForRoute("model-providers", basePath),
    search: ["1", "explicit"].includes(firstRun) ? `?firstRun=${firstRun}` : "?connect=1",
    hash: "",
  };
}

/** The address a location settles on: retired paths, moved sections and legacy parameters. */
export function canonicalLocation(location: RouteLocation, basePath = ""): RouteLocation {
  if (isApplicationEntryPath(location.pathname, basePath)) {
    return { ...location, pathname: pathForRoute("chat", basePath) };
  }
  const routeId = routeIdFromPath(location.pathname, basePath);
  switch (routeId) {
    case null:
      return location;
    case "settings":
      return isNativeEmbedHost()
        ? location
        : { ...location, pathname: pathForRoute("chat", basePath) };
    case "config":
      return canonicalGeneralSettingsLocation(location, basePath);
    case "model-setup":
      return modelSetupLocation(location, basePath);
    case "memory":
      return location.pathname.endsWith("/dreams")
        ? { ...location, pathname: pathForRoute("memory", basePath) }
        : movedSectionLocation(routeId, location, basePath);
    case "workboard":
      return resolveWorkboardRouteLocation(location, basePath).canonicalLocation ?? location;
    case "plugin":
      return (
        retiredAccessPluginLocation(location, basePath) ??
        canonicalPluginTabLocation(location, basePath)
      );
    case "plugins":
    case "plugin-settings":
      return canonicalPluginsRouteLocation(location, basePath) ?? location;
    case "skills":
      return canonicalSkillsRouteLocation(location, basePath) ?? location;
    case "agents": {
      const agent = agentRouteFromPath(location.pathname, basePath);
      return agent?.invalidPanel
        ? { ...location, pathname: pathForAgentPanel(agent.agentId, null, basePath) }
        : location;
    }
    default:
      return movedSectionLocation(routeId, location, basePath);
  }
}
