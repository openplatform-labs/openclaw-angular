import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injectable,
  signal,
  type Signal,
} from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { retainGatewayResponsePayload } from "@openclaw/gateway-client/protocol-request";
import { createRouter, type RouteLocation } from "@openclaw/uirouter";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import type { AgentsListResult } from "@ui/api/types.ts";
import { pathForTemplateCatalogEntry, type RouteId } from "@ui/app-route-paths.ts";
import { createAgentSelectionCapability } from "@ui/app/agent-selection.ts";
import { createChatSubmissions } from "@ui/app/chat-submissions.ts";
import { createApplicationConfigCapability } from "@ui/app/config.ts";
import type { ApplicationContext, ApplicationGatewaySnapshot } from "@ui/app/context.ts";
import { createAgentIdentityCapability } from "@ui/lib/agents/identity.ts";
import { createAgentCapability } from "@ui/lib/agents/index.ts";
import { createSessionCapability } from "@ui/lib/sessions/index.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
} from "@ui/test-helpers/application-context-fixtures.ts";
import {
  createGatewayRequestMock,
  createTestGatewayClient,
} from "@ui/test-helpers/gateway-client.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import {
  ROUTE_PAGE,
  type RoutePage,
  type RoutePageSource,
} from "../../../../shell/outlet/route-page";
import type { TemplatesCatalog } from "../templates-catalog";
import type { TemplatesExplore, TemplateShelf } from "../templates-explore";
import { TemplatesPageService } from "../templates-page.service";

const roster: AgentsListResult = {
  defaultId: "harbor",
  mainKey: "team-room",
  scope: "per-sender",
  agents: [
    { id: "harbor", name: "Harbor", identity: { theme: "Keeps the team organized", emoji: "⚓" } },
  ],
};

export const workflowOperator = {
  packageName: "@openclaw/workflow-operator",
  displayName: "Workflow Operator",
  summary: "Runs approved work across your tools.",
  latestVersion: "1.2.0",
  channel: "official",
  official: true,
  ownerHandle: "openclaw",
  downloads: 12,
  installs: 12,
  updatedAtMs: 1_000,
} as const;

export type TemplatesFixtureOptions = {
  templatesEnabled?: boolean;
  /** Undefined configuration: Templates neither on nor off yet. */
  configLoaded?: boolean;
  pathname?: string;
  search?: string;
  templateIconUrl?: string;
  workspaceFileNames?: string[];
  riskConsentRequired?: boolean;
  clawHubTrustWarning?: string;
  applyWait?: Promise<void>;
  /** Advertised besides the methods of the catalog. */
  methods?: readonly string[];
};

function param(params: unknown, key: string): unknown {
  return params && typeof params === "object" ? Reflect.get(params, key) : undefined;
}

/**
 * Test support only. The gateway is a stand-in; agents, selection, sessions, submissions and the
 * router are the real ui/src owners, as in ui/src/pages/agents-home/agents-home-page.test-helpers.ts.
 */
export function createTemplatesFixture(options: TemplatesFixtureOptions = {}) {
  const ensureDisplayLoaded = vi.fn(async () => undefined);
  const addedAgents: Array<{ id: string; name: string }> = [];
  const lifetime = new AbortController();
  const configListeners = new Set<() => void>();
  const configSnapshot = (templates: boolean) => ({
    sourceConfig: { gateway: { controlUi: { experimental: { templates } } } },
  });
  const runtimeConfig = {
    state: {
      configSnapshot:
        options.configLoaded === false ? null : configSnapshot(options.templatesEnabled ?? true),
    },
    ensureLoaded: async () => undefined,
    ensureDisplayLoaded,
    subscribe: (listener: () => void) => {
      configListeners.add(listener);
      return () => configListeners.delete(listener);
    },
  };
  const entry = () => ({ ...workflowOperator, iconUrl: options.templateIconUrl });
  const request = createGatewayRequestMock(async (method, params) => {
    switch (method) {
      case "agents.list":
        return { ...roster, agents: [...roster.agents, ...addedAgents] };
      case "agent.identity.get":
        return { agentId: String(param(params, "agentId")), name: "Harbor", avatar: "", emoji: "" };
      case "sessions.subscribe":
        return { subscribed: true };
      case "templates.catalog.search": {
        if (param(params, "overview")) {
          return {
            entries: [],
            overview: {
              featured: [],
              sections: [{ category: "productivity", entries: [entry()] }],
            },
          };
        }
        const query = String(param(params, "query") ?? "")
          .trim()
          .toLowerCase();
        const category = String(param(params, "category") ?? "");
        const matches =
          !param(params, "featured") &&
          (!category || category === "productivity") &&
          (!query ||
            workflowOperator.displayName.toLowerCase().includes(query) ||
            workflowOperator.packageName.toLowerCase().includes(query));
        return { entries: matches ? [entry()] : [] };
      }
      case "templates.catalog.detail": {
        const names = options.workspaceFileNames ?? ["AGENTS.md", "SOUL.md", "USER.md"];
        return {
          detail: {
            ...entry(),
            version: "1.2.0",
            agentId: "workflow-operator",
            agentName: "Workflow Operator",
            workspaceFiles: names.length,
            skills: 1,
            plugins: 1,
            mcpServers: 0,
            scheduledJobs: 0,
            contents: {
              instructions: names.map((name) => ({
                name,
                source: `workspace/${name}`,
                excerpt: name === "SOUL.md" ? "Keep the owner informed." : undefined,
              })),
              skills: [
                {
                  name: "@openclaw/research",
                  source: "clawhub",
                  ref: "@openclaw/research",
                  version: "1.2.0",
                },
              ],
              integrations: [
                {
                  name: "@openclaw/workflow-tools",
                  kind: "plugin",
                  source: "clawhub",
                  ref: "@openclaw/workflow-tools",
                  version: "1.2.0",
                },
              ],
              automations: [],
            },
          },
        };
      }
      case "templates.catalog.preview": {
        const name = String(param(params, "name"));
        return { preview: { kind: "instruction", name, content: `# ${name}` } };
      }
      case "plugins.list":
        return { plugins: [], diagnostics: [], mutationAllowed: true };
      case "templates.add.apply": {
        const agentId = String(param(params, "agentId"));
        await options.applyWait;
        if (options.riskConsentRequired && param(params, "acknowledgeClawHubRisk") !== true) {
          const refusal = new GatewayRequestError({
            code: "INVALID_REQUEST",
            message: "Explicit acknowledgement is required for this ClawHub release.",
            details: {
              code: "CLAWHUB_RISK_ACKNOWLEDGEMENT_REQUIRED",
              warning:
                options.clawHubTrustWarning ?? "Review this ClawHub release before adding it.",
            },
          });
          retainGatewayResponsePayload(refusal, undefined);
          throw refusal;
        }
        addedAgents.push({ id: agentId, name: "Workflow Operator" });
        return {
          agentId,
          sessionKey: `agent:${agentId}:team-room`,
          status: "complete",
          readiness: { ready: true },
        };
      }
      default:
        throw new Error(`Unexpected RPC: ${method}`);
    }
  });
  const source = createApplicationGateway(
    createApplicationGatewaySnapshot({
      client: createTestGatewayClient(request),
      phase: "connected",
      hello: {
        ...gatewayHelloForMethods(
          [
            "openclaw.chat",
            "templates.catalog.search",
            "templates.catalog.detail",
            "templates.add.apply",
            ...(options.methods ?? []),
          ],
          ["operator.read", "operator.admin"],
        ),
        auth: {
          role: "operator",
          scopes: ["operator.read", "operator.admin"],
          recoveryScope: "test-recovery-scope",
        },
      },
      assistantAgentId: "harbor",
      sessionKey: "agent:harbor:team-room",
    }),
  );
  source.gateway.setSessionKey = vi.fn((sessionKey: string) =>
    source.publish({ ...source.gateway.snapshot, sessionKey }),
  );
  const agents = createAgentCapability(source.gateway);
  const agentSelection = createAgentSelectionCapability(source.gateway, agents);
  const agentIdentity = createAgentIdentityCapability(source.gateway);
  const sessions = createSessionCapability(source.gateway, agentSelection);
  const router = createRouter<RouteId, ApplicationContext>({
    routes: [
      { id: "templates", path: "/templates", component: () => ({}) },
      { id: "chat", path: "/chat", component: () => ({}) },
    ],
  });
  const navigate = vi.fn<ApplicationContext["navigate"]>((route, target) => {
    void router.navigate(route, context, {}, { ...router.getState().location, ...target });
  });
  const replace = vi.fn<ApplicationContext["replace"]>((route, target) => {
    void router.navigate(
      route,
      context,
      { history: "replace" },
      { ...router.getState().location, ...target },
    );
  });
  // SAFETY: the parts of the context that the templates pages and the add flow use.
  const context = {
    basePath: "",
    resourceBasePath: "",
    config: createApplicationConfigCapability({ resourceBasePath: "" }),
    gateway: source.gateway,
    lifecycleAbortSignal: lifetime.signal,
    chatSubmissions: createChatSubmissions(),
    router,
    navigate,
    replace,
    agents,
    agentSelection,
    agentIdentity,
    sessions,
    runtimeConfig,
  } as unknown as ApplicationContext;
  const open = ({ pathname = "/templates", search = "" }: { pathname?: string; search?: string }) =>
    void router.navigate("templates", context, {}, { pathname, search, hash: "" });
  open(options);
  void agents.ensureList();
  onTestFinished(() => {
    lifetime.abort();
    context.chatSubmissions.clear();
    agentSelection.dispose();
    agents.dispose();
    sessions.dispose();
  });
  const publishConfig = () => {
    for (const listener of configListeners) {
      listener();
    }
  };
  return {
    context,
    router,
    request,
    navigate,
    replace,
    ensureDisplayLoaded,
    publishEvent: source.publishEvent,
    publish: (patch: Partial<ApplicationGatewaySnapshot>) =>
      source.publish({ ...source.gateway.snapshot, ...patch }),
    open,
    openCatalog: () => open({}),
    openPackage: (packageName: string, version?: string) =>
      open({
        pathname: pathForTemplateCatalogEntry(packageName, ""),
        search: version ? `?${new URLSearchParams({ version })}` : "",
      }),
    setPhase: (phase: ApplicationGatewaySnapshot["phase"]) =>
      source.publish({ ...source.gateway.snapshot, phase }),
    setRecoveryScope: (recoveryScope: string) => {
      const { snapshot } = source.gateway;
      if (!snapshot.hello?.auth) {
        throw new Error("Expected a connected Gateway");
      }
      source.publish({
        ...snapshot,
        hello: { ...snapshot.hello, auth: { ...snapshot.hello.auth, recoveryScope } },
      });
    },
    setTemplatesEnabled: (enabled: boolean) => {
      runtimeConfig.state.configSnapshot = configSnapshot(enabled);
      publishConfig();
    },
  };
}

export type TemplatesFixture = ReturnType<typeof createTemplatesFixture>;

@Injectable()
class TestRoutePage implements RoutePage {
  readonly #router = inject(APPLICATION_CONTEXT).router;
  readonly #location = signal<RouteLocation>(this.#router.getState().location);
  readonly routeId = signal("templates").asReadonly();
  readonly location = this.#location.asReadonly();
  readonly presented = signal(true).asReadonly();
  source: RoutePageSource | undefined;

  readonly connect = (source: RoutePageSource): void => {
    this.source = source;
  };

  constructor() {
    // A page keeps its last own address when another one opens.
    this.#router.subscribe((state) => {
      if (state.location.pathname.startsWith("/templates")) {
        this.#location.set(state.location);
      }
    });
  }
}

/** The outlet of the page, which follows the router of the application context. */
export const templatesRouteProviders = [
  TestRoutePage,
  { provide: ROUTE_PAGE, useExisting: TestRoutePage },
];

@Component({
  selector: "test-templates-explore",
  template: "",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ExploreHost {
  readonly #catalog = inject(CatalogHost);
  readonly explore = inject(TemplatesPageService).createExplore((entry) =>
    this.#catalog.catalog.openDetails(entry),
  );

  constructor() {
    this.#catalog.explore.set(this.explore);
  }
}

@Component({
  selector: "test-templates-catalog",
  imports: [ExploreHost],
  template: `
    @if (!catalog.detailShown()) {
      <test-templates-explore />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class CatalogHost {
  readonly catalog = inject(TemplatesPageService).createCatalog();
  readonly explore = signal<TemplatesExplore | null>(null);

  constructor() {
    inject(PageHost).shown.set(this);
  }
}

@Component({
  selector: "test-templates-page",
  imports: [CatalogHost],
  template: `
    @if (page.view() === "catalog") {
      <test-templates-catalog />
    }
  `,
  providers: [
    { provide: APPLICATION_CONTEXT, useFactory: () => mountedContext },
    ...templatesRouteProviders,
    TemplatesPageService,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class PageHost {
  readonly page = inject(TemplatesPageService);
  readonly route = inject(TestRoutePage);
  readonly shown = signal<CatalogHost | null>(null);
}

export type MountedTemplatesPage = {
  readonly page: TemplatesPageService;
  readonly status: () => string | undefined;
  readonly reload: () => void;
  /** Null while another view is shown. */
  readonly catalog: () => TemplatesCatalog | null;
  readonly explore: () => TemplatesExplore | null;
  readonly shelves: () => readonly TemplateShelf[];
  /** Names on the cards, shelf by shelf. */
  readonly names: () => string[];
  readonly fixture: ComponentFixture<unknown>;
  unmount(): void;
};

let mountedContext: ApplicationContext;

/** Shows the page with the component lifetimes of ui/src/pages/templates/page.tsx. */
export function mountTemplatesPage(context: ApplicationContext): MountedTemplatesPage {
  mountedContext = context;
  const fixture = TestBed.createComponent(PageHost);
  const { componentInstance: host } = fixture;
  fixture.autoDetectChanges();
  const catalogHost: Signal<CatalogHost | null> = computed(() =>
    host.page.view() === "catalog" ? host.shown() : null,
  );
  const explore = () => {
    const current = catalogHost();
    return current && !current.catalog.detailShown() ? current.explore() : null;
  };
  const shelves = () => {
    const state = explore()?.state();
    return state?.status === "ready" ? state.shelves : [];
  };
  return {
    page: host.page,
    status: () => host.route.source?.status().kind,
    reload: () => void host.route.source?.reload?.(),
    catalog: () => catalogHost()?.catalog ?? null,
    explore,
    shelves,
    names: () => shelves().flatMap((shelf) => shelf.entries.map((entry) => entry.displayName)),
    fixture,
    unmount: () => fixture.destroy(),
  };
}

/** Opens one release, or the catalog without `packageName`. */
export function openTemplates(options: TemplatesFixtureOptions = {}, packageName?: string) {
  const fixture = createTemplatesFixture({
    ...options,
    ...(packageName ? { pathname: pathForTemplateCatalogEntry(packageName, "") } : {}),
  });
  return { ...fixture, ...mountTemplatesPage(fixture.context) };
}

export function requestsOf(request: TemplatesFixture["request"], method: string) {
  return request.mock.calls.filter(([called]) => called === method);
}

export function stubImageDecode(decode: () => Promise<void>) {
  const stub = vi.fn(decode);
  HTMLImageElement.prototype.decode = stub;
  onTestFinished(() => {
    Reflect.deleteProperty(HTMLImageElement.prototype, "decode");
  });
  return stub;
}

/** Lets finished requests reach their owners. */
export function nextTurn(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve));
}

/** The gateway's final answer that no agent was created (ui/src/lib/agents/creation.test-support.ts). */
export function creationRejection(message: string): GatewayRequestError {
  const error = new GatewayRequestError({ code: "UNAVAILABLE", message });
  retainGatewayResponsePayload(error, undefined);
  return error;
}
