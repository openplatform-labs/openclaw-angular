import { computed, signal } from "@angular/core";
import type { RouteLocation } from "@openclaw/uirouter";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { SkillStatusReport } from "@ui/api/types.ts";
import {
  pathForClawHubSkill,
  pathForInstalledSkill,
  pathForRoute,
  type SkillPageRef,
} from "@ui/app-route-paths.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { skillPageForLocation } from "@ui/pages/skills/route-location.ts";
import { skillsRouteAgent, type SkillsSurface } from "./route";

export type SkillsScope = {
  client: GatewayBrowserClient | null;
  epoch: number;
  agentId: string | null;
  agentRevision: number;
};

type SkillsRouteId = "skills" | "skill-settings";

function samePage(left: SkillPageRef | null, right: SkillPageRef | null): boolean {
  return (
    left === right ||
    (left?.kind === "installed" &&
      right?.kind === "installed" &&
      left.skillKey === right.skillKey) ||
    (left?.kind === "clawhub" && right?.kind === "clawhub" && left.ref === right.ref)
  );
}

/** The skill that the address names, links that keep its agent, and the reads its page needs. */
export function createSkillPages(options: {
  context: ApplicationContext;
  surface: () => SkillsSurface;
  scope: () => SkillsScope;
  defaultAgentId: () => string | undefined;
  report: () => SkillStatusReport | null | undefined;
  openedKey: () => string | null;
  setOpenedKey: (skillKey: string | null) => void;
  loadCard: (skillKey: string) => void;
  clawhubRef: () => string | null;
  openClawHub: (ref: string) => void;
  closeClawHub: () => void;
}) {
  const { context } = options;
  const location = signal<RouteLocation>(context.router.getState().location);
  const page = computed(() => skillPageForLocation(location(), context.basePath), {
    equal: samePage,
  });
  const listRoute = (): SkillsRouteId =>
    options.surface() === "discovery" ? "skills" : "skill-settings";
  const agentSearch = (route: SkillsRouteId) => {
    const explicit = skillsRouteAgent(location());
    const agentId = options.scope().agentId ?? explicit;
    return agentId &&
      (explicit !== null || route !== listRoute() || agentId !== options.defaultAgentId())
      ? `?agent=${encodeURIComponent(agentId)}`
      : "";
  };
  const installedPath = (skillKey: string) =>
    pathForInstalledSkill(skillKey, options.surface(), context.basePath);
  const clawHubPath = (ref: string) => pathForClawHubSkill(ref, context.basePath);

  let cardScope = "";
  let clawhubScope = "";
  const readSnapshot = () => {
    const current = page();
    return {
      page: current,
      ...options.scope(),
      openedKey: options.openedKey(),
      clawhubRef: options.clawhubRef(),
      skill:
        current?.kind === "installed"
          ? options.report()?.skills.find((skill) => skill.skillKey === current.skillKey)
          : undefined,
    };
  };
  type Snapshot = ReturnType<typeof readSnapshot>;

  function synchronizeCard(current: Snapshot, previous: Snapshot | undefined, scope: string) {
    const skillKey = current.page?.kind === "installed" ? current.page.skillKey : null;
    if (current.openedKey !== skillKey) {
      options.setOpenedKey(skillKey);
      if (skillKey) {
        void context.runtimeConfig.ensureDisplayLoaded();
      }
    }
    const request =
      skillKey && current.skill?.skillCard?.present ? `${skillKey}\u0000${scope}` : "";
    if (
      skillKey &&
      request &&
      current.client &&
      (request !== cardScope || current.skill !== previous?.skill)
    ) {
      options.loadCard(skillKey);
    }
    cardScope = request;
  }

  function synchronizeClawHub(current: Snapshot, scope: string) {
    const ref = current.page?.kind === "clawhub" ? current.page.ref : null;
    if (!ref) {
      clawhubScope = "";
      if (current.clawhubRef) {
        options.closeClawHub();
      }
      return;
    }
    const request = `${ref}\u0000${scope}`;
    if (current.client && current.agentId && request !== clawhubScope) {
      clawhubScope = request;
      options.openClawHub(ref);
    }
  }

  return {
    page,
    setLocation: (next: RouteLocation) => location.set(next),
    listHref: () => `${pathForRoute(listRoute(), context.basePath)}${agentSearch(listRoute())}`,
    installedHref: (skillKey: string) => installedPath(skillKey) + agentSearch(listRoute()),
    clawHubHref: (ref: string) => clawHubPath(ref) + agentSearch("skills"),
    openInstalled(this: void, skillKey: string) {
      context.navigate(listRoute(), {
        pathname: installedPath(skillKey),
        search: agentSearch(listRoute()),
      });
    },
    openClawHub(this: void, ref: string) {
      context.navigate("skills", { pathname: clawHubPath(ref), search: agentSearch("skills") });
    },
    close(this: void) {
      context.navigate(listRoute(), { search: agentSearch(listRoute()) });
    },
    navigateList(this: void, route: SkillsRouteId) {
      context.navigate(route, { search: agentSearch(route) });
    },
    readSnapshot,
    /** Starts and ends the reads of the open page. Call it when the snapshot changed. */
    synchronizeReads(this: void, current: Snapshot, previous: Snapshot | undefined) {
      const scope = `${current.epoch}\u0000${current.agentId ?? ""}\u0000${current.agentRevision}`;
      synchronizeCard(current, previous, scope);
      synchronizeClawHub(current, scope);
    },
    /** Reads again, because the results were dropped. */
    reset(this: void) {
      cardScope = "";
      clawhubScope = "";
    },
  };
}

export type SkillPageSnapshot = ReturnType<ReturnType<typeof createSkillPages>["readSnapshot"]>;
