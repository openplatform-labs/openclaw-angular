import {
  afterNextRender,
  afterRenderEffect,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type {
  SystemAgentSetupActivateParams,
  SystemAgentSetupDetectResult,
} from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { hasOperatorAdminAccess } from "@ui/app/operator-access.ts";
import { isGatewayMethodAdvertised } from "@ui/lib/gateway-methods.ts";
import { subscribeModelCatalogChanges } from "@ui/lib/model-catalog-store.ts";
import { i18nRevision, t } from "@ui/lib/reactive/i18n.ts";
import { observeState } from "@ui/lib/reactive/observe-state.ts";
import { showToast } from "@ui/lib/toast.ts";
import {
  captureModelSetupConnection,
  FirstRunSetup,
  modelSetupAgentSelection,
  modelSetupOwnerChanges,
  reconcileModelSetupConnection,
} from "@ui/pages/model-setup/first-run-setup.ts";
import { completeModelSetupWizard } from "@ui/pages/model-setup/model-setup-completion.ts";
import { formatModelSetupError } from "@ui/pages/model-setup/model-setup-task-result.ts";
import {
  candidateActivation,
  type ModelSetupPrepareOption,
} from "@ui/pages/model-setup/prepare-options.ts";
import {
  activationTargetId,
  createModelSetupState,
  updateModelSetupWizardDraft,
  type ModelSetupActivationState,
} from "@ui/pages/model-setup/state.ts";
import {
  ModelSetupWizardRunner,
  type ModelSetupWizardCompletion,
} from "@ui/pages/model-setup/wizard-runner.ts";
import type { ModalDialogElement } from "../../../shared/dialogs/modal-dialog.element";
import { createModelSetupIconLoader } from "./icon-loader";
import { manualProviderActivation } from "./manual-provider";
import { createModelSetupSaving } from "./model-setup-saving";
import { createModelSetupDetectRequest, createModelSetupVerifyRequest } from "./rpc";

export type ModelSetupSignIn = NonNullable<SystemAgentSetupDetectResult["authOptions"]>[number];
export type ModelSetupCandidate = SystemAgentSetupDetectResult["candidates"][number];

/** `unresolved`: an earlier setup may still be running. `detected`: the first search has ended. */
export type FirstRunSetupState = { unresolved: boolean; detected: boolean };

/** Signals of the component, and what it does for the owner. */
export type ModelSetupHost = {
  readonly element: HTMLElement;
  /** The setup of a new installation, not the search for models from the settings of an agent. */
  firstRun(): boolean;
  /** Only read in the first run. */
  discoveryOpen(): boolean;
  agentLabel(): string;
  credentialChoices(): readonly string[];
  resultsBelow(): boolean;
  close(): void;
  report(state: FirstRunSetupState): void;
};

/** A running or failed search for models. Null when there was none, or it ended well. */
type Detection = { token: object; pending: boolean; error?: unknown };

/** The dialogs draw their buttons anew, so a pressed one is found again by this attribute. */
const ACTION = "data-setup-action";

/**
 * Port of ui/src/pages/model-setup/model-setup-owner.ts: the state behind the first-run setup and
 * behind the search for models in the settings. Call it in an injection context.
 */
export function createModelSetup(host: ModelSetupHost, context: ApplicationContext) {
  const projection = observeState(createModelSetupState());
  const state = projection.state;
  let connected = false;
  let disposed = false;
  const notify = () => {
    if (!disposed) {
      projection.invalidate();
    }
  };
  const actionsDisabled = (): boolean =>
    state.activationState.phase === "testing" ||
    state.verifyState.phase === "checking" ||
    wizardMutationActive ||
    (state.wizardState.phase !== "idle" &&
      state.wizardState.phase !== "error" &&
      state.wizardState.phase !== "cancelled");

  const agentSelection = () => modelSetupAgentSelection(context, host.firstRun());

  let observedConnection: ReturnType<typeof captureModelSetupConnection> | null = null;
  let pendingPrepareOption: ModelSetupPrepareOption | null = null;
  let wizardMutationGeneration = 0;
  let wizardMutationActive = false;
  let wizardReturnFocus: HTMLElement | null = null;
  let discoveryRefusalToast: string | undefined;
  const readConnection = () => {
    projection.revision();
    return observedConnection;
  };
  const wizardSaving = createModelSetupSaving(readConnection);
  const firstRun = new FirstRunSetup({
    context: () => context,
    routeData: () => ({ firstRun: host.firstRun() }),
    pageState: () => state.pageState,
    activationState: () => state.activationState,
    actionsDisabled: () => actionsDisabled() || state.detectionRequest !== null,
    canUseSetup,
    canVerify,
    verify: verifyConnection,
    setVerifyState: (next) => (state.verifyState = next),
    setActivationState: (next) => (state.activationState = next),
    setRefreshWarning: (warning) => (state.setupRefreshWarning = warning),
    resumeWizard: (recovery, observer) => {
      wizard.restore(recovery, observer);
      void runWizardMutation(() => wizard.resume());
    },
    closeWizard,
    notify,
  });
  const iconLoader = createModelSetupIconLoader(
    () => context,
    () => state.pageState,
    (urls) => (state.iconUrls = urls),
  );
  const wizard = new ModelSetupWizardRunner({
    getClient: () => context.gateway.snapshot.client,
    getAgentId: () => agentSelection().state.selectedId,
    onChange: (next) => {
      wizardSaving.retire();
      if (next.phase !== "starting" && next.phase !== "done") {
        state.activationState = { phase: "idle" };
      }
      state.wizardState = next;
      state.wizardDraft = updateModelSetupWizardDraft(state.wizardDraft, next);
      if (next.phase === "idle") {
        state.cancellationNotice = null;
      }
    },
    onStart: (method, intent) =>
      method === "openclaw.setup.prepare.start"
        ? undefined
        : firstRun.observeActivation(firstRun.beginActivation(intent ?? { kind: "provider-auth" })),
    onBackgroundCompletion: (completion) =>
      runWizardMutation(() => Promise.resolve(completion), true),
    onSessionMissing: () => {
      firstRun.wizardMissing();
      void detect();
    },
    requestFailedMessage: () => t("modelSetup.errors.requestFailed"),
    cancelledMessage: () => t("modelSetup.wizard.cancelled"),
    sessionExpiredMessage: () => t("modelSetup.wizard.sessionExpired"),
    gatewayNotRespondingMessage: () => t("modelSetup.wizard.setupStartUnconfirmed"),
  });

  const ownsDetection = (outcome: {
    token: object;
    client: GatewayBrowserClient;
    hello: unknown;
    agentId: string | null;
  }) =>
    state.detectionRequest === outcome.token &&
    context.gateway.snapshot.client === outcome.client &&
    context.gateway.snapshot.hello === outcome.hello &&
    agentSelection().state.selectedId === outcome.agentId;
  const runDetection = createModelSetupDetectRequest({
    getHello: () => context.gateway.snapshot.hello,
    onOptions: (outcome) => {
      if (ownsDetection(outcome) && state.pageState.phase !== "ready" && !firstRun.awaitsRecovery) {
        state.pageState = { phase: "ready", result: outcome.value };
      }
    },
    onComplete: (outcome): boolean => {
      if (!ownsDetection(outcome)) {
        return false;
      }
      state.detectionRequest = null;
      if ("error" in outcome) {
        if (state.pageState.phase !== "ready") {
          firstRun.setReadyConnection(null);
          state.pageState = { phase: "detect-error" };
        }
        return true;
      }
      firstRun.setReadyConnection({
        client: outcome.client,
        hello: outcome.hello,
        agentId: outcome.agentId,
      });
      state.pageState = { phase: "ready", result: outcome.value };
      firstRun.reconcileMissingWizard(outcome.value);
      if (
        !outcome.value.manualProviders.some((provider) => provider.id === state.manualProviderId)
      ) {
        state.manualProviderId = "";
      }
      return true;
    },
  });

  const runVerification = createModelSetupVerifyRequest();

  const detection = signal<Detection | null>(null);

  let feedbackState: ModelSetupActivationState | undefined;
  let reported: FirstRunSetupState = { unresolved: false, detected: false };

  function afterRender() {
    if (!connected) {
      return;
    }
    if (feedbackState !== state.activationState && state.activationState.phase !== "idle") {
      host.element
        .querySelector("[data-activation-feedback]")
        ?.scrollIntoView({ block: "nearest", behavior: "auto" });
      feedbackState = state.activationState;
    }
    // The button of a dialog that made way for the wizard gets the focus in onDiscoveryShown.
    if (state.wizardState.phase !== "idle" && wizardReturnFocus?.isConnected !== false) {
      host.element
        .querySelector<ModalDialogElement>("openclaw-modal-dialog")
        ?.setReturnFocusTarget(wizardReturnFocus);
    }
    iconLoader.reconcile();
    firstRun.start();
    const next = {
      unresolved: firstRun.unresolved,
      detected:
        reported.detected ||
        (state.detectionRequest === null && state.pageState.phase !== "loading"),
    };
    if (next.unresolved !== reported.unresolved || next.detected !== reported.detected) {
      reported = next;
      host.report(next);
    }
  }

  function synchronizeGateway(): void {
    if (!connected) {
      return;
    }
    const snapshot = context.gateway.snapshot;
    const previous = observedConnection;
    const observation = reconcileModelSetupConnection(
      previous,
      captureModelSetupConnection(context, host.firstRun(), previous?.recoveryScope),
    );
    if (observation.kind === "unchanged") {
      return;
    }
    const connection = observation.connection;
    observedConnection = connection;
    const suspendedNotice =
      snapshot.phase !== "connected" && state.wizardMode === "auth"
        ? t("modelSetup.wizard.gatewayReconnecting")
        : undefined;
    if (observation.kind === "pending") {
      retireWizardMutation();
      if (!wizard.hasAdmittedSession) {
        state.pageState = { phase: "loading" };
        detection.set(null);
      }
      wizard.suspend(suspendedNotice);
      return;
    }
    const { authenticatedOwnerLost, ownerChanged } = modelSetupOwnerChanges(previous, connection);
    const setupAuthorityLost =
      connection.connected && !hasOperatorAdminAccess(snapshot.hello?.auth ?? null);
    if (authenticatedOwnerLost || setupAuthorityLost) {
      wizard.close({ retireOwner: true });
    }
    if (ownerChanged) {
      state.manualProviderId = "";
      state.manualApiKey = "";
      state.manualError = null;
    }
    const sameWizardOwner = previous && Boolean(connection.recoveryScope) && !ownerChanged;
    if (sameWizardOwner && wizard.hasAdmittedSession) {
      retireWizardMutation();
      wizard.suspend(suspendedNotice);
      if (canUseSetup(connection.client)) {
        firstRun.reconnectActivation(connection);
        void runWizardMutation(() => wizard.resume());
      }
      return;
    }
    if (connection.firstRun !== previous?.firstRun) {
      firstRun.routeChanged(host.firstRun());
    } else {
      firstRun.connectionChanged(connection);
    }
    state.detectionRequest = null;
    detection.set(null);
    retireWizardMutation();
    void runDetection([null, null, null]);
    state.activationState = { phase: "idle" };
    resetVerify();
    iconLoader.reset();
    pendingPrepareOption = null;
    void wizard.cancel();
    state.pageState = { phase: "loading" };
    void detect();
  }

  function canUseSetup(client: GatewayBrowserClient | null): client is GatewayBrowserClient {
    const snapshot = context.gateway.snapshot;
    return Boolean(
      client &&
      (host.firstRun() || agentSelection().state.selectedId !== null) &&
      snapshot.phase === "connected" &&
      hasOperatorAdminAccess(snapshot.hello?.auth ?? null) &&
      isGatewayMethodAdvertised(snapshot, "openclaw.setup.detect") === true,
    );
  }

  async function detect(): Promise<SystemAgentSetupDetectResult | null> {
    const client = context.gateway.snapshot.client;
    if (!canUseSetup(client)) {
      return null;
    }
    resetVerify();
    const cold = state.pageState.phase !== "ready";
    if (cold) {
      state.pageState = { phase: "loading" };
    }
    const token = {};
    state.detectionRequest = token;
    const completion = runDetection([client, agentSelection().state.selectedId, token, cold]);
    detection.set({ token, pending: true });
    const outcome = await completion;
    detection.update((current) =>
      current?.token === token
        ? { token, pending: false, ...(outcome && "error" in outcome && { error: outcome.error }) }
        : current,
    );
    return outcome?.token === token && "value" in outcome ? outcome.value : null;
  }

  function canVerify(client: GatewayBrowserClient | null): client is GatewayBrowserClient {
    return (
      canUseSetup(client) &&
      isGatewayMethodAdvertised(context.gateway.snapshot, "openclaw.setup.verify") === true
    );
  }

  function resetVerify(): void {
    state.verifyState = { phase: "idle" };
    void runVerification([null, null, undefined]);
  }

  async function verifyConnection(modelTarget?: "utility") {
    const client = context.gateway.snapshot.client;
    if (!canVerify(client) || actionsDisabled() || state.detectionRequest) {
      return undefined;
    }
    state.verifyState = { phase: "checking" };
    return runVerification([client, agentSelection().state.selectedId, modelTarget]);
  }

  function activationBlocked(): boolean {
    return actionsDisabled() || firstRun.unresolved;
  }

  async function activate(
    params: SystemAgentSetupActivateParams,
    targetId: string,
    refusalPresentation: "inline" | "toast" = "inline",
  ): Promise<void> {
    const client = context.gateway.snapshot.client;
    if (!canUseSetup(client) || activationBlocked()) {
      return;
    }
    state.manualError = null;
    state.activationState = { phase: "testing", targetId };
    pendingPrepareOption = null;
    state.wizardMode = "activate";
    const returnToDiscovery = !host.firstRun() || host.discoveryOpen();
    await runWizardMutation((reportRefusal) =>
      wizard.activate(
        params,
        targetId,
        refusalPresentation === "toast" && returnToDiscovery ? reportRefusal : undefined,
      ),
    );
  }

  function connectManual(): void {
    const activation = manualProviderActivation(
      state.pageState.phase === "ready" ? state.pageState.result.manualProviders : [],
      state.manualProviderId,
      state.manualApiKey,
    );
    if (!activation) {
      state.manualError = t("modelSetup.manual.required");
      return;
    }
    void activate(activation, `manual:${state.manualProviderId}`, "toast");
  }

  function selectManualProvider(providerId: string): void {
    if (providerId !== state.manualProviderId) {
      state.manualApiKey = "";
    }
    state.manualProviderId = providerId;
    state.manualError = null;
  }

  function retireWizardMutation(): void {
    discoveryRefusalToast = undefined;
    wizardSaving.retire();
    wizardMutationGeneration += 1;
    wizardMutationActive = false;
  }

  function closeWizard(): void {
    retireWizardMutation();
    pendingPrepareOption = null;
    wizard.close();
  }

  async function runWizardMutation(
    task: (reportRefusal: (message: string) => void) => Promise<ModelSetupWizardCompletion | null>,
    settling = false,
  ): Promise<void> {
    const client = context.gateway.snapshot.client;
    if (
      (wizardMutationActive && !settling) ||
      !canUseSetup(client) ||
      (wizard.state.phase === "idle" && firstRun.unresolved)
    ) {
      return;
    }
    if (wizard.state.phase === "idle") {
      const active = host.element.ownerDocument.activeElement;
      wizardReturnFocus =
        active instanceof HTMLElement && host.element.contains(active) ? active : null;
    }
    const generation = ++wizardMutationGeneration;
    let admissionRefusal: string | undefined;
    wizardMutationActive = true;
    notify();
    try {
      const pending = context.runtimeConfig.runExternalMutation(
        async (mutationClient) => {
          if (mutationClient !== client) {
            throw new Error("Connection changed before model setup continued.");
          }
          return await task((message) => (admissionRefusal = message));
        },
        {
          canDispatch: () =>
            generation === wizardMutationGeneration &&
            context.gateway.snapshot.client === client &&
            canUseSetup(client),
          dispatchError: t("modelSetup.errors.requestFailed"),
        },
      );
      await wizardSaving.present(pending, () => generation === wizardMutationGeneration);
      const mutation = await pending;
      if (generation !== wizardMutationGeneration) {
        if (mutation.ok && !mutation.refresh.ok && connected) {
          state.setupRefreshWarning = mutation.refresh.error;
        }
        if (connected && canUseSetup(context.gateway.snapshot.client)) {
          void detect();
        }
        return;
      }
      if (!mutation.ok) {
        wizard.fail(mutation.error);
        return;
      }
      state.setupRefreshWarning = mutation.refresh.ok ? null : mutation.refresh.error;
      if (admissionRefusal !== undefined) {
        if (mutation.refresh.ok) {
          discoveryRefusalToast = admissionRefusal;
          wizard.close();
        } else {
          wizard.fail(admissionRefusal);
        }
        return;
      }
      const completion = mutation.value;
      if (completion) {
        wizardMutationActive = false;
        wizardSaving.retire();
        const prepareOption = pendingPrepareOption;
        pendingPrepareOption = null;
        await completeModelSetupWizard(
          { state, firstRun, isFirstRun: host.firstRun(), wizard, detect, activate },
          completion,
          prepareOption,
        );
      } else if (state.wizardState.phase === "step" && state.wizardState.busy) {
        state.wizardState = { ...state.wizardState, busy: false };
      }
    } catch (error) {
      if (generation === wizardMutationGeneration) {
        wizard.fail(formatModelSetupError(error));
      }
    } finally {
      if (generation === wizardMutationGeneration) {
        wizardMutationActive = false;
        notify();
      }
    }
  }

  async function cancelWizard(): Promise<void> {
    const generation = wizardMutationGeneration;
    state.cancellationNotice = null;
    try {
      const pending = wizard.requestCancellation();
      await wizardSaving.present(pending, () => generation === wizardMutationGeneration);
      const outcome = await pending;
      if (generation !== wizardMutationGeneration) {
        return;
      }
      if (outcome === "running") {
        state.cancellationNotice = t("modelSetup.wizard.finishingStep");
        return;
      }
      if (outcome !== "cancelled") {
        return;
      }
      retireWizardMutation();
      pendingPrepareOption = null;
      state.activationState = { phase: "idle" };
    } catch (error) {
      if (
        generation === wizardMutationGeneration &&
        (state.wizardState.phase === "starting" || state.wizardState.phase === "step")
      ) {
        state.cancellationNotice = t("modelSetup.wizard.cancelFailed", {
          error: formatModelSetupError(error),
        });
      }
    }
  }

  function returnToDiscovery(): void {
    if (state.wizardState.phase !== "idle") {
      return;
    }
    const pressed = wizardReturnFocus;
    wizardReturnFocus = null;
    if (pressed?.isConnected) {
      pressed.focus();
    } else if (pressed?.hasAttribute(ACTION)) {
      const action = pressed.getAttribute(ACTION);
      [...host.element.querySelectorAll<HTMLElement>(`[${ACTION}]`)]
        .find((control) => control.getAttribute(ACTION) === action)
        ?.focus();
    }
    if (discoveryRefusalToast !== undefined) {
      const message = discoveryRefusalToast;
      discoveryRefusalToast = undefined;
      showToast({ message, severity: "error" });
    }
  }

  const view = () => {
    i18nRevision();
    projection.read();
    const { snapshot } = context.gateway;
    const isFirstRun = host.firstRun();
    const search = detection();
    return {
      firstRun: isFirstRun,
      /** Only for one agent, from its settings. */
      embedded: !isFirstRun,
      discoveryOpen: !isFirstRun || host.discoveryOpen(),
      resultsBelow: host.resultsBelow(),
      agentLabel: host.agentLabel(),
      credentialChoices: host.credentialChoices(),
      canAdmin: hasOperatorAdminAccess(snapshot.hello?.auth ?? null),
      gatewayTooOld:
        snapshot.phase === "connected" &&
        isGatewayMethodAdvertised(snapshot, "openclaw.setup.detect") !== true,
      canVerify: canVerify(snapshot.client),
      canPrepare:
        canUseSetup(snapshot.client) &&
        isGatewayMethodAdvertised(snapshot, "openclaw.setup.prepare.start") === true,

      page: firstRun.visiblePageState(
        state.verifyState.phase === "ok" && state.verifyState.modelTarget !== "utility",
      ),
      detecting: state.detectionRequest !== null,
      searchError:
        search && !search.pending && "error" in search ? formatModelSetupError(search.error) : null,
      activation: state.activationState,
      verify: state.verifyState,
      activationUnresolved: firstRun.unresolved,
      actionsDisabled: actionsDisabled(),
      refreshWarning: state.setupRefreshWarning,
      iconUrls: state.iconUrls as Readonly<Record<string, string>>,

      manualProviderId: state.manualProviderId,
      manualApiKey: state.manualApiKey,
      manualError: state.manualError,
      moreSignInOpen: state.moreSignInOpen,

      wizard:
        state.wizardState.phase === "step" && wizardMutationActive
          ? { ...state.wizardState, busy: true }
          : state.wizardState,
      wizardMode: state.wizardMode,
      wizardValue: state.wizardDraft.value,
      wizardBusy: wizardSaving.saving(),
      cancellationNotice: state.cancellationNotice,

      onDetect: () => {
        if (!state.detectionRequest && firstRun.retryDetection()) {
          void detect();
        }
      },
      onVerify: (): void => void firstRun.verify(),
      onUseCurrentModel: firstRun.canUseCurrentModel
        ? (): void => void firstRun.useCurrentModel()
        : undefined,
      onActivateCandidate: (candidate: ModelSetupCandidate): void =>
        void activate(
          candidateActivation(candidate),
          activationTargetId(candidate.kind, candidate.modelRef),
          "toast",
        ),
      onStartAuth: (option: ModelSetupSignIn): void => {
        wizard.prepareSignIn(option.kind, option.label, option.brandId);
        pendingPrepareOption = null;
        state.wizardMode = "auth";
        void runWizardMutation(() =>
          wizard.start(option.id, "openclaw.setup.auth.start", {}, option.modelTarget),
        );
      },
      onStartPrepare: (option: ModelSetupPrepareOption): void => {
        pendingPrepareOption = option;
        state.wizardMode = "prepare";
        void runWizardMutation(() => wizard.start(option.id, "openclaw.setup.prepare.start"));
      },
      onManualProviderChange: selectManualProvider,
      onManualApiKeyChange: (apiKey: string): void => {
        state.manualApiKey = apiKey;
        state.manualError = null;
      },
      onManualConnect: connectManual,
      onMoreSignInToggle: (open: boolean): void => {
        state.moreSignInOpen = open;
      },
      onIconError: iconLoader.invalidate,

      onOpenChat: (): void => {
        if (host.firstRun()) {
          firstRun.continueSetup();
        } else {
          host.close();
        }
      },
      onOpenSetupAssistant: (): void => firstRun.continueSetup("utility"),
      onSuccessClose: (): void => {
        if (host.firstRun()) {
          state.activationState = { phase: "idle" };
          void detect();
        }
        host.close();
      },
      onClose: (): void => host.close(),
      /** After the dialog of the search has opened, for the first time or after the wizard. */
      onDiscoveryShown: returnToDiscovery,

      onWizardValueChange: (value: unknown): void => {
        state.wizardDraft = { ...state.wizardDraft, value };
      },
      onWizardAnswer: (value: unknown, includeValue?: boolean): void =>
        void runWizardMutation(() => wizard.answer(value, includeValue)),
      onWizardCancel: (): void => void cancelWizard(),
      onWizardClose: closeWizard,
    };
  };
  const synchronizeCurrentGateway = () => {
    synchronizeGateway();
    notify();
  };
  effect((onCleanup) => {
    const selection = agentSelection();
    untracked(() => {
      onCleanup(selection.subscribe(synchronizeCurrentGateway));
      synchronizeCurrentGateway();
    });
  });
  afterRenderEffect(() => {
    projection.revision();
    untracked(afterRender);
  });
  const stops: (() => void)[] = [];
  afterNextRender(() => {
    connected = true;
    stops.push(
      context.gateway.subscribe(synchronizeCurrentGateway),
      firstRun.subscribe(notify),
      subscribeModelCatalogChanges(context.gateway, () => {
        if (!actionsDisabled()) {
          void detect();
        }
      }),
    );
    synchronizeCurrentGateway();
  });
  inject(DestroyRef).onDestroy(() => {
    disposed = true;
    connected = false;
    for (const stop of stops) {
      stop();
    }
    firstRun.dispose();
    retireWizardMutation();
    iconLoader.reset();
    void wizard.cancel();
  });
  return { view };
}

export type ModelSetupModel = ReturnType<ReturnType<typeof createModelSetup>["view"]>;
