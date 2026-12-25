import { TestBed } from "@angular/core/testing";
import { ConnectErrorDetailCodes as Codes } from "@openclaw/gateway-protocol/connect-error-details";
import { loadDeviceAuthToken, loadOrCreateDeviceIdentity } from "@ui/lib/nodes/index.ts";
import type { LoginConnectionState } from "../root/login-connection";
import { canPairBrowserWithGateway } from "./can-pair-browser";
import { BROWSER_PAIR_CARD } from "./login-gate";
import { mountGate, type MountedGate } from "./testing/mount-gate";

const command = "openclaw pair work:ABCD-EFGH";
const started = { requestId: "request-1", code: "ABCDEFGH", command, expiresAtMs: 0 };
const approved = {
  status: "approved",
  deviceToken: "device-token",
  role: "operator",
  scopes: ["operator.admin", "operator.read"],
};
const gatewayUrl = `ws://${window.location.host}`;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

type Reply = () => Response | Promise<Response>;
const replies = { start: vi.fn<Reply>(), collect: vi.fn<Reply>(), cancel: vi.fn<Reply>() };
const hero = ".login-gate__command--hero code";

function until(check: () => void) {
  return vi.waitFor(() => {
    TestBed.tick();
    check();
  });
}

async function openCard(state: Partial<LoginConnectionState> = {}) {
  const gate = mountGate({ gatewayUrl, ...state });
  gate.part("browser-pair-start").click();
  await until(() => gate.part("browser-pair-get"));
  return gate;
}

/** The person has the code, and the gateway holds its first answer back. */
async function openWaiting(state: Partial<LoginConnectionState> = {}) {
  const held = Promise.withResolvers<Response>();
  replies.collect.mockReturnValueOnce(held.promise);
  const gate = await openCard(state);
  expect(gate.find("#login-gate-url")).toBeNull();
  gate.part("browser-pair-get").click();
  await until(() => {
    expect(gate.text(hero)).toBe(command);
    expect(replies.collect).toHaveBeenCalledOnce();
  });
  return { gate, approve: () => held.resolve(json(approved)) };
}

async function expectRetired(gate: MountedGate, approve: () => void) {
  vi.useFakeTimers();
  approve();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(gate.calls.connectPaired).not.toHaveBeenCalled();
  expect(replies.collect).toHaveBeenCalledOnce();
}

beforeEach(() => {
  replies.start.mockReset().mockImplementation(() => json(started));
  replies.collect.mockReset().mockImplementation(() => json(approved));
  replies.cancel.mockReset().mockImplementation(() => json({ status: "cancelled" }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const action = (["start", "collect", "cancel"] as const).find((name) =>
        url.endsWith(`/__openclaw__/browser-pair/${name}`),
      );
      if (!action) {
        throw new Error(`Unexpected request to ${url}`);
      }
      return replies[action]();
    }),
  );
});

afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  Reflect.deleteProperty(navigator, "locks");
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("canPairBrowserWithGateway", () => {
  it("accepts only the Gateway serving this page", () => {
    expect(window.location.protocol).toBe("http:");
    expect(canPairBrowserWithGateway(gatewayUrl, "")).toBe(true);
    expect(canPairBrowserWithGateway(`${gatewayUrl}/team/`, "/team")).toBe(true);
    expect(canPairBrowserWithGateway(`${gatewayUrl}/other`, "/team")).toBe(false);
    expect(canPairBrowserWithGateway(gatewayUrl, "/team")).toBe(false);
    expect(canPairBrowserWithGateway("wss://other.example", "")).toBe(false);
    expect(canPairBrowserWithGateway(`wss://${window.location.host}`, "")).toBe(false);
    expect(canPairBrowserWithGateway(`http://${window.location.host}`, "")).toBe(false);
    expect(canPairBrowserWithGateway("", "")).toBe(false);
  });

  it("refuses remote ingress and embedded ID transport", () => {
    const root = document.documentElement;
    root.setAttribute("data-openclaw-remote-ingress", "true");
    try {
      expect(canPairBrowserWithGateway(gatewayUrl, "")).toBe(false);
    } finally {
      root.removeAttribute("data-openclaw-remote-ingress");
    }
    root.setAttribute("data-openclaw-id-enabled", "true");
    root.setAttribute("data-openclaw-control-ui-base-path", "");
    vi.stubGlobal("__openclawTransport", {});
    try {
      expect(canPairBrowserWithGateway(gatewayUrl, "")).toBe(false);
    } finally {
      root.removeAttribute("data-openclaw-id-enabled");
      root.removeAttribute("data-openclaw-control-ui-base-path");
    }
  });
});

describe("pairing this browser from the login page", () => {
  it("is offered only for the Gateway serving this page", () => {
    const gate = mountGate({ gatewayUrl });
    expect(gate.text(".login-gate__browser-pair-start")).toBe("Pair with a code instead");
    gate.patch({ gatewayUrl: "wss://other.example" });
    expect(gate.find(".login-gate__browser-pair-start")).toBeNull();
  });

  it.each([
    [Codes.AUTH_DEVICE_TOKEN_STALE, "The Gateway secret changed"],
    [Codes.AUTH_DEVICE_TOKEN_LEGACY, "This browser’s pairing is out of date"],
  ])("is what %s recommends, not a new token", async (lastErrorCode, title) => {
    const gate = await openCard({ lastError: "Pair this browser again.", lastErrorCode });
    expect(gate.text(".login-gate__browser-pair-get")).toBe("Get a code");
    gate.part("browser-pair-back").click();
    TestBed.tick();
    expect(gate.element.textContent).toContain(title);
    expect(gate.element.textContent).toContain("Pair this browser again to reconnect.");
    expect(gate.element.textContent).not.toMatch(/devices rotate|--generate-gateway-token/u);
  });

  it("waits through other changes, then connects to the Gateway that issued the code", async () => {
    const { gate, approve } = await openWaiting();
    expect(gate.text(".login-gate__hero-label")).toBe("Run on the computer running OpenClaw");
    expect(gate.text(".login-gate__lede")).toContain("Never share the code");
    expect(gate.find("app-spinner")).not.toBeNull();
    gate.patch({ hasToken: true });
    approve();
    await until(() => expect(gate.calls.connectPaired).toHaveBeenCalledExactlyOnceWith(gatewayUrl));
    const { deviceId } = await loadOrCreateDeviceIdentity();
    expect(loadDeviceAuthToken({ deviceId, gatewayUrl, role: "operator" })).toMatchObject({
      token: "device-token",
    });
    expect(gate.find("#login-gate-url")).not.toBeNull();
  });

  it("says that it retries with the same code while the Gateway does not answer", async () => {
    replies.collect.mockImplementation(() => json({ error: "synthetic" }, 503));
    const gate = await openCard();
    gate.part("browser-pair-get").click();
    await until(() =>
      expect(gate.text(".login-gate__progress")).toBe(
        "Couldn’t check for approval. Retrying with the same code.",
      ),
    );
    expect(gate.text(hero)).toBe(command);
    expect(gate.find("app-spinner")).not.toBeNull();
    expect(replies.start).toHaveBeenCalledOnce();
  });

  it("ends when the Gateway address is replaced from outside", async () => {
    const { gate, approve } = await openWaiting();
    gate.patch({ gatewayUrl: `${gatewayUrl}/replaced` });
    expect(gate.find(hero)).toBeNull();
    await expectRetired(gate, approve);
  });

  it("does not come back while somebody types the address of this Gateway again", async () => {
    const gate = await openCard();
    gate.patch({ gatewayUrl: "wss://other.example" });
    expect(gate.find(".login-gate__browser-pair-get")).toBeNull();
    gate.type("login-gate-url", gatewayUrl);
    expect(gate.find("#login-gate-url")).not.toBeNull();
    expect(gate.find(".login-gate__browser-pair-start")).not.toBeNull();
  });

  it.each([
    ["the form", {}],
    ["the status view", { lastError: "pairing required", lastErrorCode: Codes.PAIRING_REQUIRED }],
  ])("goes back to %s", async (_name, state) => {
    const { gate, approve } = await openWaiting(state);
    gate.part("browser-pair-back").click();
    TestBed.tick();
    const status = gate.find('.login-gate__body[data-kind="pairing-required"]');
    expect(status !== null).toBe("lastError" in state);
    expect(gate.find("#login-gate-url")).not.toBeNull();
    await expectRetired(gate, approve);
  });

  it("keeps the keyboard where the person is", async () => {
    const gate = mountGate({ gatewayUrl });
    const active = () => document.activeElement;
    gate.part("browser-pair-start").focus();
    gate.part("browser-pair-start").click();
    await until(() => expect(active()).toBe(gate.part("heading")));
    expect(active()?.textContent).toBe("Pair this browser");
    gate.part("browser-pair-back").focus();
    gate.part("browser-pair-back").click();
    await until(() => expect(active()).toBe(gate.part("browser-pair-start")));

    // Not when the person is somewhere else.
    gate.part("browser-pair-start").click();
    const elsewhere = document.body.appendChild(document.createElement("input"));
    elsewhere.focus();
    await until(() => gate.part("browser-pair-get"));
    gate.part("browser-pair-back").click();
    await until(() => gate.part("browser-pair-start"));
    await Promise.resolve();
    expect(active()).toBe(elsewhere);
  });

  it("stops asking when the page goes away", async () => {
    const { gate, approve } = await openWaiting();
    gate.fixture.destroy();
    await expectRetired(gate, approve);
  });

  it("keeps a failed withdrawal visible with a retry", async () => {
    const { gate, approve } = await openWaiting();
    const withdrawal = Promise.withResolvers<Response>();
    replies.cancel.mockReturnValueOnce(withdrawal.promise);
    const cancel = gate.button("Cancel") as HTMLElement & { disabled: boolean };
    cancel.click();
    await until(() => {
      expect(gate.element.textContent).toContain("Withdrawing the request");
      expect(replies.cancel).toHaveBeenCalledOnce();
    });
    expect(cancel.disabled).toBe(true);
    expect(gate.text(hero)).toBe(command);

    withdrawal.reject(new Error("offline"));
    await until(() =>
      expect(gate.text(".login-gate__progress")?.trim()).toBe(
        "Your pairing request might still be open or already approved. Choose Retry cancellation to try withdrawing it again.",
      ),
    );
    expect(gate.find("app-spinner")).toBeNull();
    gate.button("Retry cancellation").click();
    await until(() => expect(gate.element.textContent).toContain("Pairing request withdrawn"));
    expect(gate.find(hero)).toBeNull();
    await expectRetired(gate, approve);
  });

  it("connects only after Continue when the approval was faster than Cancel", async () => {
    const { gate, approve } = await openWaiting();
    replies.cancel.mockImplementationOnce(() => json({ status: "approved" }));
    gate.button("Cancel").click();
    await until(() =>
      expect(gate.text(".login-gate__progress")?.trim()).toBe(
        "The pairing request was already approved, so Cancel didn’t remove access. Choose Continue to connect.",
      ),
    );
    approve();
    await Promise.resolve();
    expect(gate.calls.connectPaired).not.toHaveBeenCalled();
    gate.button("Continue").click();
    await until(() => expect(gate.calls.connectPaired).toHaveBeenCalledExactlyOnceWith(gatewayUrl));
  });

  it.each([
    {
      name: "is declined",
      prepare: () => replies.collect.mockImplementation(() => json({ status: "rejected" })),
      message:
        "An OpenClaw administrator declined this pairing request. Check with them before choosing Retry.",
    },
    {
      name: "expires",
      prepare: () => replies.collect.mockImplementation(() => json({ error: "not_found" }, 404)),
      message: "This pairing code no longer works. Choose Retry to request another one.",
    },
    {
      name: "meets a busy Gateway",
      prepare: () => replies.start.mockImplementation(() => json({ error: "capacity" }, 429)),
      message: "Too many pairing requests right now. Wait before choosing Retry.",
    },
    {
      name: "needs a verified sign-in",
      prepare: () =>
        replies.start.mockImplementation(() => json({ error: "identity_required" }, 409)),
      message:
        "This Gateway requires a sign-in that verifies who you are. Ask an admin how to sign in.",
    },
    {
      name: "does not reach the Gateway",
      prepare: () => replies.start.mockRejectedValue(new TypeError("Synthetic failure")),
      message:
        "Couldn’t get a pairing code. Choose Retry, or choose Back to sign-in to use a different method.",
    },
    {
      name: "has no identity for this browser",
      prepare: () =>
        Object.defineProperty(navigator, "locks", {
          configurable: true,
          value: {
            request: async (_name: string, callback: () => Promise<unknown>) => {
              await callback();
              throw new Error("Identity unavailable");
            },
          },
        }),
      message: "This browser couldn’t get ready for pairing. Choose Retry to try again.",
    },
  ])("says how to go on when pairing $name", async ({ prepare, message }) => {
    prepare();
    const gate = await openCard();
    gate.part("browser-pair-get").click();
    await until(() => expect(gate.text(".login-gate__failure-summary")).toBe(message));
    expect(gate.text(".login-gate__browser-pair-get")).toBe("Retry");
    expect(gate.text(".login-gate__browser-pair-back")).toBe("Back to sign-in");
    expect(gate.find(hero)).toBeNull();
  });

  it("offers a retry when its code does not load, and the form when that is closed", async () => {
    const load = vi.fn(() => Promise.reject(new Error("synthetic load failure")));
    TestBed.configureTestingModule({ providers: [{ provide: BROWSER_PAIR_CARD, useValue: load }] });
    const gate = mountGate({ gatewayUrl });
    const press = (text: string) =>
      [...gate.element.querySelectorAll<HTMLElement>("app-lazy-view-error button")]
        .find((candidate) => candidate.textContent?.trim() === text)!
        .click();
    gate.part("browser-pair-start").click();
    TestBed.tick();
    expect(gate.find("#login-gate-url")).not.toBeNull();
    await until(() => expect(gate.find("app-lazy-view-error")).not.toBeNull());
    press("Retry");
    await until(() => expect(load).toHaveBeenCalledTimes(2));
    await until(() => expect(gate.find("app-lazy-view-error")).not.toBeNull());
    press("Close");
    TestBed.tick();
    expect(gate.find("app-lazy-view-error")).toBeNull();
    expect(gate.find("#login-gate-url")).not.toBeNull();
  });
});
