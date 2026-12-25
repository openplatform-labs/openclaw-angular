import { computed, signal } from "@angular/core";
import { splitTrailingAuthProfile } from "@openclaw-src/agents/model-ref-profile.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { modelCatalogRef, type ModelProviderCard } from "@ui/pages/model-providers/data.ts";
import { buildLoginProviders } from "./login-providers";
import { createModelProviders } from "./model-providers-controller";

export type FirstRunState = { unresolved: boolean; detected: boolean };

/**
 * The model providers page for one mode. First run signs in for the agent used in chats, the
 * settings page for the agent selected in settings.
 */
export function createModelProvidersPageState(
  context: ApplicationContext,
  options: { firstRun?: boolean } = {},
) {
  const firstRun = options.firstRun === true;
  const pageContext: ApplicationContext = firstRun
    ? Object.create(context, { settingsAgentSelection: { value: context.agentSelection } })
    : context;
  const controller = createModelProviders(pageContext);
  const { installedAgents, login, mutations, discovery } = controller;
  const current = computed(() => controller.viewProps(), { equal: () => false });
  const firstRunDiscoveryOpen = signal(false);
  const firstRunState = signal<FirstRunState>({ unresolved: false, detected: false });

  let initialLoadComplete = false;
  const providerDetailsReady = computed(() => {
    const { connected, loading } = current().props;
    if (connected && !loading && installedAgents.initialized) {
      initialLoadComplete = true;
    }
    return initialLoadComplete || !connected;
  });
  let setupPlacement: boolean | undefined;
  /** Decided once, when the first results are in, so the setup block does not jump. */
  const setupResultsBelow = computed(() => {
    if (setupPlacement === undefined && providerDetailsReady() && !current().props.loading) {
      setupPlacement = !firstRunState().detected;
    }
    return setupPlacement === true;
  });

  /** An installed agent reports its own catalog failure, so the page does not repeat it. */
  const agentFailuresOnly = computed(() => {
    const failures = current().cards.filter((card) => card.catalogStatus === "unavailable");
    return failures.length > 0 && failures.every((card) => installedAgents.owns(card.id));
  });
  const catalogProviders = computed(() =>
    buildLoginProviders({ authStatus: mutations.authStatus(), allowQuickApiKey: true }),
  );
  const connectableProviders = computed(
    () => new Set(catalogProviders().flatMap((group) => group.authProviders)),
  );
  const agentModel = computed(() => {
    const view = current().props;
    const model = view.agentModelRef ? splitTrailingAuthProfile(view.agentModelRef).model : "";
    if (!model || model === splitTrailingAuthProfile(view.defaultModels.primary).model) {
      return undefined;
    }
    const name = view.configuredModels.find((entry) => modelCatalogRef(entry) === model)?.name;
    return t("modelProviders.defaults.agentModel", {
      agent: view.credentialAgentLabel,
      model: name ?? model,
    });
  });

  const view = computed(
    () => {
      const { props, installedAgentsAvailable, loginMessage, discovery: discoveryData } = current();
      const failuresOnly = agentFailuresOnly();
      return {
        ...props,
        firstRun,
        defaultsSaving: mutations.defaultsSaving(),
        defaultsSavingField: mutations.defaultsSavingField(),
        defaultsSaved: mutations.defaultsSaved(),
        logoutSaving: mutations.logoutSaving(),
        providerDetailsReady: providerDetailsReady(),
        installedAgentsAvailable,
        loginMessage,
        discovery: discoveryData,
        agentModel: agentModel(),
        catalogReceipt: failuresOnly ? undefined : props.catalogReceipt,
        catalogDiscoveryError: failuresOnly ? null : props.catalogDiscoveryError,
        catalogProviders: catalogProviders(),
        discoverDisabled:
          !props.canMutate ||
          discovery.busy ||
          firstRunDiscoveryOpen() ||
          props.loginBusy ||
          props.addProviderOpen,
      };
    },
    { equal: () => false },
  );

  return {
    view,
    setRoute: controller.setRoute,
    login,
    discovery,
    installedAgents,
    modelPull: controller.modelPull,
    setup: {
      discoveryOpen: firstRunDiscoveryOpen.asReadonly(),
      state: firstRunState.asReadonly(),
      resultsBelow: setupResultsBelow,
      report: (state: FirstRunState) => firstRunState.set(state),
      close(): void {
        firstRunDiscoveryOpen.set(false);
        current().props.onRefresh();
      },
    },
    canConnect(card: ModelProviderCard): boolean {
      const providers = connectableProviders();
      return providers.has(card.id) || card.credentialProviderIds.some((id) => providers.has(id));
    },
    connectCatalogProvider(providerId: string): void {
      const group = catalogProviders().find((entry) => entry.id === providerId);
      if (
        group &&
        current().props.canMutate &&
        !login.busy &&
        !firstRunState().unresolved &&
        !login.enter(group)
      ) {
        void login.open(group.authProviders, { select: group.id });
      }
    },
    discover(): void {
      if (firstRun) {
        firstRunDiscoveryOpen.set(true);
      } else {
        current().props.onDiscover();
      }
    },
  };
}

export type ModelProvidersPageState = ReturnType<typeof createModelProvidersPageState>;
