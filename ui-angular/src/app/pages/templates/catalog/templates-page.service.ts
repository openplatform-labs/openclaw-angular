import {
  computed,
  effect,
  inject,
  Injectable,
  linkedSignal,
  signal,
  untracked,
} from "@angular/core";
import {
  INTERNAL_TEMPLATES_PATH_PARAM,
  pathForRoute,
  restoreBridgedRouteLocation,
  templateCatalogPackageNameFromPath,
} from "@ui/app-route-paths.ts";
import { registerTemplatesEnglish } from "@ui/i18n/locales/en-templates.ts";
import { projectRuntimeConfig } from "@ui/lib/reactive/domain-capabilities.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { pluginsHubTabsShown, type PluginsHubTab } from "@ui/pages/plugins/plugins-hub.ts";
import { isTemplatesAvailable } from "@ui/pages/templates/availability.ts";
import { templateCreatorFlow } from "@ui/pages/templates/creator-flow.ts";
import type { TemplateCatalogEntry } from "@ui/pages/agents-home/templates-catalog-client.ts";
import { templateDraftTargetFromSearch } from "@ui/pages/templates/draft-navigation.ts";
import { createGatewayPage } from "../../../core/adapters/gateway-page";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { ROUTE_PAGE, type RoutePageStatus } from "../../../shell/outlet/route-page";
import {
  createTemplatesCatalog,
  type TemplatesCatalog,
  type TemplateTarget,
} from "./templates-catalog";
import {
  createTemplatesExplore,
  type TemplateOverviewHandoff,
  type TemplatesExplore,
  type TemplatesExploreSelection,
} from "./templates-explore";

registerEnglishCatalog(registerTemplatesEnglish);

const NO_SELECTION: TemplatesExploreSelection = { query: "", category: "" };

export type TemplatesPageView =
  | "loading"
  /** Templates is switched off in the gateway's configuration. */
  | "disabled"
  /** A link to a template draft is opening its chat. */
  | "opening-draft"
  | "catalog";

function visitStatus(available: boolean | null): RoutePageStatus {
  return { kind: available === null ? "pending" : available ? "ready" : "not-found" };
}

/** The "templates" page: the catalog, one template, or the start of a template draft. */
@Injectable()
export class TemplatesPageService {
  readonly #context = inject(APPLICATION_CONTEXT);
  readonly #page = inject(ROUTE_PAGE);
  readonly #config = projectRuntimeConfig(this.#context.runtimeConfig);
  readonly #location = computed(() =>
    restoreBridgedRouteLocation(this.#page.location(), INTERNAL_TEMPLATES_PATH_PARAM),
  );
  readonly #available = computed(() => isTemplatesAvailable(this.#config.read().state));
  readonly #visit = linkedSignal<string, RoutePageStatus>({
    source: () => `${this.#location().pathname}${this.#location().search}`,
    computation: () => untracked(() => visitStatus(this.#available())),
  });
  readonly #selection = signal(NO_SELECTION);
  readonly #gateway = createGatewayPage({
    gateway: () => this.#context.gateway,
    onIdentityChange: () => this.#selection.set(NO_SELECTION),
  });
  readonly #search = computed(() => this.#location().search);
  readonly #draft = computed(() => templateDraftTargetFromSearch(this.#search()));
  /** Waits for a connection, because the draft belongs to the connected gateway. */
  readonly #openingDraft = computed(() => (this.#gateway.client() ? this.#draft() : null));
  readonly #overviewReturn = computed<TemplateOverviewHandoff | null>(() =>
    this.#available() ? {} : null,
  );

  readonly view = computed<TemplatesPageView>(() => {
    const available = this.#available();
    if (this.#visit().kind === "pending" || available === null) {
      return "loading";
    }
    return !available ? "disabled" : this.#openingDraft() ? "opening-draft" : "catalog";
  });
  /** The template in the address. Null: the catalog. */
  readonly target = computed<TemplateTarget | null>(
    () => {
      const { pathname, search } = this.#location();
      const packageName = templateCatalogPackageNameFromPath(pathname, this.#context.basePath);
      const version = new URLSearchParams(search).get("version");
      return packageName ? { packageName, ...(version ? { version } : {}) } : null;
    },
    {
      equal: (left, right) =>
        left?.packageName === right?.packageName && left?.version === right?.version,
    },
  );
  /** Shown only inside the native apps, which have no plugin navigation of their own. */
  readonly hubTabs = computed<readonly PluginsHubTab[]>(() =>
    pluginsHubTabsShown()
      ? [
          "plugins",
          "skills",
          "skill-workshop",
          ...(this.#available() ? ["templates" as const] : []),
        ]
      : [],
  );

  constructor() {
    this.#page.connect({
      status: this.#visit.asReadonly(),
      reload: () => this.#visit.set({ kind: "pending" }),
    });
    effect(() => {
      const visit = this.#visit();
      if (visit.kind === "pending") {
        untracked(() => this.#load(visit));
      }
    });
    effect(() => {
      const draft = this.view() === "opening-draft" ? this.#openingDraft() : null;
      if (!draft) {
        return;
      }
      untracked(() => {
        const flow = templateCreatorFlow(this.#context);
        if (draft.draftId) {
          flow.open(draft.agentId, draft.draftId);
        } else {
          void flow.start(draft.agentId);
        }
      });
    });
  }

  selectHubTab(tab: PluginsHubTab): void {
    if (tab !== "templates") {
      this.#context.navigate(tab);
    }
  }

  /** Call it while `view()` is "catalog", in the injection context of the component that shows it. */
  createCatalog(): TemplatesCatalog {
    return createTemplatesCatalog({
      context: this.#context,
      target: this.target,
      onClose: () =>
        this.#context.navigate("templates", {
          pathname: pathForRoute("templates", this.#context.basePath),
        }),
    });
  }

  /**
   * Call it while the catalog's `detailShown()` is false, in the context of that component.
   * `onSelect` is openDetails() of the catalog.
   */
  createExplore(onSelect: (entry: TemplateCatalogEntry) => void): TemplatesExplore {
    return createTemplatesExplore({
      context: this.#context,
      selection: this.#selection,
      onSelectionChange: (change) =>
        this.#selection.update((current) => ({ ...current, ...change })),
      onSelect,
      overviewReturn: this.#overviewReturn,
    });
  }

  #load(visit: RoutePageStatus): void {
    const settle = (status: RoutePageStatus) => {
      if (untracked(this.#visit) === visit) {
        this.#visit.set(status);
      }
    };
    void this.#context.runtimeConfig.ensureDisplayLoaded().then(
      // Without a configuration the page keeps waiting for one.
      () => settle(visitStatus(untracked(this.#available) ?? true)),
      (error: unknown) => settle({ kind: "error", error }),
    );
  }
}
