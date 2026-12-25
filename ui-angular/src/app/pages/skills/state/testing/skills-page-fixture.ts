import { signal } from "@angular/core";
import type { SkillLibraryEntry, SkillsLibraryListResult } from "@openclaw/gateway-protocol";
import type { RouteLocation } from "@openclaw/uirouter";
import type { AgentsListResult, SkillStatusEntry, SkillStatusReport } from "@ui/api/types.ts";
import { createAgentSelectionCapability } from "@ui/app/agent-selection.ts";
import type { ApplicationContext, ApplicationGatewaySnapshot } from "@ui/app/context.ts";
import type { SkillsState } from "@ui/lib/skills/index.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
} from "@ui/test-helpers/application-context-fixtures.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { onTestFinished, vi } from "vitest";
import { createRoot, flush } from "../../../agents/state/testing/page-root";
import { loadSkillsRouteData, type SkillsRouteData, type SkillsSurface } from "../route";
import type { SkillImportDraft, SkillLibraryFactory, SkillLibraryOwner } from "../skill-library";
import { createSkillsPage } from "../skills-page-state";

export type SkillsHandlers = Record<string, (params?: unknown) => unknown>;

export function createSkill(overrides: Partial<SkillStatusEntry> = {}): SkillStatusEntry {
  return {
    name: "Repo Skill",
    description: "Skill description",
    source: "workspace",
    filePath: "/tmp/skill",
    baseDir: "/tmp",
    skillKey: "repo-skill",
    bundled: false,
    primaryEnv: "OPENAI_API_KEY",
    homepage: "https://example.com",
    always: false,
    disabled: false,
    blockedByAllowlist: false,
    blockedByAgentFilter: false,
    eligible: true,
    platformIncompatible: false,
    modelVisible: true,
    userInvocable: true,
    commandVisible: true,
    requirements: { anyBins: [], bins: [], env: [], config: [], os: [] },
    missing: { anyBins: [], bins: [], env: [], config: [], os: [] },
    configChecks: [],
    install: [],
    ...overrides,
  };
}

export function createReport(skills = [createSkill()]): SkillStatusReport {
  return { workspaceDir: "/tmp/workspace", managedSkillsDir: "/tmp/skills", skills };
}

export const workspaceLibrary = {
  entries: [],
  profileId: "alice",
  multipleProfiles: true,
  defaultTarget: "workspace",
  canManageWorkspace: true,
  defaultSelectionLimit: 64,
} satisfies SkillsLibraryListResult;

export const personalLibrary = {
  ...workspaceLibrary,
  defaultTarget: "personal",
} satisfies SkillsLibraryListResult;

export const remoteSkill = (owner = "alice", slug = "repo", displayName = "Repo") => ({
  score: 1,
  registry: "https://clawhub.ai",
  slug,
  installRef: `@${owner}/${slug}`,
  displayName,
});

/** Reads the list like the real library state, and records what the page asks for. */
export function createLibraryDouble() {
  const state = signal<{
    list: SkillsLibraryListResult | null;
    loading: boolean;
    busy: boolean;
  }>({ list: null, loading: false, busy: false });
  const draft: SkillImportDraft = { importSlug: "typed", importSource: null };
  const calls = { retire: vi.fn(), reset: vi.fn(), importOpen: vi.fn(), open: vi.fn() };
  const create: SkillLibraryFactory = (gateway) => {
    const load: SkillLibraryOwner["load"] = async () => {
      const connection = gateway.capture();
      if (!connection || state().loading) {
        return;
      }
      state.update((current) => ({ ...current, loading: true }));
      const list = await connection.client.request<SkillsLibraryListResult>("skills.library.list", {
        scope: "all",
      });
      if (gateway.isCurrent(connection)) {
        state.update((current) => ({ ...current, list, loading: false }));
      }
    };
    return {
      get state() {
        return state();
      },
      entries: (): readonly SkillLibraryEntry[] => state().list?.entries ?? [],
      showWorkspace: () => state().list?.defaultTarget !== "personal",
      canWrite: () => true,
      load,
      ensureLoaded: () => {
        if (!state().list && !state().loading) {
          void load();
        }
      },
      open: async (skillId) => {
        calls.open(skillId);
      },
      edit: (change) => change(draft),
      setImportOpen: calls.importOpen,
      retire: calls.retire,
      invalidateRequests: () =>
        state.update((current) => ({ ...current, loading: false, busy: false })),
      reset: () => {
        calls.reset();
        state.set({ list: null, loading: false, busy: false });
      },
    };
  };
  return { state, draft, calls, create };
}

type SkillsRouteFixture = Partial<SkillsRouteData> & { report?: SkillStatusReport };

/** Test support only. Gateway, router and config are stand-ins; selections and skills are real. */
export function mountSkills(
  handlers: SkillsHandlers,
  surface: SkillsSurface = "discovery",
  options: {
    path?: string;
    pendingRoute?: boolean;
    methods?: readonly string[];
    config?: Record<string, unknown> | null;
    createLibrary?: SkillLibraryFactory;
    sessions?: Partial<ApplicationContext["sessions"]>;
    connected?: boolean;
    scopes?: string[];
  } = {},
) {
  const answers: SkillsHandlers = {
    "skills.library.list": () => workspaceLibrary,
    "skills.search": () => ({ results: [] }),
    ...handlers,
  };
  const request = vi.fn(async (method: string, params?: unknown): Promise<unknown> => {
    const answer = answers[method];
    if (!answer) {
      throw new Error(`Unexpected method: ${method}`);
    }
    return answer(params);
  });
  const newClient = () => createTestGatewayClient((method, params) => request(method, params));
  const connection = createApplicationGateway(
    createApplicationGatewaySnapshot({
      client: newClient(),
      phase: options.connected === false ? "reconnecting" : "connected",
      hello: gatewayHelloForMethods(
        options.methods ?? ["skills.install", "skills.update"],
        options.scopes,
      ),
      assistantAgentId: "main",
      sessionKey: "main",
    }),
  );
  const { gateway } = connection;
  const agentsList: AgentsListResult = {
    defaultId: "main",
    mainKey: "main",
    scope: "global",
    agents: [{ id: "main" }, { id: "research" }],
  };
  const agents = {
    state: { agentsList, agentsLoading: false, agentsError: null },
    ensureList: vi.fn(async () => agentsList),
    subscribe: () => () => undefined,
    // SAFETY: the page and the selections read only these members of the agent owner.
  } as unknown as ApplicationContext["agents"];

  const at = (path: string): RouteLocation => {
    const [pathname = "/", search = ""] = path.split("?");
    return { pathname, search: search ? `?${search}` : "", hash: "" };
  };
  const listPath = { discovery: "/skills", settings: "/settings/skills" };
  let route = { location: at(options.path ?? listPath[surface]) };
  const routeListeners = new Set<(state: typeof route) => void>();
  const visit = (path: string) => {
    route = { location: at(path) };
    for (const listener of [...routeListeners]) {
      listener(route);
    }
    flush();
  };
  const navigate = vi.fn((routeId: string, target?: { pathname?: string; search?: string }) => {
    const list = routeId === "skills" ? listPath.discovery : listPath.settings;
    visit((target?.pathname ?? list) + (target?.search ?? ""));
  });
  const config = options.config === undefined ? {} : options.config;
  const runtimeConfig = {
    state: {
      configSnapshot: config && {
        config,
        parsed: config,
        raw: JSON.stringify(config),
        valid: true,
      },
      lastError: null as string | null,
    },
    subscribe: () => () => undefined,
    ensureDisplayLoaded: vi.fn(async () => undefined),
    refreshDisplay: vi.fn(async () => undefined),
    runExternalMutation: async (
      task: Parameters<SkillsState["runtimeConfig"]["runExternalMutation"]>[0],
    ) => {
      const { client } = gateway.snapshot;
      if (!client) {
        throw new Error("Expected a connected gateway");
      }
      return { ok: true, value: await task(client), refresh: { ok: true } };
    },
  };
  const lifecycle = new AbortController();
  const context = {
    basePath: "",
    resourceBasePath: "",
    lifecycleAbortSignal: lifecycle.signal,
    router: {
      getState: () => route,
      subscribe: (listener: (state: typeof route) => void) => {
        routeListeners.add(listener);
        return () => routeListeners.delete(listener);
      },
    },
    runtimeConfig,
    gateway,
    agents,
    config: { current: { uploadsEnabled: true }, subscribe: () => () => undefined },
    sessions: options.sessions,
    agentSelection: createAgentSelectionCapability(gateway, agents),
    settingsAgentSelection: createAgentSelectionCapability(gateway, agents, undefined, undefined, {
      requireConfiguredAgent: true,
    }),
    navigate,
    // SAFETY: the page reads no other member of the application context.
  } as unknown as ApplicationContext;
  const library = createLibraryDouble();
  let close = () => {};
  const page = createRoot((dispose) => {
    close = dispose;
    onTestFinished(dispose);
    return createSkillsPage({ context, createLibrary: options.createLibrary ?? library.create });
  });
  const publishRoute = (patch: SkillsRouteFixture = {}, nextSurface = surface) => {
    const { report, ...data } = patch;
    const selection =
      nextSurface === "settings" ? context.settingsAgentSelection : context.agentSelection;
    page.setRoute(
      {
        gateway,
        gatewaySnapshot: gateway.snapshot,
        agents,
        requestedAgentId: null,
        selectedAgentId: "main",
        selectionIntentRevision: selection.intentRevision,
        error: null,
        reportRead: Promise.resolve(report),
        ...data,
      },
      nextSurface,
    );
    flush();
  };
  if (!options.pendingRoute) {
    publishRoute({
      report: { workspaceDir: "/workspace", managedSkillsDir: "/managed", skills: [] },
    });
  }
  const publish = (patch: Partial<ApplicationGatewaySnapshot>) => {
    connection.publish({ ...gateway.snapshot, ...patch });
    flush();
  };
  return {
    page,
    context,
    connection,
    library,
    request,
    answers,
    navigate,
    runtimeConfig,
    visit,
    publish,
    publishRoute,
    close: () => close(),
    endApplication: () => lifecycle.abort(),
    replaceClient: () => publish({ client: newClient() }),
    calls: (method: string) =>
      request.mock.calls.filter(([name]) => name === method).map(([, params]) => params),
    async loadRoute(path: string, nextSurface = surface): Promise<void> {
      const data = await loadSkillsRouteData(
        context,
        nextSurface,
        at(path),
        new AbortController().signal,
      );
      page.setRoute(data, nextSurface);
      flush();
    },
  };
}

export type MountedSkills = ReturnType<typeof mountSkills>;
