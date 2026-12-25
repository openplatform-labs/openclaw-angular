import { afterNextRender, computed, DestroyRef, inject, signal, type Signal } from "@angular/core";
import type { SessionPermissionMode } from "@openclaw/gateway-protocol";
import {
  isMobileNavLayout,
  mergeChatPageChrome,
  mergeNewSessionPageChrome,
} from "@ui/app/mobile-nav-layout.ts";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { focusComposerInput } from "@ui/lib/composer-input.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { chatStartupStatusLabel } from "@ui/pages/chat/chat-run-startup.ts";
import * as catalog from "@ui/pages/new-session/catalog-target.ts";
import { isWorktreeNameValid } from "@ui/pages/new-session/create-params.ts";
import type { CreationComposer } from "@ui/pages/new-session/creation-composer.ts";
import type { NewSessionPageOwner } from "@ui/pages/new-session/new-session-page-owner.ts";
import type {
  AgentSelectOptions,
  NewSessionPlaceControlsOptions,
} from "@ui/pages/new-session/target-controls.ts";
import { createReadState } from "../places/read-state";
import type { NewSessionDraftPage } from "./draft-page";
import { createVisibilityControl, type VisibilityControl } from "./visibility-control";

registerEnglishCatalog(registerNewSessionSetupEnglish);

/** A problem of the draft that stays until it is solved. */
export type DraftProblem = {
  readonly id: "worktree-name" | "terminal-tools" | "outcome-unknown";
  readonly message: string;
  /** Undoes what causes it; its label is `common.reset`. */
  readonly reset?: () => void;
};

/** What the page says about the session that was created and does not open by itself. */
export type DraftCompletion = {
  readonly label: string;
  readonly disabled: boolean;
  open(): void;
};

export type DraftPermissionControl = {
  readonly mode: SessionPermissionMode | undefined;
  readonly defaultMode: SessionPermissionMode | undefined;
  readonly canSelectFull: boolean;
  readonly disabled: boolean;
  readonly disabledReason: string | undefined;
  /** `null` is the default of the agent. */
  select(mode: SessionPermissionMode | null): void;
};

export type DraftCatalogBar = {
  /** Name of the terminal program that the address asks for. */
  readonly runtime: { readonly label: string; readonly title: string } | null;
  /** The target or the group of the address is not there: `newSession.catalogUnavailable`. */
  readonly unavailable: boolean;
  readonly retrying: boolean;
  retry(): void;
};

/** What a page owner publishes for the model button and the recording button. */
type Recording = ReturnType<NewSessionPageOwner["place"]["modelControl"]["recording"]>;

export type NewSessionDraftPageView = {
  /** The message that is being sent, shown instead of the draft. */
  readonly pendingMessage: Signal<NewSessionPageOwner["submission"]["pendingMessage"]>;
  readonly error: Signal<string | null>;
  /** Shown under the pending message. */
  readonly statusLabel: Signal<string | undefined>;
  readonly completion: Signal<DraftCompletion | undefined>;
  /** Follow-up messages while the session starts. */
  readonly creationComposer: Signal<CreationComposer | undefined>;
  readonly userId: Signal<string | null>;
  readonly problems: Signal<readonly DraftProblem[]>;
  readonly blockedSubmitNotice: Signal<string | undefined>;
  /** For the composer; the page adds nothing else to it. */
  readonly composerOptions: Signal<
    ReturnType<NewSessionPageOwner["composerOptions"]> & { readonly hideStartTooltip: boolean }
  >;
  readonly permission: Signal<DraftPermissionControl | null>;
  readonly recording: Signal<Recording | undefined>;
  readonly placeOptions: Signal<NewSessionPlaceControlsOptions>;
  readonly catalogBar: Signal<DraftCatalogBar>;
  /** Null while there is only one agent to choose. */
  readonly agentSelect: Signal<AgentSelectOptions | null>;
  readonly visibility: VisibilityControl;
  readonly welcome: Signal<ReturnType<NewSessionPageOwner["welcomeOptions"]>>;
  readonly welcomeHint: Signal<string | undefined>;
  readonly connectMachine: Signal<ReturnType<NewSessionPageOwner["connectMachine"]["view"]>>;
  /** The page has its own header, because the one of the shell is not there. */
  readonly chatHeader: Signal<boolean>;
  readonly mobileComposer: Signal<boolean>;
};

/** What new-session-page.tsx derives from the draft for its parts. Call it in the constructor. */
export function createNewSessionDraftPageView(
  page: Pick<NewSessionDraftPage, "owner">,
  element: HTMLElement,
): NewSessionDraftPageView {
  const { owner } = page;
  const submission = computed(() => owner().submission, { equal: () => false });
  const place = computed(() => owner().place, { equal: () => false });
  const locked = computed(
    () => submission().submitting || Boolean(submission().pendingPlacement.sessionKey),
  );
  const isCatalogTarget = computed(() => catalog.isTarget(owner().data));

  const worktreeNameInPicker = computed(
    () => !locked() && place().checkoutVisible && place().browser.popoverOpen("checkout"),
  );
  const problems = computed(() => {
    const flow = submission();
    const found: DraftProblem[] = [];
    if (place().worktree && !worktreeNameInPicker() && !isWorktreeNameValid(place().worktreeName)) {
      found.push({ id: "worktree-name", message: t("newSession.worktreeNameInvalid") });
    }
    if (isCatalogTarget() && flow.capabilities.toolOverrides) {
      found.push({
        id: "terminal-tools",
        message: t("newSession.terminalCapabilityOverridesUnsupported"),
        reset: () => flow.capabilities.setToolOverrides(null),
      });
    }
    if (flow.submissionOutcomeUnknown) {
      found.push({
        id: "outcome-unknown",
        message: t(
          flow.submissionOutcomeUnknown === "gateway-changed"
            ? "newSession.createOutcomeUnknown"
            : "newSession.placementSetupInterrupted",
        ),
        ...(flow.pendingPlacement.sessionKey
          ? { reset: () => flow.clearPendingPlacementRecovery() }
          : {}),
      });
    }
    return found;
  });

  const completion = computed<DraftCompletion | undefined>(() => {
    const { context } = owner();
    const flow = submission();
    const created = flow.completedSubmission;
    if (!created) {
      return undefined;
    }
    const startup = context?.placementStartup.get(created.key);
    return {
      label:
        created.error ??
        startup?.error ??
        chatStartupStatusLabel(null, startup) ??
        t("newSession.created"),
      disabled: context?.gateway.snapshot.phase !== "connected",
      open: () => void flow.openSubmittedSession(),
    };
  });

  const catalogRetry = createReadState(() => owner().gateway.catalogRetryRead);
  const catalogBar = computed<DraftCatalogBar>(() => {
    const { data, context, gateway } = owner();
    return {
      runtime: isCatalogTarget()
        ? {
            label: data?.catalogLabel || data?.catalogId || "",
            title: t(
              data?.startTerminal && data.catalogLabel
                ? "newSession.nativeTerminalHintTooltip"
                : "newSession.catalogUnavailable",
            ),
          }
        : null,
      unavailable:
        catalog.isPendingRouteTarget(data) || catalog.isGroupRoutePending(data, context?.sessions),
      retrying:
        catalogRetry().kind === "pending" ||
        gateway.catalogRetrying ||
        Boolean(data?.group && context?.sessions.groupsStatus() === "loading"),
      retry: () => void gateway.handleCatalogRetry(),
    };
  });

  const permission = computed<DraftPermissionControl | null>(() => {
    if (isCatalogTarget()) {
      return null;
    }
    const flow = submission();
    const agent = place().selectedAgent();
    return {
      mode: flow.permissionMode,
      defaultMode: agent?.newSessionPermissionMode ?? agent?.defaultPermissionMode,
      canSelectFull: place().isAdmin(),
      disabled: locked(),
      disabledReason: flow.submitting ? t("newSession.starting") : undefined,
      select: (mode) => flow.setPermissionMode(mode ?? undefined),
    };
  });

  const placeOptions = computed<NewSessionPlaceControlsOptions>(() => {
    const current = owner();
    return {
      context: current.context,
      data: current.data,
      gateway: current.gateway,
      place: current.place,
      submitting: current.submission.submitting,
      pendingPlacement: Boolean(current.submission.pendingPlacement.sessionKey),
      onConnectMachine: () => current.openConnectMachine(),
      onNavigate: (route, options) => current.context?.navigate(route, options),
      onFocusComposer: () =>
        focusComposerInput(current.submission.composerTextarea.getTextarea(), {
          preventScroll: true,
        }),
      onChange: () => current.changed(),
    };
  });

  const agentSelect = computed<AgentSelectOptions | null>(() => {
    const current = owner();
    const agents = current.place.agents();
    return agents.length > 1
      ? {
          agents,
          agentId: current.place.agentId,
          agentIdentity: current.context?.agentIdentity,
          disabled: locked(),
          onSelect: (agentId) => current.place.selectAgentId(agentId),
          identityTargetsRef: (read) => {
            current.readAgentIdentityTargets = read;
          },
          onIdentityTargetsChange: () => current.changed(),
        }
      : null;
  });

  const readChrome = () => {
    const onboarding = element.closest(".shell--onboarding") !== null;
    return {
      chatHeader: mergeNewSessionPageChrome(onboarding),
      mobileComposer: mergeChatPageChrome(isMobileNavLayout(), onboarding),
    };
  };
  const chrome = signal(readChrome(), {
    equal: (previous, next) =>
      previous.chatHeader === next.chatHeader && previous.mobileComposer === next.mobileComposer,
  });
  // Only now is the element in the shell.
  afterNextRender(() => chrome.set(readChrome()));
  inject(DestroyRef).onDestroy(
    listen(element.ownerDocument.defaultView!, "resize", () => chrome.set(readChrome())),
  );

  return {
    pendingMessage: computed(() => submission().pendingMessage),
    // formatUiError also removes credentials from the text.
    error: computed(() => {
      const { error } = submission();
      return error ? formatUiError(error) : null;
    }),
    statusLabel: computed(() =>
      owner().context?.gateway.snapshot.phase === "connected"
        ? undefined
        : t("connection.reconnecting"),
    ),
    completion,
    creationComposer: computed(() => {
      const flow = submission();
      const composer = flow.creationComposer;
      return flow.pendingMessage || composer?.hasInput ? composer : undefined;
    }),
    userId: computed(() => {
      const identity = owner().context?.gateway.snapshot.selfUser?.identity;
      return identity?.type === "profile" ? identity.id : null;
    }),
    problems,
    blockedSubmitNotice: computed(() => submission().blockedSubmitNotice()),
    composerOptions: computed(() =>
      Object.assign(owner().composerOptions(), {
        hideStartTooltip:
          worktreeNameInPicker() && submission().submitBlock()?.gate === "worktree-name",
      }),
    ),
    permission,
    recording: computed(() =>
      !place().remotePlacement && !place().deviceFolder
        ? place().modelControl.recording()
        : undefined,
    ),
    placeOptions,
    catalogBar,
    agentSelect,
    visibility: createVisibilityControl({
      submission,
      draftAvailable: () => submission().capabilities.canStartAsDraft(owner().context),
    }),
    welcome: computed(() => owner().welcomeOptions()),
    welcomeHint: computed(() => owner().welcomeHint()),
    connectMachine: computed(() => {
      const current = owner();
      return current.connectMachine.view(current.place.isAdmin(), () => {
        current.connectMachine.close();
        current.context?.navigate("devices");
      });
    }),
    chatHeader: computed(() => chrome().chatHeader),
    mobileComposer: computed(() => chrome().mobileComposer),
  };
}
