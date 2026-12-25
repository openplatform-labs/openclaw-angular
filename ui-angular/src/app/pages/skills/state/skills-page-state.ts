import { computed, DestroyRef, effect, inject, signal, untracked } from "@angular/core";
import type { SkillsCategoriesResult, SkillsSearchParams } from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import {
  hasOperatorAdminAccess,
  hasOperatorReadAccess,
  hasOperatorWriteAccess,
} from "@ui/app/operator-access.ts";
import { registerRouteSubtitlesEnglish } from "@ui/i18n/locales/en-route-subtitles.ts";
import { registerSkillsBrowserEnglish } from "@ui/i18n/locales/en-skills-browser.ts";
import { formatUiError, formatUiExternalText } from "@ui/lib/format-error.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { GatewayPageBinding } from "@ui/lib/gateway-page-binding.ts";
import { projectAgents, projectRuntimeConfig } from "@ui/lib/reactive/domain-capabilities.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { observeState } from "@ui/lib/reactive/observe-state.ts";
import { projectOwner } from "@ui/lib/reactive/projection.ts";
import { skillApiKeyReplaceable, storedSkillApiKeySource } from "@ui/lib/skills/api-key-source.ts";
import {
  closeClawHubDetail,
  createSkillsChangeReloader,
  installFromClawHub,
  installSkill,
  loadClawHubDetail,
  loadSkillCard,
  loadSkills,
  refreshSkills,
  retireSkillsReads,
  reconcileSkillsAgentId,
  saveSkillApiKey,
  setSkillsAgentId,
  updateSkillEdit,
  updateSkillEnabled,
  type ClawHubSkillDetail,
  type SkillsState,
} from "@ui/lib/skills/index.ts";
import { PluginIconOwner, pluginIconFetchContext } from "@ui/pages/plugins/plugin-icon-owner.ts";
import type { PluginsHubTab } from "@ui/pages/plugins/plugins-hub.ts";
import { createSkillsData } from "@ui/pages/skills/skills-page-state.ts";
import { createFixInChat } from "./fix-in-chat";
import type { SkillsRouteData, SkillsSurface } from "./route";
import { createSkillCategories } from "./skill-categories";
import type { SkillLibraryFactory, SkillsGateway } from "./skill-library";
import { createSkillPages, type SkillPageSnapshot, type SkillsScope } from "./skill-pages";
import { createSkillsDiscoveryRequest } from "./skills-discovery-request";
import { createSkillsMutationPresentation } from "./skills-mutation-presentation";

registerEnglishCatalog(registerSkillsBrowserEnglish);
registerEnglishCatalog(registerRouteSubtitlesEnglish);

export type SkillsStatusFilter = "all" | "ready" | "needs-setup" | "disabled" | "missing-files";
export type SkillCategory = SkillsCategoriesResult["categories"][number];

export type SkillsPresentation = {
  skillsFilter: string;
  skillsStatusFilter: SkillsStatusFilter;
  skillsDetailKey: string | null;
  clawhubSearchQuery: string;
  clawhubCategory: SkillCategory | null;
};

export type ClawHubDetailRead = {
  readonly pending: boolean;
  /** Null while pending, after a failure, and for a skill that the registry does not have. */
  readonly value: ClawHubSkillDetail | null;
  readonly error: string | null;
};

type Admission = { data: SkillsRouteData; surface: SkillsSurface };
type SearchScope = readonly [GatewayBrowserClient | null, boolean, number, SkillsSurface];
type PageSnapshot = {
  admission: Admission;
  search: SearchScope;
  query: string;
  skillPage: SkillPageSnapshot;
};

/** State and actions of the skills pages. All getters and functions that read are tracked. */
export function createSkillsPage(options: {
  context: ApplicationContext;
  createLibrary: SkillLibraryFactory;
}) {
  const { context } = options;
  // Registered first: the projections below end with the same lifetime.
  inject(DestroyRef).onDestroy(dispose);
  let active = true;
  const admission = signal<Admission | null>(null);
  const surface = computed<SkillsSurface>(() => admission()?.surface ?? "settings");
  let admittedSurface: SkillsSurface | undefined;
  let lastSearchScope: SearchScope | undefined;
  let routeDataInitialized = false;
  let pendingAgentRoute: SkillsRouteData | undefined;
  let accessSignature = "";
  const local = signal<SkillsPresentation>({
    skillsFilter: "",
    skillsStatusFilter: "all",
    skillsDetailKey: null,
    clawhubSearchQuery: "",
    clawhubCategory: null,
  });
  const setLocal = (patch: Partial<SkillsPresentation>) =>
    local.update((current) => ({ ...current, ...patch }));

  const skills = observeState<SkillsState>({
    ...createSkillsData(),
    get client() {
      return context.gateway.snapshot.client;
    },
    get connected() {
      return context.gateway.snapshot.phase === "connected";
    },
    get runtimeConfig() {
      return context.runtimeConfig;
    },
  });
  const data = skills.state;
  const runtimeConfig = projectRuntimeConfig(context.runtimeConfig);
  const applicationConfig = projectOwner(context.config, (owner) => owner);
  const agents = projectAgents(context.agents);
  const search = createSkillsDiscoveryRequest(data);

  const gatewayRevision = signal(0);
  const binding = new GatewayPageBinding(() => gatewayRevision.update((revision) => revision + 1), {
    getGateway: () => context.gateway,
    onIdentityChange: resetLoadedSkillState,
    onSnapshot: ({ snapshot }) => applyAccess(snapshot),
    invalidateRequests: invalidateSkillRequests,
    ensureInitialData: (change) => {
      const reconnect = change.becameConnected && !change.initial;
      if (reconnect) {
        void library.load(change.snapshot);
      }
      ensureInitialData();
      if (reconnect && routeDataInitialized && !pendingAgentRoute) {
        void loadSkills(data);
      }
    },
  });
  const gateway: SkillsGateway & { readonly epoch: number } = {
    get snapshot() {
      gatewayRevision();
      return binding.snapshot;
    },
    get epoch() {
      gatewayRevision();
      return binding.epoch;
    },
    capture: () => binding.capture(),
    isCurrent: (scope) => binding.isCurrent(scope),
  };
  const library = options.createLibrary(gateway, () => applicationConfig.read());

  const scope = computed<SkillsScope>(
    () => {
      const { skillsAgentId, skillsAgentRevision } = skills.read();
      gatewayRevision();
      return {
        client: binding.client,
        epoch: binding.epoch,
        agentId: skillsAgentId,
        agentRevision: skillsAgentRevision,
      };
    },
    {
      equal: (left, right) =>
        left.client === right.client &&
        left.epoch === right.epoch &&
        left.agentId === right.agentId &&
        left.agentRevision === right.agentRevision,
    },
  );
  const mutations = createSkillsMutationPresentation({
    state: data,
    readSkills: () => skills.read().skillsReport,
    scope,
    readEpoch: () => binding.epoch,
    active: () => active,
  });
  const categories = createSkillCategories({
    client: () =>
      surface() === "discovery" &&
      canCallGatewayMethod(gateway.snapshot, "skills.categories", "operator.read")
        ? scope().client
        : null,
    epoch: () => scope().epoch,
  });

  const detailReceipt = signal<{ scope: SkillsScope; ref: string } | null>(null);
  const clawhubDetail = computed<ClawHubDetailRead>(() => {
    const { clawhubDetailRef, clawhubDetail: value, clawhubDetailError: error } = skills.read();
    const receipt = detailReceipt();
    const pending =
      clawhubDetailRef !== null && receipt?.ref === clawhubDetailRef && receipt.scope === scope();
    return pending
      ? { pending, value: null, error: null }
      : { pending: false, value: error ? null : value, error };
  });
  const verdictsRead = computed(() => skills.read().clawhubVerdictsRead);
  const settledVerdicts = signal<SkillsState["clawhubVerdictsRead"]>(null);

  const clawhubIcons = new PluginIconOwner({
    kind: "catalog",
    getFetchContext: () => pluginIconFetchContext(context),
    isConnected: () => context.gateway.snapshot.phase === "connected",
    onUrlsChange: (urls) => {
      data.clawhubIconUrls = urls;
    },
  });
  const pages = createSkillPages({
    context,
    surface,
    scope,
    defaultAgentId: () => agents.read().agentsList?.defaultId,
    report: () => skills.read().skillsReport,
    openedKey: () => local().skillsDetailKey,
    setOpenedKey: (skillsDetailKey) => setLocal({ skillsDetailKey }),
    loadCard: (skillKey) => void loadSkillCard(data, skillKey),
    clawhubRef: () => skills.read().clawhubDetailRef,
    openClawHub: openClawHubDetail,
    closeClawHub: closeDetail,
  });

  function retirePresentation() {
    library.retire();
    mutations.retire();
  }

  function applyAccess(snapshot: ApplicationContext["gateway"]["snapshot"]) {
    if (snapshot.phase !== "connected" || !snapshot.hello) {
      return;
    }
    const auth = snapshot.hello.auth ?? null;
    const canRead = hasOperatorReadAccess(auth);
    const canWrite = hasOperatorWriteAccess(auth);
    const canAdmin = hasOperatorAdminAccess(auth);
    const nextSignature = [canRead, canWrite, canAdmin].join(":");
    if (accessSignature === nextSignature) {
      return;
    }
    accessSignature = nextSignature;
    binding.invalidate();
    invalidateSkillRequests();
    if (!canRead) {
      resetLoadedSkillState();
      return;
    }
    if (!canWrite) {
      library.reset();
    }
    if (!canAdmin) {
      data.skillEdits = {};
    }
  }

  function invalidateSkillRequests() {
    mutations.retire();
    library.invalidateRequests();
    retireSkillsReads(data);
    detailReceipt.set(null);
    data.skillsAgentRevision++;
    data.skillsLoading = false;
    data.skillOperation = null;
    search.reset();
    clawhubIcons.reconcileKeys(new Set(Object.keys(data.clawhubIconUrls)));
  }

  function resetLoadedSkillState() {
    mutations.retire();
    retireSkillsReads(data);
    detailReceipt.set(null);
    library.reset();
    search.reset();
    pages.reset();
    Object.assign(data, createSkillsData(), {
      skillsAgentRevision: data.skillsAgentRevision + 1,
    });
    clawhubIcons.reset();
  }

  function agentSelection() {
    return admittedSurface === "settings" ? context.settingsAgentSelection : context.agentSelection;
  }

  function reconcileAgentState() {
    if (pendingAgentRoute) {
      return;
    }
    const { agentsList } = context.agents.state;
    const previousAgentId = data.skillsAgentId;
    setSkillsAgentId(data, agentSelection().state.selectedId, retirePresentation);
    if (admittedSurface === "discovery" && agentsList) {
      reconcileSkillsAgentId(data, agentsList, retirePresentation);
    }
    if (previousAgentId !== data.skillsAgentId) {
      pages.reset();
      closeDetail();
    }
  }

  function syncSelection() {
    if (!admittedSurface) {
      return;
    }
    const previous = data.skillsAgentId;
    reconcileAgentState();
    if (routeDataInitialized && previous !== data.skillsAgentId) {
      ensureInitialData();
    }
  }

  const canReadSkills = () => hasOperatorReadAccess(context.gateway.snapshot.hello?.auth ?? null);

  function applyRouteData(route: SkillsRouteData) {
    pendingAgentRoute = undefined;
    routeDataInitialized = true;
    if (route.gateway !== context.gateway || route.agents !== context.agents) {
      return;
    }
    const selection = agentSelection();
    if (selection.intentRevision !== route.selectionIntentRevision) {
      reconcileAgentState();
      return;
    }
    if (route.gatewaySnapshot.phase !== "connected") {
      if (route.requestedAgentId) {
        pendingAgentRoute = route;
        setSkillsAgentId(data, null, retirePresentation);
      }
      return;
    }
    if (!binding.isRouteDataCurrent(route) || !canReadSkills()) {
      return;
    }
    const { selectedAgentId } = route;
    const { selectedId } = selection.state;
    setSkillsAgentId(data, selectedAgentId, retirePresentation);
    if (selectedAgentId && selectedId !== selectedAgentId) {
      selection.set(selectedAgentId);
    }
    reconcileAgentState();
    if (data.skillsAgentId !== selectedAgentId) {
      return;
    }
    retireSkillsReads(data);
    data.skillsLoading = false;
    data.skillsError = route.error;
    if (!route.error) {
      void loadSkills(data, route.reportRead ? { reportRead: route.reportRead } : {});
    }
  }

  function ensureInitialData() {
    if (!admittedSurface || !canReadSkills()) {
      return;
    }
    const { snapshot } = context.gateway;
    library.ensureLoaded(snapshot);
    if (!routeDataInitialized || snapshot.phase !== "connected" || !snapshot.client) {
      return;
    }
    const { agentsList, agentsLoading } = context.agents.state;
    if (!agentsList) {
      if (!agentsLoading) {
        void loadAgents();
      }
      return;
    }
    const route = pendingAgentRoute;
    pendingAgentRoute = undefined;
    const selection = agentSelection();
    if (
      route?.requestedAgentId &&
      route.gateway === context.gateway &&
      route.agents === context.agents &&
      route.selectionIntentRevision === selection.intentRevision &&
      agentsList.agents.some((agent) => agent.id === route.requestedAgentId) &&
      selection.state.selectedId !== route.requestedAgentId
    ) {
      setSkillsAgentId(data, route.requestedAgentId, retirePresentation);
      selection.set(route.requestedAgentId);
    }
    reconcileAgentState();
    if (!data.skillsReport && !data.skillsLoading && !data.skillsError) {
      void loadSkills(data);
    }
  }

  async function loadAgents() {
    await context.agents.ensureList();
    if (active) {
      reconcileAgentState();
    }
  }

  function syncSearch(next: SearchScope, query: string) {
    if (lastSearchScope?.every((value, index) => value === next[index])) {
      return;
    }
    lastSearchScope = next;
    setLocal({ clawhubCategory: null });
    if (!next[0] || !next[1]) {
      search.reset();
      return;
    }
    performSearch({ query });
  }

  function performSearch(params: SkillsSearchParams, debounce = false) {
    const { snapshot } = binding;
    if (
      snapshot?.phase !== "connected" ||
      !hasOperatorReadAccess(snapshot.hello?.auth ?? null) ||
      admittedSurface !== "discovery" ||
      !snapshot.client
    ) {
      search.reset();
      return;
    }
    search.run(snapshot.client, params, debounce);
  }

  const categoryParam = () => {
    const slug = local().clawhubCategory?.slug;
    return slug ? { category: slug } : {};
  };

  function searchAgain() {
    data.clawhubInstallMessage = null;
    performSearch({ query: local().clawhubSearchQuery, ...categoryParam() });
  }

  function loadMore() {
    const cursor = search.nextPage()?.cursor;
    if (cursor) {
      performSearch({ query: local().clawhubSearchQuery, ...categoryParam(), cursor });
    }
  }

  function openClawHubDetail(ref: string) {
    const completion = loadClawHubDetail(data, ref);
    const receipt = { scope: scope(), ref };
    detailReceipt.set(receipt);
    void completion.then(() =>
      detailReceipt.update((current) => (current === receipt ? null : current)),
    );
  }

  function closeDetail() {
    detailReceipt.set(null);
    closeClawHubDetail(data);
  }

  const fixInChat = createFixInChat({
    context,
    snapshot: () => gateway.snapshot,
    agentId: () => skills.read().skillsAgentId,
    active: () => active,
  });

  const canUpdate = () => canCallGatewayMethod(gateway.snapshot, "skills.update", "operator.admin");
  const canInstallSkills = () =>
    canCallGatewayMethod(gateway.snapshot, "skills.install", "operator.admin");
  const canInstall = () => {
    const { list, loading } = library.state;
    return (
      list !== null &&
      !loading &&
      (library.showWorkspace() ? canInstallSkills() : library.canWrite() && Boolean(list.profileId))
    );
  };
  const loading = computed(
    () => skills.read().skillsLoading || agents.read().agentsLoading || library.state.busy,
  );
  const error = computed(() => skills.read().skillsError ?? agents.read().agentsError);
  const controlsLocked = computed(
    () => mutations.saving() || loading() || skills.read().skillOperation !== null,
  );

  function synchronize(current: PageSnapshot, previous: PageSnapshot | undefined) {
    const { data: route, surface: nextSurface } = current.admission;
    const routeChanged = route !== previous?.admission.data;
    if (routeChanged || nextSurface !== previous?.admission.surface) {
      if (previous && nextSurface !== previous.admission.surface) {
        retirePresentation();
      }
      admittedSurface = nextSurface;
      if (routeChanged) {
        applyRouteData(route);
      }
      syncSelection();
      ensureInitialData();
    }
    pages.synchronizeReads(current.skillPage, previous?.skillPage);
    syncSearch(current.search, current.query);
  }

  let previousSnapshot: PageSnapshot | undefined;
  effect(() => {
    const admitted = admission();
    if (!admitted) {
      return;
    }
    const { client, epoch } = scope();
    const current: PageSnapshot = {
      admission: admitted,
      search: [client, gateway.snapshot?.phase === "connected", epoch, admitted.surface],
      query: local().clawhubSearchQuery,
      skillPage: pages.readSnapshot(),
    };
    const previous = previousSnapshot;
    previousSnapshot = current;
    untracked(() => synchronize(current, previous));
  });

  const searchResults = computed(() => skills.read().clawhubSearchResults);
  const shownDetail = computed(() => skills.read().clawhubDetail);
  effect(() => {
    const results = searchResults();
    const detail = shownDetail();
    untracked(() =>
      clawhubIcons.syncCatalog(
        [],
        [
          ...(results ?? []).map((result) => result.icon),
          detail?.skill?.icon,
          detail?.owner?.image,
        ].flatMap((url) => (url ? [url] : [])),
      ),
    );
  });

  effect(() => {
    const read = verdictsRead();
    void read?.completion.then(() => {
      if (untracked(verdictsRead) === read) {
        settledVerdicts.set(read);
      }
    });
  });

  const stops: (() => void)[] = [];
  if (context.lifecycleAbortSignal) {
    stops.push(listen(context.lifecycleAbortSignal, "abort", retirePresentation, { once: true }));
  }
  let location = context.router.getState().location;
  stops.push(
    context.router.subscribe((state) => {
      if (state.location !== location) {
        if (state.location.pathname !== location.pathname) {
          retirePresentation();
        }
        location = state.location;
        pages.setLocation(location);
      }
    }),
    agents.subscribe(() => {
      reconcileAgentState();
      ensureInitialData();
    }),
    ...Array.from(new Set([context.settingsAgentSelection, context.agentSelection]), (selection) =>
      selection.subscribe(() => {
        if (selection === agentSelection()) {
          syncSelection();
        }
      }),
    ),
  );
  const changes = createSkillsChangeReloader(data);
  stops.push(
    context.gateway.subscribeEvents(changes.onEvent),
    skills.subscribe(changes.onStateChange),
  );
  binding.connect();

  function dispose() {
    active = false;
    retirePresentation();
    retireSkillsReads(data);
    stops.forEach((stop) => stop());
    search.reset();
    data.skillEdits = {};
    skills.dispose();
    clawhubIcons.reset();
    binding.dispose();
  }

  /** Saves the drafted key, unless the configuration holds a reference or environment name. */
  async function saveApiKey(skillKey: string) {
    if (!canUpdate()) {
      return;
    }
    const { skillsAgentRevision } = data;
    const previousMessage = data.skillMessages[skillKey];
    await mutations.run(() =>
      saveSkillApiKey(
        data,
        skillKey,
        () => skillApiKeyReplaceable(context.runtimeConfig.state.configSnapshot, skillKey),
        canUpdate,
      ),
    );
    const message = data.skillMessages[skillKey];
    if (
      message !== previousMessage &&
      message?.kind === "success" &&
      data.skillsAgentRevision === skillsAgentRevision
    ) {
      const { [skillKey]: _saved, ...edits } = data.skillEdits;
      data.skillEdits = edits;
    }
  }

  return {
    /** Shows new route data. The first call opens the page. */
    setRoute(this: void, route: SkillsRouteData, nextSurface: SkillsSurface): void {
      admission.set({ data: route, surface: nextSurface });
    },
    /** False until the first route data arrived. */
    ready: computed(() => admission() !== null),
    surface,
    state: computed(() => ({ ...skills.read(), ...local() })),
    loading,
    error,
    library,

    inventory: {
      /** Installed skills, with a running change already applied. */
      skills: mutations.rows,
      /** The page shows an earlier inventory, or none, until this ends. */
      pending: computed(() => skills.read().skillsLoading),
      error: computed(() => (skills.read().skillsLoading ? null : error())),
      shown: () => library.showWorkspace(),
      /** This person may see the workspace's skills beside the library. */
      workspaceVisible: () => library.state.list?.canManageWorkspace === true,
      workspaceVisibilityPending: () => library.state.list === null && library.state.loading,
      setFilter: (skillsFilter: string) => setLocal({ skillsFilter }),
      setStatusFilter: (skillsStatusFilter: SkillsStatusFilter) => setLocal({ skillsStatusFilter }),
      refreshDisabled: () => controlsLocked() || !skills.read().connected,
      async refresh(this: void): Promise<void> {
        await Promise.all([refreshSkills(data, loadAgents), library.load()]);
      },
    },
    /** Undefined until the library answered. */
    libraryEntries: () => (library.state.list ? library.entries() : undefined),
    openLibraryEntry: (skillId: string) => void library.open(skillId),

    canUpdate,
    updateBlockedReason: () =>
      canUpdate()
        ? null
        : t(skills.read().connected ? "skillsPage.updateRequiresAdmin" : "skillsPage.disconnected"),
    /** Installs and imports from ClawHub: into the workspace, or into the personal library. */
    canInstall,
    controlsLocked,
    installLocked: () => controlsLocked() || !canInstall(),
    saving: mutations.saving,
    savingSkillKey: () => mutations.toggle()?.skillKey ?? null,
    toggleDisabled: () => {
      const { skillsLoading, skillOperation } = skills.read();
      return (
        agents.read().agentsLoading ||
        library.state.busy ||
        ((skillsLoading || skillOperation !== null) &&
          skillOperation !== mutations.toggle()?.operation)
      );
    },
    async toggle(this: void, skillKey: string, enabled: boolean): Promise<void> {
      if (canUpdate()) {
        await mutations.run(() => updateSkillEnabled(data, skillKey, enabled, canUpdate), {
          skillKey,
          enabled,
        });
      }
    },
    async install(this: void, skillKey: string, name: string, installId: string): Promise<void> {
      if (canInstallSkills()) {
        await mutations.run(() => installSkill(data, skillKey, name, installId));
      }
    },

    /** The API key of a skill. A stored key is never read; only its kind of source is known. */
    apiKey: {
      field(this: void, skillKey: string) {
        const { state } = runtimeConfig.read();
        const source = storedSkillApiKeySource(state.configSnapshot, skillKey);
        const locked = skillApiKeyReplaceable(state.configSnapshot, skillKey) !== true;
        const disabled = controlsLocked() || !canUpdate() || locked;
        const value = skills.read().skillEdits[skillKey] ?? "";
        return {
          /** The draft. Not the stored key. */
          value,
          /** Undefined until the configuration was read, null without a key. */
          source,
          disabled,
          canSave: !disabled && value.trim() !== "",
          /** Without credentials. */
          loadError: source === undefined ? formatUiExternalText(state.lastError) || null : null,
        };
      },
      retryLoad: () => void context.runtimeConfig.refreshDisplay(),
      edit(this: void, skillKey: string, value: string): void {
        if (canUpdate()) {
          updateSkillEdit(data, skillKey, value);
        }
      },
      save: saveApiKey,
    },

    /** Security verdicts of the installed skills are being read again. */
    verdictsPending: computed(() => {
      const read = verdictsRead();
      return read !== null && settledVerdicts() !== read;
    }),
    retryCard: (skillKey: string) => void loadSkillCard(data, skillKey),
    fixInChat,

    discovery: {
      read: search.read,
      nextPage: search.nextPage,
      categories: categories.directory,
      retryCategories: categories.retry,
      changeQuery(this: void, clawhubSearchQuery: string): void {
        setLocal({ clawhubSearchQuery });
        data.clawhubInstallMessage = null;
        performSearch(
          { query: clawhubSearchQuery, ...categoryParam() },
          Boolean(clawhubSearchQuery.trim()),
        );
      },
      submitQuery: search.submit,
      selectCategory(this: void, clawhubCategory: SkillCategory | null): void {
        if (local().clawhubCategory?.slug === clawhubCategory?.slug) {
          return;
        }
        setLocal({ clawhubCategory });
        searchAgain();
      },
      /** Repeats what failed: the next page, or the search. */
      retry: () => (search.nextPage() ? loadMore() : searchAgain()),
      loadMore,
      detail: clawhubDetail,
      async install(this: void, ref: string, version?: string): Promise<void> {
        if (!canInstall()) {
          return;
        }
        if (library.showWorkspace()) {
          await mutations.run(() => installFromClawHub(data, ref, version));
          return;
        }
        library.edit((draft) => {
          draft.importSource = { slug: ref, ...(version ? { version } : {}) };
          draft.importSlug = "";
        });
        library.setImportOpen(true);
      },
    },

    pages: {
      /** The skill whose page is open instead of the list. */
      open: pages.page,
      /** Its entry. `pending` until an inventory says whether the skill is installed. */
      installed: computed(() => {
        const skillKey = local().skillsDetailKey;
        return skillKey === null
          ? null
          : {
              skillKey,
              skill: mutations.rows().find((skill) => skill.skillKey === skillKey) ?? null,
              pending: !skills.read().skillsReport && !error(),
            };
      }),
      listHref: pages.listHref,
      installedHref: pages.installedHref,
      clawHubHref: pages.clawHubHref,
      openInstalled: pages.openInstalled,
      openClawHub: pages.openClawHub,
      close: pages.close,
      openSettings: () => pages.navigateList("skill-settings"),
      openDiscovery: () => pages.navigateList("skills"),
      openWorkshop: () => context.navigate("skill-workshop"),
      openHubTab: (tab: PluginsHubTab) => context.navigate(tab),
    },
  };
}

export type SkillsPageModel = ReturnType<typeof createSkillsPage>;
