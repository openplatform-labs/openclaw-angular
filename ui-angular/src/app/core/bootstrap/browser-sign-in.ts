import { signal, type Signal } from "@angular/core";
import { CONTROL_UI_BOOTSTRAP_CONFIG_PATH } from "@openclaw-src/gateway/control-ui-bootstrap-contract.ts";
import { GATEWAY_HTTP_AUTHORIZATION } from "@openclaw/gateway-protocol/server-capabilities";
import { probeGatewayReachability } from "@ui/api/gateway-browser-socket.ts";
import { normalizeBasePath } from "@ui/app-route-paths.ts";
import {
  bindBrowserHttpAuthorization,
  bindBrowserHttpFailures,
  notifyBrowserAuthRestored,
} from "@ui/app/browser-http.ts";
import {
  fetchWithControlUiAuth,
  resolveControlUiAuthCandidates,
  type ControlUiAuthSource,
} from "@ui/app/control-ui-auth.ts";
import { registerControlUiReloadGuard } from "@ui/app/document-reload-guard.ts";
import { webKitHostWindow } from "@ui/app/native-webkit-bridge.ts";
import { isGatewayCapabilityAdvertised } from "@ui/lib/gateway-methods.ts";
import { openExternalUrlSafe } from "@ui/lib/open-external-url.ts";
import { listen } from "@ui/lib/reactive/listener.ts";

const MIN_PROBE_INTERVAL_MS = 30_000;
const PROBE_TIMEOUT_MS = 5_000;
const RENEWAL_TIMEOUT_MS = 10_000;

/** The texts are `connection.browserSignIn.*`. */
export type BrowserSignInDialog = {
  /** The sign-in page was opened, so the dialog also offers to check again. */
  readonly openedSignIn: boolean;
  readonly checking: boolean;
  readonly result: "unavailable" | "sign-in" | undefined;
};

export type BrowserSignIn = {
  /** Null while no dialog is wanted. */
  readonly dialog: Signal<BrowserSignInDialog | null>;
  signIn(): Promise<void>;
  /** Asks the server again without waiting for the minimum time between checks. */
  check(): Promise<void>;
  /** Hides the dialog until access was restored once. */
  dismiss(): void;
  dispose(): void;
};

/**
 * Notices that a proxy in front of the gateway signed the browser out, renews the session silently
 * where that works, and otherwise asks for a sign-in. The page never navigates away. It also decides
 * how requests to the gateway's own server carry the credential.
 */
export function startBrowserSignInRecovery(
  resourceBasePath: string,
  getAuth: () => ControlUiAuthSource = () => ({}),
): BrowserSignIn {
  const root = new URL(`${normalizeBasePath(resourceBasePath)}/`, window.location.origin);
  const probeUrl = new URL(CONTROL_UI_BOOTSTRAP_CONFIG_PATH.slice(1), root);
  const lifetime = new AbortController();
  const dialog = signal<BrowserSignInDialog | null>(null);
  let pending: Promise<void> | undefined;
  let lastProbeAt = Number.NEGATIVE_INFINITY;
  let signInRequired = false;
  let dismissed = false;
  let openedSignIn = false;
  let result: BrowserSignInDialog["result"];

  const view = () => ({ openedSignIn, checking: pending !== undefined, result });
  const updateDialog = () => {
    if (dialog()) {
      dialog.set(view());
    }
  };
  const showDialog = () => {
    if (!dialog() && !dismissed && !lifetime.signal.aborted) {
      dialog.set(view());
    }
  };

  const probeSignal = () =>
    AbortSignal.any([lifetime.signal, AbortSignal.timeout(PROBE_TIMEOUT_MS)]);

  const probeAccess = async (candidates: string[], isCurrent: () => boolean): Promise<void> => {
    const probe = async () => {
      const signal = probeSignal();
      const init = {
        method: "HEAD",
        credentials: "same-origin",
        cache: "no-store",
        redirect: "manual",
        signal,
      } satisfies RequestInit;
      try {
        return await fetchWithControlUiAuth(probeUrl.href, init, candidates, isCurrent);
      } catch (error) {
        signal.throwIfAborted();
        if (!isCurrent()) {
          throw error;
        }
        // A credential must not follow a redirect to the sign-in page, so only this one may see it.
        return fetch(probeUrl.href, init);
      }
    };
    let response = await probe();
    if (!isCurrent()) {
      return;
    }
    if (response.type === "opaqueredirect" && !signInRequired) {
      signInRequired = true;
      await renewBrowserSession(probeUrl, lifetime.signal);
      if (!isCurrent()) {
        return;
      }
      response = await probe();
    }
    const refused =
      response.type === "opaqueredirect" ||
      ((response.status === 401 || response.status === 403) &&
        (await probeGatewayReachability(root.href, probeSignal())) === "access-denied");
    if (!isCurrent()) {
      return;
    }
    if (refused) {
      signInRequired = true;
      result = openedSignIn ? "sign-in" : undefined;
      showDialog();
    } else if (
      response.ok &&
      response.headers.get("content-type")?.split(";")[0]?.trim() === "application/json"
    ) {
      const recovered = signInRequired;
      signInRequired = false;
      dismissed = false;
      openedSignIn = false;
      dialog.set(null);
      if (recovered) {
        notifyBrowserAuthRestored();
      }
    } else {
      result = "unavailable";
    }
  };

  const check = (explicit = false): Promise<void> | undefined => {
    if (
      lifetime.signal.aborted ||
      pending ||
      (!explicit && Date.now() - lastProbeAt < MIN_PROBE_INTERVAL_MS)
    ) {
      return pending;
    }
    lastProbeAt = Date.now();
    const candidates = resolveControlUiAuthCandidates(getAuth());
    const isCurrent = () => {
      const current = resolveControlUiAuthCandidates(getAuth());
      return (
        !lifetime.signal.aborted &&
        current.length === candidates.length &&
        current.every((candidate, index) => candidate === candidates[index])
      );
    };
    pending = probeAccess(candidates, isCurrent)
      .catch(() => {
        if (isCurrent()) {
          result = "unavailable";
        }
      })
      .finally(() => {
        pending = undefined;
        updateDialog();
      });
    updateDialog();
    return pending;
  };

  const recheckWhenRequired = () => {
    if (signInRequired) {
      void check(true);
    }
  };
  const stops = [
    bindBrowserHttpAuthorization(root, () => {
      const source = getAuth();
      if (source.hello) {
        return isGatewayCapabilityAdvertised(source, GATEWAY_HTTP_AUTHORIZATION) === true;
      }
      return resolveControlUiAuthCandidates(source).length > 0 ? null : undefined;
    }),
    registerControlUiReloadGuard(
      () => !pending && !signInRequired,
      () => {
        if (signInRequired) {
          showDialog();
        }
      },
    ),
    bindBrowserHttpFailures(
      (url) => {
        const request = url === null ? root : URL.parse(url, window.location.href);
        if (request?.origin === root.origin && request.pathname.startsWith(root.pathname)) {
          void check();
        }
      },
      () => pending,
    ),
    listen(window, "focus", recheckWhenRequired),
    listen(document, "visibilitychange", () => {
      if (document.visibilityState === "visible") {
        recheckWhenRequired();
      }
    }),
  ];
  const { serviceWorker } = navigator;
  if (serviceWorker) {
    stops.push(
      listen(serviceWorker, "message", (event: MessageEvent) => {
        if (
          serviceWorker.controller &&
          event.source === serviceWorker.controller &&
          event.data?.type === "openclaw-http-request-failed"
        ) {
          void check();
        }
      }),
    );
  }

  return {
    dialog: dialog.asReadonly(),
    async signIn() {
      if (webKitHostWindow()?.webkit?.messageHandlers?.openclawGateways) {
        const { nativeGatewaysCapability } = await import("@ui/app/native-gateways.runtime.ts");
        if (lifetime.signal.aborted || dismissed) {
          return;
        }
        const native = nativeGatewaysCapability();
        const currentId = native?.snapshot?.currentId;
        if (native?.reconnect && currentId) {
          native.reconnect(currentId);
          return;
        }
      }
      openedSignIn = true;
      result = undefined;
      openExternalUrlSafe(root.href);
      updateDialog();
    },
    async check() {
      await check(true);
    },
    dismiss() {
      if (dialog()) {
        dismissed = true;
        dialog.set(null);
      }
    },
    dispose() {
      lifetime.abort();
      dialog.set(null);
      for (const stop of stops) {
        stop();
      }
    },
  };
}

/** A hidden, script-free frame lets the proxy refresh its cookies without leaving the page. */
function renewBrowserSession(url: URL, signal: AbortSignal): Promise<void> {
  if (signal.aborted) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const frame = document.createElement("iframe");
    frame.hidden = true;
    frame.setAttribute("sandbox", "allow-same-origin");
    frame.referrerPolicy = "no-referrer";
    frame.src = url.href;
    const finish = () => {
      window.clearTimeout(timeout);
      for (const stop of stops) {
        stop();
      }
      frame.remove();
      resolve();
    };
    const timeout = window.setTimeout(finish, RENEWAL_TIMEOUT_MS);
    const stops = [
      listen(frame, "load", finish, { once: true }),
      listen(frame, "error", finish, { once: true }),
      listen(signal, "abort", finish, { once: true }),
    ];
    document.body.append(frame);
  });
}
