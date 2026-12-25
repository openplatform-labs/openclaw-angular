import { fetchControlUiResource, subscribeBrowserAuthRestored } from "@ui/app/browser-http.ts";
import type { ControlUiAuthSource } from "@ui/app/control-ui-auth.ts";
import { canReloadControlUiDocument } from "@ui/app/document-reload-guard.ts";
import { startBrowserSignInRecovery, type BrowserSignIn } from "./browser-sign-in";

const json = () => new Response(null, { headers: { "content-type": "application/json" } });

function redirectResponse(): Response {
  return Object.defineProperty(new Response(null, { status: 302 }), "type", {
    value: "opaqueredirect",
  });
}

let now: number;
let auth: ControlUiAuthSource;
let restored: ReturnType<typeof vi.fn<() => void>>;
let recovery: BrowserSignIn;
let stopRestored: () => void;

beforeEach(() => {
  now = 100_000;
  auth = {};
  vi.spyOn(Date, "now").mockImplementation(() => now);
  recovery = startBrowserSignInRecovery("/nested", () => auth);
  restored = vi.fn();
  stopRestored = subscribeBrowserAuthRestored(restored);
});

afterEach(() => {
  recovery.dispose();
  stopRestored();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Every ordinary read fails, as behind an expired proxy session. `probe` answers the checks. */
function signedOut(probe: (init: RequestInit) => Response | Promise<Response> = redirectResponse) {
  const load = vi.fn(async (_url: RequestInfo | URL, init: RequestInit = {}) => {
    if (init.method === "HEAD") {
      return probe(init);
    }
    throw new TypeError("Failed to fetch");
  });
  vi.stubGlobal("fetch", load);
  return {
    probes: () => load.mock.calls.filter(([, init]) => init?.method === "HEAD"),
  };
}

const failedRead = (path = "/nested/image") =>
  expect(fetchControlUiResource(path)).rejects.toThrow("Failed to fetch");
const frame = () => document.querySelector("iframe");

async function finishRenewal() {
  await vi.waitFor(() => expect(frame()).not.toBeNull());
  expect(frame()?.getAttribute("sandbox")).toBe("allow-same-origin");
  expect(frame()?.src).toBe(`${window.location.origin}/nested/control-ui-config.json`);
  frame()?.dispatchEvent(new Event("load"));
}

async function askForSignIn() {
  await failedRead();
  await finishRenewal();
  await vi.waitFor(() => expect(recovery.dialog()).not.toBeNull());
  await vi.waitFor(() => expect(recovery.dialog()?.checking).toBe(false));
}

it("renews the session silently, then asks, then recovers when the reader returns", async () => {
  let signedIn = false;
  const { probes } = signedOut(() => (signedIn ? json() : redirectResponse()));
  const opened = vi.spyOn(window, "open").mockReturnValue(null);
  const address = window.location.href;
  await askForSignIn();
  expect(probes()).toHaveLength(2);
  expect(recovery.dialog()).toEqual({ openedSignIn: false, checking: false, result: undefined });

  await recovery.signIn();
  expect(opened).toHaveBeenCalledExactlyOnceWith(
    `${window.location.origin}/nested/`,
    "_blank",
    "noopener,noreferrer",
  );
  expect(recovery.dialog()?.openedSignIn).toBe(true);
  const checking = recovery.check();
  expect(recovery.dialog()?.checking).toBe(true);
  await checking;
  expect(recovery.dialog()).toEqual({ openedSignIn: true, checking: false, result: "sign-in" });
  expect(restored).not.toHaveBeenCalled();

  signedIn = true;
  window.dispatchEvent(new Event("focus"));
  await vi.waitFor(() => expect(restored).toHaveBeenCalledOnce());
  expect(recovery.dialog()).toBeNull();
  expect(window.location.href).toBe(address);
});

it("needs no dialog when the silent renewal works", async () => {
  let renewed = false;
  signedOut(() => (renewed ? json() : redirectResponse()));
  await failedRead();
  await vi.waitFor(() => expect(frame()).not.toBeNull());
  renewed = true;
  await finishRenewal();
  await vi.waitFor(() => expect(restored).toHaveBeenCalledOnce());
  expect(recovery.dialog()).toBeNull();
});

it("lets the native app reconnect instead of opening a page", async () => {
  const postMessage = vi.fn();
  vi.stubGlobal("webkit", { messageHandlers: { openclawGateways: { postMessage } } });
  vi.stubGlobal("__OPENCLAW_NATIVE_GATEWAYS__", { currentId: "profile:example", gateways: [] });
  const opened = vi.spyOn(window, "open").mockReturnValue(null);
  signedOut();
  await askForSignIn();
  await recovery.signIn();
  expect(postMessage).toHaveBeenCalledExactlyOnceWith({ type: "reconnect", id: "profile:example" });
  expect(opened).not.toHaveBeenCalled();
  expect(recovery.dialog()?.openedSignIn).toBe(false);
});

it("sends a credential only with a request that refuses redirects", async () => {
  auth = { settings: { token: "secret" } };
  const seen: { credential: boolean; redirect: RequestRedirect | undefined }[] = [];
  signedOut((init) => {
    const credential = [...new Headers(init.headers).values()].some((value) =>
      value.includes("secret"),
    );
    seen.push({ credential, redirect: init.redirect });
    if (credential) {
      throw new TypeError("Redirect blocked");
    }
    return redirectResponse();
  });
  await askForSignIn();
  expect(seen).toEqual([
    { credential: true, redirect: "error" },
    { credential: false, redirect: "manual" },
    { credential: true, redirect: "error" },
    { credential: false, redirect: "manual" },
  ]);
});

it("discards a check whose credential was replaced", async () => {
  auth = { settings: { token: "original" } };
  const late = Promise.withResolvers<Response>();
  let count = 0;
  signedOut(() => (++count <= 2 ? redirectResponse() : count === 3 ? late.promise : json()));
  await askForSignIn();
  const checking = recovery.check();
  auth = { settings: { token: "replacement" } };
  late.resolve(json());
  await checking;
  expect(restored).not.toHaveBeenCalled();
  expect(recovery.dialog()).not.toBeNull();
  await recovery.check();
  expect(restored).toHaveBeenCalledOnce();
});

it("stays quiet after it was dismissed, until access was restored", async () => {
  let signedIn = false;
  signedOut(() => (signedIn ? json() : redirectResponse()));
  await askForSignIn();
  recovery.dismiss();
  expect(recovery.dialog()).toBeNull();
  now += 30_001;
  await failedRead();
  await recovery.check();
  expect(recovery.dialog()).toBeNull();
  expect(frame()).toBeNull();

  signedIn = true;
  await recovery.check();
  signedIn = false;
  now += 30_001;
  await askForSignIn();
  expect(recovery.dialog()).not.toBeNull();
});

it("blocks a reload of the page while access is unknown or missing", async () => {
  const probe = Promise.withResolvers<Response>();
  let signedIn = false;
  signedOut(() => (signedIn ? json() : probe.promise));
  expect(canReloadControlUiDocument()).toBe(true);
  await failedRead();
  expect(canReloadControlUiDocument()).toBe(false);
  probe.resolve(redirectResponse());
  await finishRenewal();
  await vi.waitFor(() => expect(recovery.dialog()).not.toBeNull());
  expect(canReloadControlUiDocument()).toBe(false);
  signedIn = true;
  await vi.waitFor(() => expect(recovery.dialog()?.checking).toBe(false));
  await recovery.check();
  expect(canReloadControlUiDocument()).toBe(true);
});

it.each(["offline", "gateway credential"])("does not ask because of a failed %s", async (cause) => {
  const { probes } = signedOut(() => {
    if (cause === "offline") {
      throw new TypeError("Failed to fetch");
    }
    return new Response(null, { status: 401, headers: { "content-type": "text/html" } });
  });
  await failedRead();
  await recovery.check();
  expect(probes().length).toBeGreaterThan(0);
  expect(recovery.dialog()).toBeNull();
});

it("asks at most every 30 seconds, and only about its own server path", async () => {
  const { probes } = signedOut(() => new Response(null, { status: 503 }));
  await failedRead();
  await vi.waitFor(() => expect(canReloadControlUiDocument()).toBe(true));
  await failedRead();
  now += 30_001;
  await Promise.allSettled([
    fetchControlUiResource("https://external.example/file"),
    fetchControlUiResource("/nested-other/file"),
    fetchControlUiResource("/nested/file", { signal: AbortSignal.abort() }),
  ]);
  expect(probes()).toHaveLength(1);
  await failedRead();
  expect(probes()).toHaveLength(2);
});

it.each(["timeout", "end of the application"])("removes the renewal frame on %s", async (cause) => {
  vi.useFakeTimers();
  const { probes } = signedOut();
  await failedRead();
  await vi.advanceTimersByTimeAsync(0);
  expect(frame()).not.toBeNull();
  if (cause !== "timeout") {
    recovery.dispose();
  }
  await vi.advanceTimersByTimeAsync(10_000);
  expect(frame()).toBeNull();
  expect(probes()).toHaveLength(cause === "timeout" ? 2 : 1);
  expect(recovery.dialog() === null).toBe(cause !== "timeout");
});
