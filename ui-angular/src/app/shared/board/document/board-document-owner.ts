import type { BoardGetParams, BoardSnapshot } from "@openclaw/gateway-protocol";
import { BOARD_WIDGET_PUT_CANVAS_DOC } from "@openclaw/gateway-protocol/server-capabilities";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import {
  hasOperatorApprovalsAccess,
  hasOperatorReadAccess,
  hasOperatorSelfReadAccess,
  hasOperatorWriteAccess,
} from "@ui/app/operator-access.ts";
import {
  acquireBoardProviderForSession,
  type BoardProvider,
  type BoardProviderLease,
} from "@ui/lib/board/provider.ts";
import type { BoardViewCallbacks, BoardWidgetFrameUrl } from "@ui/lib/board/view-types.ts";
import { isPassiveBoardWidget } from "@ui/lib/board/widgets/index.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { isGatewayCapabilityAdvertised, isGatewayMethodAdvertised } from "@ui/lib/gateway-methods.ts";
import { readSessionMethodScopeAccess } from "@ui/lib/session-method-access.ts";
import type {
  SessionCapability,
  SessionRowObservation,
} from "@ui/lib/sessions/session-capability.ts";

export type BoardDocumentSessions = Pick<
  SessionCapability,
  "describe" | "captureReconcile" | "observeRow"
>;

export type BoardDocumentInputs = {
  readonly gatewaySnapshot: ApplicationGatewaySnapshot | undefined;
  readonly sessions: BoardDocumentSessions | undefined;
  readonly sessionKey: string | null;
  /** The session when it is known already, so that nobody has to ask for it. */
  readonly preparedSession: BoardGetParams | null;
  /** A preview: only widgets that cannot do anything, and nothing can be changed. */
  readonly passive: boolean;
};

export type BoardDocumentBoard = {
  readonly session: BoardGetParams;
  readonly snapshot: BoardSnapshot;
  readonly activeTabId: string;
  readonly callbacks: BoardViewCallbacks;
  readonly widgetFrameUrl: BoardWidgetFrameUrl;
  readonly canMutate: boolean;
  readonly canGrant: boolean;
};

export type BoardDocumentState = {
  readonly kind:
    | "loading"
    | "ready"
    | "missing-session"
    | "not-found"
    | "unavailable"
    | "error";
  readonly error: string;
  readonly canRetry: boolean;
  readonly board: BoardDocumentBoard | undefined;
};

type Binding = {
  readonly client: NonNullable<ApplicationGatewaySnapshot["client"]>;
  readonly sessions: BoardDocumentSessions | undefined;
  readonly sessionKey: string;
  readonly presentationScope: object | undefined;
};
type OwnedBinding = Binding & {
  readonly session: BoardGetParams;
  readonly observesSession: boolean;
  observation?: SessionRowObservation;
};

/**
 * Loads the board of one session and keeps it as long as the session, the client and the account
 * are the same. A reader without write access sees a board only while the session is visible for
 * that reader, so then the session is watched too.
 *
 * Port of createBoardDocument in ui/src/components/board/board-document.tsx.
 */
export function createBoardDocument(options: {
  readonly inputs: () => BoardDocumentInputs;
  readonly presentationScope: () => object | undefined;
  /** Something that `read` returns has changed. */
  readonly changed: () => void;
}) {
  const { changed, inputs, presentationScope } = options;
  let kind: BoardDocumentState["kind"] = "loading";
  let error = "";
  let snapshot: BoardSnapshot | undefined;
  let activeTabId = "";
  let owned: OwnedBinding | null = null;
  let lease: BoardProviderLease | null = null;
  let callbacks: BoardViewCallbacks | undefined;
  let widgetFrameUrl: BoardWidgetFrameUrl | undefined;
  let subscriptions: (() => void)[] = [];
  let generation = 0;

  function capabilities(
    gateway: ApplicationGatewaySnapshot,
    observation = owned?.observation,
  ): Parameters<BoardProviderLease["update"]>[2] {
    const connected = gateway.phase === "connected" && !inputs().passive;
    const auth = gateway.hello?.auth ?? null;
    const canMutate =
      connected &&
      (!auth?.scopes ||
        readSessionMethodScopeAccess(auth, {
          method: "board.update",
          requiredScope: "operator.sessions.write",
          session: observation?.row ?? undefined,
        }).allowed);
    return {
      canMutate,
      canGrant: connected && hasOperatorApprovalsAccess(auth),
      canPinWidgets:
        canMutate && isGatewayCapabilityAdvertised(gateway, BOARD_WIDGET_PUT_CANVAS_DOC) === true,
      canPinMcpApps:
        canMutate &&
        hasOperatorReadAccess(auth) &&
        isGatewayMethodAdvertised(gateway, "board.widget.appView") === true &&
        isGatewayMethodAdvertised(gateway, "board.widget.put") === true,
    };
  }

  function update(): void {
    synchronize();
    changed();
  }

  function synchronize(): void {
    const { gatewaySnapshot: gateway, passive, preparedSession, sessions, ...rest } = inputs();
    const scope = presentationScope();
    const sessionKey = (preparedSession?.sessionKey ?? rest.sessionKey)?.trim() ?? "";
    if (!sessionKey) {
      release();
      kind = "missing-session";
      return;
    }
    const client = gateway?.client;
    if (!gateway || !client) {
      release();
      kind = "loading";
      return;
    }
    const connected = gateway.phase === "connected";
    const auth = gateway.hello?.auth ?? null;
    if (
      connected &&
      (!hasOperatorSelfReadAccess(auth) || isGatewayMethodAdvertised(gateway, "board.get") === false)
    ) {
      release();
      kind = "unavailable";
      return;
    }
    const observesSession = connected
      ? !passive && sessions !== undefined && !hasOperatorWriteAccess(auth)
      : (owned?.observesSession ?? false);
    if (
      owned?.client === client &&
      owned.presentationScope === scope &&
      owned.sessions === sessions &&
      owned.sessionKey === sessionKey &&
      owned.observesSession === observesSession &&
      (!connected || !owned.observation || owned.observation.isCurrent()) &&
      (!preparedSession || owned.session.agentId === preparedSession.agentId)
    ) {
      lease?.update(client, connected, capabilities(gateway));
      return;
    }
    release();
    kind = "loading";
    if (connected) {
      void bind(
        { client, sessions, sessionKey, presentationScope: scope },
        observesSession,
        preparedSession,
      );
    }
  }

  async function bind(
    binding: Binding,
    observesSession: boolean,
    preparedSession: BoardGetParams | null,
  ): Promise<void> {
    const current = generation;
    const { client, sessions } = binding;
    const finish = (next: BoardDocumentState["kind"], message = "") => {
      kind = next;
      error = message;
      changed();
    };
    try {
      if (!preparedSession && !sessions) {
        finish("unavailable");
        return;
      }
      const reconcile = observesSession ? sessions?.captureReconcile() : undefined;
      const described =
        (preparedSession && !observesSession) || !sessions
          ? null
          : await sessions.describe(
              {
                key: binding.sessionKey,
                ...(preparedSession?.agentId ? { agentId: preparedSession.agentId } : {}),
              },
              { client },
            );
      if (current !== generation) {
        return;
      }
      const row = described?.session ?? undefined;
      if ((!preparedSession || observesSession) && !row) {
        finish("not-found");
        return;
      }
      const gateway = inputs().gatewaySnapshot;
      const session = preparedSession ?? (row && { sessionKey: row.key, agentId: row.agentId });
      if (
        !session ||
        gateway?.client !== client ||
        gateway.phase !== "connected" ||
        !hasOperatorSelfReadAccess(gateway.hello?.auth ?? null) ||
        presentationScope() !== binding.presentationScope
      ) {
        return;
      }
      const next: OwnedBinding = { ...binding, session, observesSession };
      if (observesSession && sessions && session.agentId) {
        next.observation = observe(next, sessions, session.agentId);
        reconcile?.(row, undefined, { resultAgentId: session.agentId });
      }
      acquire(next, gateway);
    } catch (failure) {
      if (current === generation) {
        finish("error", formatUiError(failure));
      }
    }
  }

  function observe(
    binding: OwnedBinding,
    sessions: BoardDocumentSessions,
    agentId: string,
  ): SessionRowObservation {
    return sessions.observeRow(
      { key: binding.session.sessionKey, agentId },
      (row) => {
        if (owned === binding) {
          if (!row) {
            release();
          }
          update();
        }
      },
      {
        onInvalidate: () => {
          if (owned === binding) {
            release();
            update();
          }
        },
      },
    );
  }

  function acquire(binding: OwnedBinding, gateway: ApplicationGatewaySnapshot): void {
    const { canGrant, canMutate, canPinMcpApps, canPinWidgets } = capabilities(
      gateway,
      binding.observation,
    );
    const acquired = acquireBoardProviderForSession(
      binding.session,
      binding.client,
      true,
      canPinWidgets,
      canPinMcpApps,
      canMutate,
      canGrant,
      binding.presentationScope,
    );
    const { provider } = acquired;
    owned = binding;
    lease = acquired;
    callbacks = createCallbacks(provider);
    widgetFrameUrl = (name, revision) => provider.widgetFrameUrl(name, revision);
    subscriptions.push(
      provider.snapshot$.subscribe(() => reconcile(provider)),
      provider.loadError$.subscribe(() => reconcile(provider)),
      provider.events.subscribe(({ command }) => {
        if (
          command.kind === "focus_tab" &&
          provider.snapshot$.value.tabs.some((tab) => tab.tabId === command.tabId)
        ) {
          activeTabId = command.tabId;
          changed();
        }
      }),
    );
    reconcile(provider);
  }

  function createCallbacks(provider: BoardProvider): BoardViewCallbacks {
    return {
      get appViewGeneration() {
        return provider.appViewGeneration;
      },
      applyOps: (ops) => provider.applyOps(ops),
      grant: (name, decision) => provider.grant(name, decision),
      selectTab: (tabId) => {
        activeTabId = tabId;
        changed();
      },
      frameLoadFailed: (name) => provider.refreshWidgetFrame(name),
      ...(inputs().passive
        ? {}
        : {
            widgetAppView: (name: string, revision: number) =>
              provider.widgetAppView(name, revision),
            refreshWidgetAppView: (name: string, revision: number) =>
              provider.refreshWidgetAppView(name, revision),
          }),
    };
  }

  function reconcile(provider: BoardProvider): void {
    if (lease?.provider !== provider) {
      return;
    }
    if (provider.hasLoadedSnapshot) {
      const next = provider.snapshot$.value;
      snapshot = next;
      if (!next.tabs.some((tab) => tab.tabId === activeTabId)) {
        activeTabId = next.tabs[0]?.tabId ?? next.widgets[0]?.tabId ?? "";
      }
      kind = "ready";
    } else {
      error = provider.loadError$.value ?? "";
      kind = error ? "error" : "loading";
    }
    changed();
  }

  function release(): void {
    generation += 1;
    for (const unsubscribe of subscriptions) {
      unsubscribe();
    }
    subscriptions = [];
    owned?.observation?.dispose();
    lease?.release();
    lease = null;
    owned = null;
    callbacks = undefined;
    widgetFrameUrl = undefined;
    snapshot = undefined;
    activeTabId = "";
    error = "";
  }

  function readBoard(): BoardDocumentBoard | undefined {
    if (!lease || !snapshot || !owned || !callbacks || !widgetFrameUrl) {
      return undefined;
    }
    const { gatewaySnapshot, passive } = inputs();
    const { provider } = lease;
    const kinds = gatewaySnapshot?.hello?.controlUiWidgetKinds ?? [];
    return {
      session: owned.session,
      snapshot: passive
        ? {
            ...snapshot,
            widgets: snapshot.widgets.filter((widget) => isPassiveBoardWidget(widget, kinds)),
          }
        : snapshot,
      activeTabId,
      callbacks,
      widgetFrameUrl,
      canMutate: !passive && provider.canMutate,
      canGrant: !passive && provider.canGrant,
    };
  }

  return {
    /** After every change of the inputs or of the connection. */
    update,
    dispose: release,
    retry: () => lease?.retrySnapshot(),
    read: (): BoardDocumentState => {
      const { gatewaySnapshot, passive } = inputs();
      return {
        kind,
        error,
        canRetry: !passive && lease !== null && gatewaySnapshot?.phase === "connected",
        board: kind === "ready" ? readBoard() : undefined,
      };
    },
  };
}
