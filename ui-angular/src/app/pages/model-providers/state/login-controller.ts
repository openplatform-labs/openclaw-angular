import { afterNextRender, computed, DestroyRef, inject, Injector, signal } from "@angular/core";
import type { ModelAuthStatusResult, ModelCatalogEntry } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { createWizardLogin } from "./wizard-login";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { currentConfigObject } from "@ui/lib/config/config-state-model.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { invalidateModelAuthStatusRequests } from "@ui/lib/model-auth-request-state.ts";
import { canonicalModelAuthProviderId, loadModelAuthStatus } from "@ui/lib/model-auth.ts";
import { ModelCatalogReader } from "@ui/lib/model-catalog-reader.ts";
import { readAgentModelCatalog } from "@ui/lib/model-catalog-store.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { projectSource } from "@ui/lib/reactive/projection.ts";
import type { ModelSetupWizardCompletion } from "@ui/pages/model-setup/wizard-runner.ts";
import type { ModelProviderRowMessage } from "@ui/pages/model-providers/config-mutation.ts";
import type { ModelProviderCard } from "@ui/pages/model-providers/data.ts";
import {
  createProviderModelSelection,
  verifiedStarterModel,
} from "@ui/pages/model-providers/login-completion-models.ts";
import { createLoginSavingPresentation } from "./login-presentation";
import {
  buildLoginProviders,
  directEntry,
  filterLoginProviders,
  providerAccounts,
  resolveLoginSelection,
  type LoginChoice,
  type LoginProvider,
} from "./login-providers";
import { createLoginSignIn } from "@ui/pages/model-providers/login-sign-in.ts";
import { createModelProviderStartChat } from "@ui/pages/model-providers/login-start-chat.ts";
registerEnglishCatalog(registerSettingsEnglish);

/** The accounts and sign-in choices behind the open picker. */
type PickerInventory = {
  loading: boolean;
  authStatus?: ModelAuthStatusResult | null;
  error?: string;
};

export function createModelProviderLogin(options: {
  getScope: () => {
    context: ApplicationContext;
    agentId: string | null;
    connectionEpoch: number;
    firstRun: boolean;
    authStatus?: ModelAuthStatusResult | null;
  };
  canStart: () => boolean;
  canContinue: () => boolean;
  refresh: (providerId?: string) => Promise<unknown>;
  onDiscover?: () => void;
  onApiKey?: (provider: string) => void;
}) {
  const injector = inject(Injector);
  let publish: (() => void) | undefined;
  const notify = () => publish?.();
  const query = signal("");
  const providerSelection = signal("");
  const inventory = signal<PickerInventory>({ loading: false });
  let currentPicker: {
    providers?: string[];
    pluginId?: string;
    signInAs?: string;
    allowSetup: boolean;
    isCurrent: () => boolean;
  } | null = null;
  let inventoryRequest:
    | {
        controller: AbortController;
        result: ReturnType<typeof Promise.withResolvers<ModelAuthStatusResult | null>>;
      }
    | undefined;
  let searchInput: Pick<HTMLElement, "focus"> | undefined;
  let methodChoices: HTMLElement | undefined;
  let apiKeyChoice: HTMLElement | undefined;
  let focusPicker: "search" | "method" | null = null;
  let generation = 0;
  let disposed = false;
  let mutationActive = false;
  let presentationReady: (() => void) | undefined;
  let refreshWarning: string | null = null;
  let message: ModelProviderRowMessage | undefined;
  let completionModel: ModelCatalogEntry | undefined;
  let verifiedModelRef: string | undefined;

  const wizard = createWizardLogin({
    getClient: () => options.getScope().context.gateway.snapshot.client,
    getAgentId: () => options.getScope().agentId,
    onClose: () => reset(),
    onPresentationChange: () => presentationReady?.(),
    onAnswer: (value, includeValue) => void run(() => runner.answer(value, includeValue)),
    onBackgroundCompletion: (completion) => run(() => Promise.resolve(completion), true),
    onStart: (method, intent) => signIn.onStart(method, intent),
    requestFailedMessage: () => t("modelProviders.requestFailed"),
    sessionExpiredMessage: () => t("modelProviders.login.sessionExpired"),
    recovery: {
      onRetry: () => signIn.restart(),
      onOpenSettings: () => {
        reset();
        options.getScope().context.navigate("connection");
      },
    },
  });
  const runner = wizard.runner;
  const signIn = createLoginSignIn(options, {
    runner,
    run,
    reset,
    synchronizePresentation: () => presentation.synchronize(),
    allowSetup: () => !selection().modelRef,
    loginProviders,
  });
  const modelSelection = createProviderModelSelection({
    canChoose: () => !chat.busy && runner.state.phase === "done" && options.canContinue(),
    getModel: () => completionModel,
    setModel: (model) => (completionModel = model),
    notify,
  });
  const completionCatalog = new ModelCatalogReader(notify, {
    onResult: (catalog) =>
      modelSelection.updateCatalog(
        catalog.models,
        signIn.authProviderId,
        signIn.mode === "activate",
        verifiedModelRef,
      ),
  });
  const view = projectSource(null, {
    read: () => null,
    subscribe: (_, listener) => {
      publish = listener;
      return () => (publish = undefined);
    },
    equality: "revision",
  });

  const presentation = createLoginSavingPresentation({
    getScope: options.getScope,
    notify,
  });
  const chat = createModelProviderStartChat({
    getScope: options.getScope,
    getGeneration: () => generation,
    getModel: () => completionModel,
    canStart: options.canContinue,
    onCreated: reset,
    onError: (error) => {
      refreshWarning = error;
      notify();
    },
    notify,
  });

  function busy(): boolean {
    view.read();
    wizard.state();
    return (
      currentPicker !== null || mutationActive || wizard.cancelling || runner.state.phase !== "idle"
    );
  }

  function selection() {
    const { context, agentId, authStatus } = options.getScope();
    return resolveLoginSelection(
      currentConfigObject(context.runtimeConfig.state),
      agentId,
      authStatus,
    );
  }

  function recoveryView() {
    view.read();
    const missing = selection().missing;
    const providers = options
      .getScope()
      .authStatus?.providerCapabilities?.filter(
        (capability) => canonicalModelAuthProviderId(capability.provider) === missing?.provider,
      )
      .map((capability) => capability.provider);
    return missing
      ? {
          model: missing.model,
          disabled: !options.canStart() || busy(),
          onChoose: () => void open(providers),
        }
      : null;
  }

  async function activateSavedProfile(profileId: string, modelRef: string): Promise<void> {
    const previousModel = selection().modelRef;
    if (!options.canStart() || mutationActive || selection().missing?.model !== modelRef) {
      return;
    }
    currentPicker = null;
    signIn.mode = "activate";
    message = undefined;
    refreshWarning = null;
    const kind = `saved-auth:${encodeURIComponent(profileId)}` as const;
    await run(() => {
      if (selection().modelRef !== previousModel) {
        throw new Error(t("modelProviders.login.selectionChanged"));
      }
      return runner.activate({ kind, modelRef }, profileId);
    });
  }

  function loginProviders(
    providers?: string[],
    authStatus = options.getScope().authStatus,
    filter?: { pluginId?: string; signInAs?: string },
  ) {
    return buildLoginProviders({
      providers,
      pluginId: filter?.pluginId,
      oauthOnly: filter?.signInAs !== undefined,
      authStatus,
      allowQuickApiKey: Boolean(options.onApiKey),
    });
  }

  async function open(
    providers?: string[],
    { pluginId, select, signInAs }: { pluginId?: string; select?: string; signInAs?: string } = {},
  ): Promise<void> {
    if (!options.canStart() || busy()) {
      return;
    }
    const scope = options.getScope();
    const { client } = scope.context.gateway.snapshot;
    if (!client || !scope.agentId) {
      return;
    }
    const allowSetup = signInAs === undefined && !pluginId && !selection().modelRef;
    const currentGeneration = ++generation;
    const request = {
      controller: new AbortController(),
      result: Promise.withResolvers<ModelAuthStatusResult | null>(),
    };
    inventoryRequest = request;
    const isCurrent = () => {
      const current = options.getScope();
      return (
        currentGeneration === generation &&
        current.context.gateway.snapshot.client === client &&
        current.agentId === scope.agentId &&
        options.canContinue()
      );
    };
    const picker = {
      providers,
      pluginId,
      signInAs,
      isCurrent,
      allowSetup,
    };
    const reading: PickerInventory = scope.authStatus
      ? { loading: false, authStatus: scope.authStatus }
      : { loading: true };
    inventory.set(reading);
    const settleInventory = (settled: Omit<PickerInventory, "loading">) => {
      if (inventory() === reading && reading.loading) {
        inventory.set({ ...settled, loading: false });
      }
    };
    void request.result.promise.then(
      (authStatus) => settleInventory({ authStatus }),
      (error: unknown) =>
        settleInventory({ error: formatUiError(error, t("modelProviders.requestFailed")) }),
    );
    query.set("");
    providerSelection.set("");
    currentPicker = picker;
    focusPicker = null;
    message = undefined;
    notify();
    try {
      const authStatus =
        scope.authStatus ??
        (await loadModelAuthStatus(client, {
          agentId: scope.agentId,
          signal: request.controller.signal,
        }));
      if (inventoryRequest === request && isCurrent()) {
        const available = loginProviders(providers, authStatus, picker);
        const only =
          (providers || pluginId) && available.length === 1 ? available[0]?.id : undefined;
        const provider = available.find((group) => group.id === (select ?? only));
        providerSelection.set(provider?.id ?? "");
        if (!scope.authStatus) {
          focusPicker = provider ? "method" : "search";
        }
        request.result.resolve(authStatus);
      }
    } catch (error) {
      if (inventoryRequest === request && isCurrent()) {
        request.result.reject(error);
      }
    } finally {
      if (inventoryRequest === request && currentGeneration === generation) {
        inventoryRequest = undefined;
        if (!isCurrent()) {
          currentPicker = null;
          request.result.resolve(null);
        }
        notify();
        focusAfterRender();
      }
    }
  }

  function invalidateInventory(): void {
    inventoryRequest?.controller.abort();
    inventoryRequest?.result.reject(new Error(t("modelProviders.requestFailed")));
    inventoryRequest = undefined;
  }

  function reset(): void {
    presentation.reset();
    generation += 1;
    chat.reset();
    inventoryRequest?.controller.abort();
    inventoryRequest?.result.resolve(null);
    inventoryRequest = undefined;
    currentPicker = null;
    focusPicker = null;
    searchInput = undefined;
    methodChoices = undefined;
    apiKeyChoice = undefined;
    mutationActive = false;
    presentationReady = undefined;
    refreshWarning = null;
    message = undefined;
    modelSelection.clear();
    completionModel = undefined;
    verifiedModelRef = undefined;
    completionCatalog.clear();
    wizard.reset();
    signIn.forget();
    notify();
  }

  function focusPickerTarget() {
    if (focusPicker && currentPicker) {
      const choice = methodChoices?.firstElementChild ?? apiKeyChoice;
      const method = choice instanceof HTMLElement ? choice : undefined;
      const target = focusPicker === "search" ? searchInput : method;
      if (target) {
        focusPicker = null;
        target.focus({ preventScroll: true });
      }
    }
  }
  function focusAfterRender() {
    if (!disposed) {
      afterNextRender(focusPickerTarget, { injector });
    }
  }

  const stopConfig = options.getScope().context.runtimeConfig.subscribe(signIn.synchronize);
  inject(DestroyRef).onDestroy(() => {
    disposed = true;
    stopConfig();
    presentation.dispose();
    publish = undefined;
    generation += 1;
    chat.reset();
    inventoryRequest?.controller.abort();
    inventoryRequest?.result.resolve(null);
    completionCatalog.clear();
  });

  function doneAction() {
    view.read();
    return (
      modelSelection.action() ??
      (completionModel
        ? {
            label: t("modelProviders.login.startChat", { model: completionModel.name }),
            disabled: presentation.chatSaving() || chat.busy,
            onClick: () => void startChat(),
          }
        : undefined)
    );
  }

  function pickerView(authStatus?: ModelAuthStatusResult | null) {
    view.read();
    const picker = currentPicker;
    if (!picker || wizard.state().phase !== "idle") {
      return null;
    }
    const canSelect = () => currentPicker === picker && Boolean(authStatus) && picker.isCurrent();
    const groups = authStatus ? loginProviders(picker.providers, authStatus, picker) : [];
    const provider = groups.find((group) => group.id === providerSelection());
    const accounts =
      provider && picker.signInAs === undefined ? providerAccounts(provider, authStatus) : [];
    const docsUrl =
      provider?.choices.find((choice) => choice.docsUrl)?.docsUrl ??
      "https://docs.openclaw.ai/concepts/model-providers";
    const missing = selection().missing;
    const recovery =
      missing && accounts.some((card) => card.id === missing.provider) ? missing : null;
    const matches = filterLoginProviders(groups, query());

    return {
      unavailable: authStatus?.unavailable,
      query: query(),
      provider,
      accounts,
      recovery,
      docsUrl,
      matches,
      disabled: !authStatus || !picker.isCurrent(),
      canStart: options.canStart(),
      showDiscover: !picker.providers && !picker.pluginId && Boolean(options.onDiscover),
      showBack: !picker.providers,
      discoverDisabled: !picker.isCurrent(),
      description:
        picker.signInAs !== undefined
          ? t("modelProviders.profiles.signInAgainFor", { account: picker.signInAs })
          : recovery
            ? t("modelProviders.login.useAccountDescription", { model: recovery.model })
            : picker.allowSetup
              ? t("modelProviders.login.setupDescription")
              : provider?.choices.some((choice) => choice.requiresSetup)
                ? t("modelProviders.login.nativeDescription")
                : t("modelProviders.login.description"),
      onClose: () => reset(),
      onQuery: (value: string) => {
        query.set(value);
      },
      onProvider: (providerId: string) => {
        const selected = groups.find((group) => group.id === providerId);
        if (
          !canSelect() ||
          !selected ||
          (selected.apiKeyProviders.length && enter(selected, authStatus))
        ) {
          return;
        }
        providerSelection.set(providerId);
        focusPicker = "method";
        notify();
        focusAfterRender();
      },
      onChoice: (selected: LoginChoice) => canSelect() && startChoice(selected, picker.allowSetup),
      onApiKey: (apiKeyProvider: string) => {
        if (!canSelect() || !provider?.apiKeyProviders.includes(apiKeyProvider)) {
          return;
        }
        reset();
        options.onApiKey?.(apiKeyProvider);
      },
      onUseProfile: (profileId: string) => {
        if (recovery && currentPicker === picker && picker.isCurrent()) {
          void activateSavedProfile(profileId, recovery.model);
        }
      },
      onDiscover: () => {
        if (currentPicker !== picker || !picker.isCurrent()) {
          return;
        }
        reset();
        options.onDiscover?.();
      },
      onBack: () => {
        if (!canSelect()) {
          return;
        }
        picker.providers = undefined;
        picker.pluginId = undefined;
        providerSelection.set("");
        focusPicker = "search";
        notify();
        focusAfterRender();
      },
    };
  }

  /** The provider picker, or null while it is closed. Its choices stay disabled until loaded. */
  const picker = computed(
    () => {
      const { loading, authStatus, error = null } = inventory();
      const current = pickerView(authStatus);
      return current && { ...current, loading, error };
    },
    { equal: () => false },
  );

  function startChoice(selected: LoginChoice, allowSetup: boolean): void {
    currentPicker = null;
    refreshWarning = null;
    signIn.choose(selected, allowSetup);
  }

  function enter(
    group: LoginProvider,
    authStatus = options.getScope().authStatus,
    allowSetup = !selection().modelRef,
  ): boolean {
    const entry = directEntry(group, authStatus);
    if (entry && "choice" in entry) {
      startChoice(entry.choice, allowSetup);
    } else if (entry) {
      reset();
      options.onApiKey?.(entry.apiKeyProvider);
    }
    return entry !== null;
  }

  function showVerifiedStarter(completion: ModelSetupWizardCompletion): void {
    const modelRef = completion.modelActivation?.modelRef;
    if (!modelRef) {
      return;
    }
    const { context, agentId } = options.getScope();
    verifiedModelRef = modelRef;
    completionModel = verifiedStarterModel(
      readAgentModelCatalog(context.gateway.snapshot.client, agentId),
      modelRef,
      signIn.authProviderId,
      completion.modelActivation?.modelName,
    );
    notify();
  }

  async function complete(completion: ModelSetupWizardCompletion): Promise<void> {
    const { context, agentId } = options.getScope();
    const client = context.gateway.snapshot.client;
    const currentGeneration = generation;
    const providerId = signIn.authProviderId;
    const activating = signIn.mode === "activate";
    if (activating && !completion.modelActivation) {
      runner.fail(t("modelSetup.errors.activationFailed"));
      return;
    }
    verifiedModelRef = completion.modelActivation?.modelRef;
    const label = runner.state.authLabel;
    if (activating && !signIn.authProviderId) {
      runner.close();
    }
    message = {
      kind: "success",
      text: activating
        ? t("modelProviders.login.activated")
        : [
            label,
            t(
              signIn.mode === "access"
                ? "modelProviders.login.nativeDone"
                : "modelProviders.login.done",
            ),
          ]
            .filter(Boolean)
            .join(": "),
      warning:
        [
          completion.modelActivation?.gatewayRestartRequired ? t("labsPage.restartRequired") : null,
          refreshWarning,
        ]
          .filter(Boolean)
          .join("\n") || undefined,
    };
    notify();
    try {
      await options.refresh(providerId);
    } catch (error) {
      if (currentGeneration === generation) {
        refreshWarning = formatUiError(error, t("modelProviders.requestFailed"));
        notify();
      }
    }
    if (currentGeneration !== generation || context.gateway.snapshot.client !== client) {
      return;
    }
    if (client && agentId && providerId) {
      completionCatalog.bind(context.gateway, { agentId });
      void completionCatalog.read();
    }
  }

  async function startChat(): Promise<void> {
    presentation.synchronize();
    const retired = presentation.retired();
    const admitted = chat.start();
    if (!admitted) {
      return;
    }
    void presentation.run("chat", admitted.completion, retired, admitted.isCurrent, (error) => {
      refreshWarning = formatUiError(error, t("modelProviders.requestFailed"));
      notify();
    });
    return admitted.completion;
  }

  async function run(
    task: () => Promise<ModelSetupWizardCompletion | null>,
    settling = false,
  ): Promise<void> {
    const client = options.getScope().context.gateway.snapshot.client;
    if (!client || (mutationActive && !settling) || !options.canContinue()) {
      return;
    }
    presentation.synchronize();
    const retired = presentation.retired();
    const { connectionEpoch, agentId } = options.getScope();
    const currentGeneration = ++generation;
    mutationActive = true;
    notify();
    const isCurrent = () =>
      currentGeneration === generation &&
      options.getScope().context.gateway.snapshot.client === client &&
      options.getScope().connectionEpoch === connectionEpoch &&
      options.getScope().agentId === agentId;
    const checkpoint = Promise.withResolvers<void>();
    presentationReady = checkpoint.resolve;
    const operation = settleRun();
    void presentation.run(
      "wizard",
      operation,
      Promise.race([retired, checkpoint.promise]),
      isCurrent,
      (error) => {
        runner.fail(formatUiError(error, t("modelProviders.requestFailed")));
      },
    );
    return operation;

    async function settleRun(): Promise<void> {
      try {
        const mutation = await options.getScope().context.runtimeConfig.runExternalMutation(
          async (mutationClient) => {
            if (mutationClient !== client) {
              throw new Error(t("modelProviders.requestFailed"));
            }
            const completion = await task();
            if (completion) {
              invalidateModelAuthStatusRequests(mutationClient);
              if (
                currentGeneration === generation &&
                options.getScope().context.gateway.snapshot.client === mutationClient &&
                completion.isCurrent?.() !== false
              ) {
                showVerifiedStarter(completion);
              }
            }
            return completion;
          },
          {
            canDispatch: () =>
              currentGeneration === generation &&
              options.getScope().context.gateway.snapshot.client === client &&
              options.canContinue(),
            dispatchError: t("modelProviders.requestFailed"),
          },
        );
        if (currentGeneration !== generation) {
          return;
        }
        if (!mutation.ok) {
          runner.fail(mutation.error);
          return;
        }
        refreshWarning = mutation.refresh.ok ? null : mutation.refresh.error;
        if (mutation.value && mutation.value.isCurrent?.() !== false) {
          await complete(mutation.value);
        }
      } catch (error) {
        if (currentGeneration === generation) {
          runner.fail(formatUiError(error, t("modelProviders.requestFailed")));
        }
      } finally {
        if (presentationReady === checkpoint.resolve) {
          presentationReady = undefined;
        }
        if (currentGeneration === generation) {
          mutationActive = false;
          notify();
        }
      }
    }
  }

  return {
    get busy() {
      return busy();
    },
    get providerActions() {
      view.read();
      return {
        canMutate: options.canStart(),
        loginBusy: busy(),
        canSignInAgain: (provider: string, signInAs: string) =>
          loginProviders([provider], undefined, { signInAs }).length > 0,
        onSignInAgain: (provider: string, signInAs: string) => open([provider], { signInAs }),
        onConnect: (card: ModelProviderCard) => open([card.id, ...card.credentialProviderIds]),
      };
    },
    get loginMessage() {
      view.read();
      return message;
    },
    get wizardViewProps() {
      view.read();
      const connectedLabel = signIn.authProviderLabel ?? runner.state.authLabel;
      const current = wizard.viewProps({
        mode: signIn.mode === "access" ? "auth" : signIn.mode,
        busy: mutationActive,
        refreshWarning,
        doneMessage: connectedLabel
          ? t("modelSetup.providerConnected", { provider: connectedLabel })
          : t("modelSetup.wizard.connected"),
        doneDescription: `${signIn.signedInEmail ?? ""}\n${
          completionModel && !modelSelection.choosing
            ? t("modelProviders.login.modelReady", { model: completionModel.name })
            : ""
        }`.trim(),
      });
      return {
        ...current,
        admissionPending: mutationActive && current.state.phase === "idle",
      };
    },
    saving: presentation.wizardSaving,
    doneAction,
    completionPickerRequested: () => modelSelection.requested,
    completionModelPicker: () => {
      view.read();
      return modelSelection.picker();
    },
    synchronize: signIn.synchronize,
    recoveryView,
    picker,
    setSearchInput(element: Pick<HTMLElement, "focus">) {
      searchInput = element;
    },
    setMethodChoices(element: HTMLElement) {
      methodChoices = element;
    },
    setApiKeyChoice(element: HTMLElement) {
      apiKeyChoice = element;
    },
    open,
    enter,
    invalidateInventory,
    reset: () => (signIn.active ? signIn.synchronize() : reset()),
  };
}

export type ModelProviderLogin = ReturnType<typeof createModelProviderLogin>;
