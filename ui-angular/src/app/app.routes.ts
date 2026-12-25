import type { Type } from "@angular/core";
import type { Route, Routes, UrlMatcher } from "@angular/router";
import { APP_ROUTE_IDS, routeIdFromPath, type RouteId } from "@ui/app-route-paths.ts";
import { resolveControlUiDocumentMode } from "@ui/app/approval-deep-link.ts";
import { retryControlUiImport } from "@ui/app/stale-chunk-reload.ts";
import { i18n } from "@ui/i18n/index.ts";
import { isControlUiFocusPath } from "@openclaw/session-url-contract";
import { PAGES } from "./app.pages";
import { canonicalRedirectGuard } from "./core/routing/canonical-redirect.guard";

type PageGroup = keyof typeof PAGES;

/** Follows the folders of ui/src/pages. A new original route id fails to compile here. */
export const PAGE_GROUP_BY_ROUTE = {
  settings: "config",
  chat: "chat",
  dashboard: "chat",
  terminal: "terminal",
  dashboards: "dashboards",
  custodian: "custodian",
  "new-session": "new-session",
  activity: "activity",
  access: "access",
  meetings: "meetings",
  apps: "apps",
  portals: "portals",
  templates: "templates",
  agents: "agents",
  channels: "channels",
  connection: "connection",
  config: "config",
  profile: "profile",
  communications: "config",
  appearance: "config",
  lobsterdex: "lobsterdex",
  device: "device",
  "device-permissions": "device",
  notifications: "config",
  security: "config",
  secrets: "secrets",
  advanced: "config",
  approvals: "approvals",
  roles: "roles",
  automation: "config",
  mcp: "config",
  memory: "config",
  search: "search",
  talk: "config",
  infrastructure: "config",
  labs: "labs",
  updates: "config",
  about: "about",
  "ai-agents": "config",
  "model-setup": "model-setup",
  "model-providers": "model-providers",
  "memory-import": "memory-import",
  workboard: "workboard",
  worktrees: "worktrees",
  projects: "projects",
  sessions: "sessions",
  systems: "systems",
  usage: "usage",
  debug: "debug",
  logs: "logs",
  "skill-workshop": "skill-workshop",
  skills: "skills",
  "skill-settings": "skills",
  plugins: "plugins",
  "plugin-settings": "plugins",
  cron: "cron",
  devices: "devices",
  "cloud-workers": "cloud-workers",
  plugin: "plugin",
} as const satisfies Record<RouteId, PageGroup>;

/** Groups whose page stays mounted when the route id changes, as in the Solid UI. */
const RETAINED_GROUPS: ReadonlySet<PageGroup> = new Set(["config"]);

const pathMatcher =
  (matches: (pathname: string) => boolean): UrlMatcher =>
  (segments) =>
    matches(`/${segments.map((segment) => segment.path).join("/")}`)
      ? { consumed: segments }
      : null;

function lazyPage(group: PageGroup): Route["loadComponent"] {
  return async () => {
    const page = await retryControlUiImport<Type<unknown>>(PAGES[group]);
    await i18n.prepareLocale();
    return page;
  };
}

function documentRoute(routeId: "approval" | "question"): Route {
  return {
    matcher: pathMatcher((path) => resolveControlUiDocumentMode(path, "")?.kind === routeId),
    loadComponent: lazyPage(routeId),
    data: { routeId },
  };
}

function applicationRoute(routeId: RouteId): Route {
  const group = PAGE_GROUP_BY_ROUTE[routeId];
  return {
    // ui/src owns path syntax: aliases, case, dynamic segments and plugin tab slugs.
    matcher: pathMatcher((path) => routeIdFromPath(path) === routeId),
    loadComponent: lazyPage(group),
    data: { routeId, ...(RETAINED_GROUPS.has(group) ? { reuseKey: group } : {}) },
    runGuardsAndResolvers: "always",
  };
}

export const routes: Routes = [
  documentRoute("approval"),
  documentRoute("question"),
  {
    matcher: pathMatcher(isControlUiFocusPath),
    loadComponent: lazyPage("focus"),
    data: { routeId: "focus" },
  },
  {
    path: "",
    canActivateChild: [canonicalRedirectGuard],
    children: [
      ...APP_ROUTE_IDS.map(applicationRoute),
      {
        path: "**",
        loadComponent: lazyPage("not-found"),
        data: { routeId: "not-found" },
        runGuardsAndResolvers: "always",
      },
    ],
  },
];
