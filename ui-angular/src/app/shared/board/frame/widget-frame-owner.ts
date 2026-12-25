import type { ApplicationContext } from "@ui/app/context.ts";
import {
  BoardWidgetTicketRefresh,
  type FrameRefresh,
} from "@ui/components/board/board-widget-ticket-refresh.ts";
import { COMMAND_PALETTE_OPEN_EVENT } from "@ui/components/command-palette-contract.ts";
import { createMcpAppConfirm } from "@ui/components/mcp-app-confirm.ts";
import { resolveGatewayHttpOrigin, resolveSandboxHostUrl } from "@ui/components/sandbox-host.ts";
import { registerBoardEnglish } from "@ui/i18n/locales/en-board.ts";
import { EventStream } from "@ui/lib/board/provider-signals.ts";
import type { BoardWidget } from "@ui/lib/board/types.ts";
import type { BoardWidgetFrameUrl } from "@ui/lib/board/view-types.ts";
import { BoardWidgetSandboxHost } from "@ui/lib/board/widget-sandbox-host.ts";
import { remainingBoardWidgetTicketTtlMs } from "@ui/lib/board/widget-ticket-lifetime.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { isGatewayAvailable } from "@ui/lib/gateway-availability.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { subscribeDocumentVisibility } from "@ui/lib/reactive/platform.ts";
import { observeWindowMessage } from "@ui/lib/reactive/window-message.ts";
import { showToast } from "@ui/lib/toast.ts";
import { generateUUID } from "@ui/lib/uuid.ts";
import { WidgetRenderTimeoutError } from "@ui/lib/widget-sandbox-host.ts";
import { postWidgetTheme, registerWidgetThemeFrame } from "@ui/lib/widget-theme.ts";
import {
  BoardWidgetSandboxUnavailableError,
  derivedRemoteSandboxOrigin,
  resolveBoardFrameFailureMessage,
} from "./frame-failure";

registerEnglishCatalog(registerBoardEnglish);

const WIDGET_SIZE_MESSAGE_TYPE = "openclaw:widget-size";
const WIDGET_BOARD_HOST_MESSAGE_TYPE = "openclaw:widget-board-host";
const WIDGET_SCROLL_MESSAGE_TYPE = "openclaw:widget-scroll";
const WIDGET_COMMAND_PALETTE_MESSAGE_TYPE = "openclaw:widget-command-palette";
const WIDGET_SHORTCUT_HOST_MESSAGE_TYPE = "openclaw:widget-shortcut-host";
const WIDGET_SHORTCUT_FOCUS_MESSAGE_TYPE = "openclaw:widget-shortcut-focus";
const MAX_FRAME_REFRESH_ATTEMPTS = 3;

export type BoardWidgetFrameHost = {
  /** The widget is on the tab and the page that the person sees. */
  active(): boolean;
  /** The outline of the whole board still lies over the frame. */
  loadingCovered?(): boolean;
  /** The widget may ask the gateway for what it was granted. */
  bridgeEnabled?(): boolean;
  connected(): boolean;
  context(): ApplicationContext | undefined;
  refreshFrame(): FrameRefresh | undefined;
  reportContentHeight(name: string, height: number): void;
  scrollBy(deltaY: number): void;
  resolveFrameUrl(): BoardWidgetFrameUrl | undefined;
  widget(): BoardWidget | undefined;
};

export type BoardWidgetFrameOwner = ReturnType<typeof createBoardWidgetFrame>;

const documentHidden = () => document.visibilityState === "hidden";
const themeMode = () => (document.documentElement.dataset["themeMode"] === "light" ? "light" : "dark");

/**
 * Everything around the frame of one widget: its address and theme, the messages it may send, its
 * tickets, and what is known about its failures. The code in the frame is not trusted, so a
 * message counts only when it comes from the window of this frame, and most of them only with the
 * origin of the sandbox or the secret that the frame got when it loaded.
 *
 * Port of createBoardWidgetFrame in ui/src/components/board/board-widget-frame.tsx.
 */
export function createBoardWidgetFrame(host: BoardWidgetFrameHost) {
  const changes = new EventStream<void>();
  const confirmation = createMcpAppConfirm();
  let initialTheme: "light" | "dark" = themeMode();
  let sandboxRequestUrl = "";
  let frameError = "";
  let linkFailureToast: AbortController | undefined;
  let frameElement: HTMLIFrameElement | undefined;
  let releaseTheme: (() => void) | undefined;
  let waiting = false;
  let sandboxUnreachable = false;
  let renderStalled = false;
  let frameFailureKey = "";
  let frameRefreshAttempts = 0;
  let frameProbeGeneration = 0;
  let boardHostNonce = "";
  let keyboardHostNonce = "";
  let lastFrameUrl = "";
  let sandboxOrigin = "";
  let sandboxHost: BoardWidgetSandboxHost | null = null;
  let contentVisible = false;
  let initialPaint = true;
  let stopMessages: (() => void) | undefined;
  let messageFrame: HTMLIFrameElement | undefined;
  let messagesConnected = false;
  let stopVisibility: (() => void) | undefined;

  const ticketRefresh = new BoardWidgetTicketRefresh(
    () => host.widget()?.viewTicket,
    () => host.active() && !documentHidden() && gatewayAvailable(),
  );

  function handleVisibilityChange(): void {
    if (documentHidden()) {
      ticketRefresh.reset();
    } else {
      ticketRefresh.schedule(host.widget(), host.refreshFrame());
    }
  }

  // ------------------------------------------------------------------------- Messages of the frame

  function handleWindowMessage(event: MessageEvent): void {
    if (!host.connected()) {
      return;
    }
    const frame = frameElement;
    if (!frame?.isConnected || event.source !== frame.contentWindow) {
      return;
    }
    if (!host.active()) {
      if (event.origin === sandboxOrigin) {
        sandboxHost?.handleMessage(event);
      }
      return;
    }
    const widget = host.widget();
    if (!widget) {
      return;
    }
    handleWidgetRequest(event, frame, widget);
    if (widget.viewTicket && event.origin === sandboxOrigin) {
      syncSandboxHost(frame, widget)?.handleMessage(event);
    }
  }

  function handleWidgetRequest(
    event: MessageEvent,
    frame: HTMLIFrameElement,
    widget: BoardWidget,
  ): void {
    // SAFETY: the members stay unknown, and each use below checks its type or its secret.
    const data = event.data as {
      type?: unknown;
      height?: unknown;
      deltaY?: unknown;
      nonce?: unknown;
    } | null;
    switch (data?.type) {
      case WIDGET_SIZE_MESSAGE_TYPE:
        if (isFiniteNumber(data.height) && data.height > 0) {
          host.reportContentHeight(widget.name, data.height);
        }
        break;
      case WIDGET_SCROLL_MESSAGE_TYPE:
        if (data.nonce === boardHostNonce && isFiniteNumber(data.deltaY) && data.deltaY !== 0) {
          host.scrollBy(data.deltaY);
        }
        break;
      case WIDGET_COMMAND_PALETTE_MESSAGE_TYPE:
        if (
          keyboardHostNonce &&
          data.nonce === keyboardHostNonce &&
          event.origin === sandboxOrigin &&
          document.activeElement === frame &&
          !document.openClawModalLayers?.size
        ) {
          window.dispatchEvent(new CustomEvent(COMMAND_PALETTE_OPEN_EVENT));
        }
        break;
    }
  }

  function releaseMessages(): void {
    stopMessages?.();
    stopMessages = undefined;
    messageFrame = undefined;
  }

  function syncMessages(): void {
    const frame = frameElement;
    if (!messagesConnected || !frame?.isConnected || !frame.contentWindow) {
      releaseMessages();
      return;
    }
    if (messageFrame !== frame) {
      releaseMessages();
      messageFrame = frame;
      stopMessages = observeWindowMessage(window, frame.contentWindow, handleWindowMessage);
    }
  }

  // ------------------------------------------------------------------------------- State and errors

  function gatewayAvailable(): boolean {
    const snapshot = host.context()?.gateway.snapshot;
    return !snapshot || isGatewayAvailable(snapshot);
  }

  /** The page of the widget can be read: also while the first connection is still being made. */
  function documentAvailable(): boolean {
    const snapshot = host.context()?.gateway.snapshot;
    return (
      gatewayAvailable() ||
      (snapshot?.phase === "connecting" &&
        !snapshot.hello &&
        (remainingBoardWidgetTicketTtlMs(host.widget() ?? {}) ?? 0) > 0)
    );
  }

  function clearLinkFailureToast(): void {
    linkFailureToast?.abort();
    linkFailureToast = undefined;
  }

  function stopWork(): void {
    confirmation.cancel();
    clearLinkFailureToast();
    stopVisibility?.();
    stopVisibility = undefined;
    ticketRefresh.reset();
  }

  function suspend(): void {
    stopWork();
    sandboxHost?.setActive(false);
  }

  function setError(error: string, notify = true): void {
    if (frameError !== error) {
      frameError = error;
      if (notify) {
        changes.emit();
      }
    }
  }

  function resetFailures(notify = true): void {
    confirmation.cancel();
    clearLinkFailureToast();
    waiting = false;
    sandboxUnreachable = false;
    renderStalled = false;
    contentVisible = false;
    initialPaint = false;
    frameProbeGeneration += 1;
    frameFailureKey = "";
    frameRefreshAttempts = 0;
    setError("", notify);
    sandboxHost?.reset();
  }

  function waitForConnection(): void {
    waiting = true;
    changes.emit();
  }

  // ------------------------------------------------------------------------------------- The sandbox

  function resolveSandboxFrameUrl(widget: BoardWidget): string | undefined {
    const gatewayUrl = host.context()?.gateway.connection.gatewayUrl;
    if (
      !widget.sandboxUrl ||
      !widget.sandboxPort ||
      !widget.viewTicket ||
      gatewayUrl === undefined
    ) {
      return undefined;
    }
    const url = new URL(
      resolveSandboxHostUrl(
        widget.sandboxUrl,
        widget.sandboxPort,
        widget.sandboxOrigin,
        gatewayUrl,
        window.location.origin,
      ),
    );
    if (url.href !== sandboxRequestUrl) {
      sandboxRequestUrl = url.href;
      initialTheme = themeMode();
      if (frameElement) {
        frameElement.style.colorScheme = initialTheme;
      }
    }
    // The theme in the address stays while the frame does, or it would load again.
    url.hash = `theme=${initialTheme}`;
    sandboxOrigin = url.origin;
    return url.href;
  }

  function sandboxHostOptions(
    frame: HTMLIFrameElement,
    widget: BoardWidget,
  ): ConstructorParameters<typeof BoardWidgetSandboxHost>[0] | undefined {
    const resolveFrameUrl = host.resolveFrameUrl();
    if (!resolveFrameUrl) {
      return undefined;
    }
    const context = host.context();
    const client = context?.gateway.snapshot.client;
    const connectionRevision = context?.gateway.connectionRevision;
    const hello = context?.gateway.snapshot.hello;
    /** An answer is worth nothing after the widget, its frame or the connection changed. */
    const questionIsCurrent = () => {
      const current = host.widget();
      const gateway = host.context()?.gateway;
      return (
        host.active() &&
        host.connected() &&
        gatewayAvailable() &&
        frame === frameElement &&
        frame.isConnected &&
        current?.name === widget.name &&
        current.revision === widget.revision &&
        current.viewGeneration === widget.viewGeneration &&
        gateway?.snapshot.client === client &&
        gateway?.connectionRevision === connectionRevision &&
        gateway?.snapshot.hello === hello
      );
    };
    return {
      frame,
      widget,
      bridgeEnabled: host.bridgeEnabled?.() ?? true,
      connected: !context || context.gateway.snapshot.phase === "connected",
      documentActive: documentAvailable(),
      sandboxOrigin,
      sandboxUrl: frame.src,
      sourceOrigin: resolveGatewayHttpOrigin(
        context?.gateway.connection.gatewayUrl ?? "",
        window.location.origin,
      ),
      controlUiBaseUrl: `${window.location.origin}${context?.basePath ?? ""}`,
      client: context?.gateway.snapshot.client ?? undefined,
      resolveFrameUrl,
      confirmPrompt: (text) =>
        confirmation.request({
          frame,
          title: widget.title || widget.name,
          text,
          kind: "message",
          isCurrent: questionIsCurrent,
        }),
      onLinkResult: (ok) => {
        if (ok) {
          clearLinkFailureToast();
          return;
        }
        const previous = linkFailureToast;
        linkFailureToast = new AbortController();
        showToast({
          severity: "error",
          message: t("board.widget.linkFailed"),
          signal: linkFailureToast.signal,
        });
        previous?.abort();
      },
      onFrameUrl: (url) => {
        lastFrameUrl = url;
      },
      onLoadFailed: () => {
        sandboxUnreachable = false;
        waitForConnection();
      },
      onUnauthorized: (currentWidget) => refreshFailedFrame(currentWidget),
      onReadyTimeout: () => {
        sandboxUnreachable = true;
        waitForConnection();
      },
      onPending: () => waitForConnection(),
      onLoaded: () => {
        waiting = false;
        sandboxUnreachable = false;
        contentVisible = false;
        frameFailureKey = "";
        frameRefreshAttempts = 0;
        setError("", false);
        changes.emit();
      },
      onRendered: () => {
        postBoardHostState(frame);
        waiting = false;
        sandboxUnreachable = false;
        renderStalled = false;
        setError("");
        initialPaint = false;
        contentVisible = true;
        changes.emit();
      },
      onError: (error) => {
        if (error instanceof WidgetRenderTimeoutError) {
          initialPaint = false;
          renderStalled = true;
          changes.emit();
        } else {
          setError(formatUiError(error));
        }
      },
    };
  }

  function updateSandboxHost(): void {
    const frame = frameElement;
    const widget = host.widget();
    if (
      !frame?.isConnected ||
      !widget ||
      !widget.sandboxUrl ||
      !widget.sandboxPort ||
      !widget.viewTicket
    ) {
      sandboxHost?.dispose();
      sandboxHost = null;
      return;
    }
    syncSandboxHost(frame, widget);
  }

  function syncSandboxHost(
    frame: HTMLIFrameElement,
    widget: BoardWidget,
  ): BoardWidgetSandboxHost | undefined {
    const options = sandboxHostOptions(frame, widget);
    if (!options) {
      return undefined;
    }
    const active = host.active() && documentAvailable();
    if (!active) {
      sandboxHost?.setActive(false);
    }
    if (!sandboxHost || sandboxHost.frame !== frame) {
      sandboxHost?.dispose();
      sandboxHost = new BoardWidgetSandboxHost(options);
    } else {
      sandboxHost.update(options);
    }
    sandboxHost.setActive(active);
    return sandboxHost;
  }

  // -------------------------------------------------------------------------- What the frame is told

  function postBoardHostState(frame: HTMLIFrameElement): void {
    releaseTheme?.();
    releaseTheme = registerWidgetThemeFrame(frame, sandboxOrigin || "*");
    boardHostNonce = generateUUID();
    keyboardHostNonce = sandboxOrigin ? generateUUID() : "";
    postWidgetTheme(frame, sandboxOrigin || "*");
    frame.contentWindow?.postMessage(
      { type: WIDGET_BOARD_HOST_MESSAGE_TYPE, nonce: boardHostNonce },
      sandboxOrigin || "*",
    );
    if (keyboardHostNonce) {
      frame.contentWindow?.postMessage(
        { type: WIDGET_SHORTCUT_HOST_MESSAGE_TYPE, nonce: keyboardHostNonce },
        sandboxOrigin,
      );
    }
  }

  // -------------------------------------------------------------------------------- Loading it again

  function refreshFailedFrame(widget: BoardWidget): void {
    if (!host.active()) {
      return;
    }
    frameProbeGeneration += 1;
    const failureKey = `${widget.name}:${widget.revision}`;
    if (frameFailureKey !== failureKey) {
      resetFailures(false);
      frameFailureKey = failureKey;
    }
    if (frameRefreshAttempts >= MAX_FRAME_REFRESH_ATTEMPTS) {
      setError(resolveBoardFrameFailureMessage(widget, sandboxOrigin));
      return;
    }
    const refreshFrame = host.refreshFrame();
    if (!refreshFrame) {
      setError(t("board.widget.frameResolverMissing"));
      return;
    }
    frameRefreshAttempts += 1;
    const refreshGeneration = frameProbeGeneration;
    void refreshFrame(widget.name).catch((error: unknown) => {
      const current = host.widget();
      if (
        host.connected() &&
        frameProbeGeneration === refreshGeneration &&
        current?.name === widget.name &&
        current.revision === widget.revision
      ) {
        setError(formatUiError(error));
      }
    });
    if (frameRefreshAttempts >= MAX_FRAME_REFRESH_ATTEMPTS) {
      setError(resolveBoardFrameFailureMessage(widget, sandboxOrigin));
    }
  }

  /** A frame does not say that it was refused, so the same address is asked once more. */
  function verifyAuthorization(event: Event, widget: BoardWidget): void {
    const frame = event.currentTarget;
    if (!(frame instanceof HTMLIFrameElement)) {
      return;
    }
    const src = frame.getAttribute("src") ?? "";
    if (!src.startsWith("/__openclaw__/board/")) {
      return;
    }
    const probeGeneration = ++frameProbeGeneration;
    const isCurrentProbe = () =>
      frame.isConnected &&
      frame.getAttribute("src") === src &&
      frameProbeGeneration === probeGeneration &&
      host.active() &&
      host.widget()?.name === widget.name &&
      host.widget()?.revision === widget.revision;
    void fetch(src, { cache: "no-store" })
      .then((response) => {
        if (!isCurrentProbe()) {
          return;
        }
        if (response.status === 401) {
          refreshFailedFrame(widget);
        } else if (response.ok) {
          resetFailures();
        }
      })
      .catch(() => {
        if (isCurrentProbe()) {
          refreshFailedFrame(widget);
        }
      });
  }

  function connect(): void {
    messagesConnected = true;
    syncMessages();
    if (host.active()) {
      stopVisibility ??= subscribeDocumentVisibility(document, handleVisibilityChange);
    }
  }

  return {
    confirmation,
    subscribe: (listener: () => void) => changes.subscribe(listener),
    get error() {
      return frameError;
    },
    /** There is something to see: the widget, a reason to wait, or an error. */
    get presentationReady(): boolean {
      return contentVisible || waiting || renderStalled || Boolean(frameError);
    },
    connect,
    disconnect(): void {
      releaseTheme?.();
      releaseTheme = undefined;
      frameProbeGeneration += 1;
      contentVisible = false;
      stopWork();
      messagesConnected = false;
      releaseMessages();
      sandboxHost?.dispose();
      sandboxHost = null;
    },
    /** After a change of the widget, the connection or its place on the page. */
    activityChanged(): void {
      if (!host.active()) {
        suspend();
        return;
      }
      connect();
      sandboxHost?.setActive(documentAvailable());
      if (frameElement?.isConnected) {
        postBoardHostState(frameElement);
      }
    },
    widgetChanged(previous: BoardWidget, current: BoardWidget | undefined): void {
      if (previous.name !== current?.name || previous.revision !== current?.revision) {
        resetFailures();
        return;
      }
      if (frameError) {
        const nextFrameUrl = host.resolveFrameUrl()?.(current.name, current.revision) ?? "";
        if (nextFrameUrl && nextFrameUrl !== lastFrameUrl) {
          setError("");
        }
      }
    },
    /** After every rendering that may concern the frame. */
    update(): void {
      confirmation.update();
      if (!host.active()) {
        suspend();
        return;
      }
      connect();
      ticketRefresh.schedule(host.widget(), host.refreshFrame());
      updateSandboxHost();
    },
    retryContent(): void {
      renderStalled = false;
      waiting = false;
      sandboxUnreachable = false;
      sandboxHost?.reset();
      changes.emit();
    },
    refreshFailedFrame,
    verifyAuthorization,
    postBoardHostState,
    bindFrame(frame: HTMLIFrameElement): void {
      releaseTheme?.();
      releaseTheme = undefined;
      frame.style.colorScheme = initialTheme;
      frameElement = frame;
    },
    frameConnected(frame: HTMLIFrameElement): () => void {
      syncMessages();
      return () => {
        if (messageFrame === frame) {
          releaseMessages();
        }
      };
    },
    /** What to draw. Throws when this widget must not or cannot be shown. */
    prepareView(widget: BoardWidget) {
      const resolveFrameUrl = host.resolveFrameUrl();
      if (!resolveFrameUrl) {
        throw new Error(t("board.widget.frameResolverMissing"));
      }
      const src = resolveFrameUrl(widget.name, widget.revision);
      lastFrameUrl = src;
      const sandboxSrc = resolveSandboxFrameUrl(widget);
      if (!sandboxSrc && (widget.sandboxUrl || widget.sandboxPort || widget.viewTicket)) {
        throw new BoardWidgetSandboxUnavailableError(t("board.widget.sandboxUnavailable"));
      }
      return {
        src,
        sandboxSrc,
        visible: contentVisible,
        painting: initialPaint && !waiting && !renderStalled,
        waiting,
        sandboxUnreachable: sandboxUnreachable && derivedRemoteSandboxOrigin(widget, sandboxOrigin),
        stalled: renderStalled,
        covered: host.loadingCovered?.() ?? false,
      };
    },
    /** A dialog above the frame closed and gave the focus back to it. */
    restoreFocus(event: Event): void {
      const frame = event.currentTarget;
      if (
        frame instanceof HTMLIFrameElement &&
        host.active() &&
        document.activeElement === frame &&
        keyboardHostNonce
      ) {
        frame.contentWindow?.postMessage(
          { type: WIDGET_SHORTCUT_FOCUS_MESSAGE_TYPE, nonce: keyboardHostNonce },
          sandboxOrigin,
        );
      }
    },
    handleFrameError(widget: BoardWidget): void {
      if (sandboxHost) {
        sandboxHost.handleFrameError();
      } else {
        refreshFailedFrame(widget);
      }
    },
  };
}

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
