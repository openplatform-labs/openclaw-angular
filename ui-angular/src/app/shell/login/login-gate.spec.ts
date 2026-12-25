import { TestBed } from "@angular/core/testing";
import { ConnectErrorDetailCodes as Codes } from "@openclaw/gateway-protocol/connect-error-details";
import { resolveThemeBranding } from "@openclaw/gateway-protocol/theme";
import { registerControlUiReloadGuard } from "@ui/app/document-reload-guard.ts";
import { setCurrentThemeBranding } from "@ui/app/theme-branding.ts";
import { showToast } from "@ui/lib/toast.ts";
import { mountGate, type MountedGate } from "./testing/mount-gate";

const fail = (lastError: string, lastErrorCode: string | null = null, secret = "") =>
  mountGate({ lastError, lastErrorCode, secret });
const title = ".login-gate__failure-title";
const summary = ".login-gate__failure-summary";

const setupCode = btoa(
  JSON.stringify({ url: "wss://gateway.example", bootstrapToken: "synthetic-bootstrap-token" }),
).replace(/[=]+$/gu, "");

function clipboard(writeText = vi.fn().mockResolvedValue(undefined)) {
  const execCommand = vi.fn(() => false);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  Object.defineProperty(document, "execCommand", { configurable: true, value: execCommand });
  return { writeText, execCommand };
}

const copyButtons = (gate: MountedGate) => [
  ...gate.element.querySelectorAll<HTMLButtonElement>(
    ".login-gate__failure-steps app-copy-button button",
  ),
];

afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  setCurrentThemeBranding(resolveThemeBranding(undefined));
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, "execCommand");
});

describe("the login page before a failure", () => {
  it("shows the form, and the help only on request", () => {
    const gate = mountGate();
    expect(gate.text(".login-gate__heading")).toBeTruthy();
    expect(gate.text(".login-gate__lede")).toContain("on the computer running OpenClaw");
    expect(gate.element.textContent).not.toMatch(/\b(?:login|connection|common)\.\w/u);
    expect(gate.find(".login-gate__card")?.getAttribute("data-mode")).toBe("form");
    expect(gate.find(".login-gate__failure")).toBeNull();
    expect(gate.find(".login-gate__body")?.hasAttribute("role")).toBe(false);
    const help = gate.find<HTMLDetailsElement>("details.login-gate__help")!;
    expect(help.open).toBe(false);
    expect([...help.querySelectorAll("code")].map((code) => code.textContent)).toEqual([
      "openclaw gateway run",
      "openclaw dashboard",
    ]);
  });

  it("edits and reveals one Gateway secret without choosing a credential type", () => {
    const gate = mountGate({ secret: "old-secret" });
    const input = gate.find<HTMLInputElement>("#login-gate-credential")!;
    expect(gate.text('label[for="login-gate-credential"]')).toBe("Gateway secret");
    expect(input).toMatchObject({ type: "password", value: "old-secret" });
    expect(input.placeholder).toBe("Paste the token or type the password");
    expect(gate.find('[role="radiogroup"]')).toBeNull();

    gate.type("login-gate-credential", "");
    gate.type("login-gate-credential", "replacement-secret");
    expect(gate.calls.setSecret.mock.calls).toEqual([[""], ["replacement-secret"]]);

    const reveal = gate.find<HTMLButtonElement>("app-sensitive-input button")!;
    reveal.click();
    TestBed.tick();
    expect(gate.calls.toggleSecret).toHaveBeenCalledOnce();
    expect(input).toMatchObject({ type: "text", value: "replacement-secret" });

    const enter = (target: Element, init: KeyboardEventInit = {}) =>
      target.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, ...init }));
    enter(input, { isComposing: true });
    enter(reveal);
    expect(gate.calls.connect).not.toHaveBeenCalled();
    enter(input);
    expect(gate.calls.connect).toHaveBeenCalledOnce();
  });

  it("does not connect with the Enter that ends a composition", () => {
    const gate = mountGate();
    const input = gate.find<HTMLInputElement>("#login-gate-credential")!;
    const enter = () =>
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    input.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
    enter();
    expect(gate.calls.connect).not.toHaveBeenCalled();
    input.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", bubbles: true }));
    enter();
    expect(gate.calls.connect).toHaveBeenCalledOnce();
  });

  it("gives the address field a keyboard for addresses", () => {
    const gate = mountGate({ gatewayUrl: "wss://home.example.test" });
    const input = gate.find<HTMLInputElement>("#login-gate-url")!;
    expect(input.value).toBe("wss://home.example.test");
    for (const [name, value] of Object.entries({
      inputmode: "url",
      autocapitalize: "none",
      autocorrect: "off",
      autocomplete: "off",
      spellcheck: "false",
      enterkeyhint: "go",
    })) {
      expect(input.getAttribute(name)).toBe(value);
    }
    gate.type("login-gate-url", "wss://other.example.test");
    expect(gate.calls.setGatewayUrl).toHaveBeenCalledExactlyOnceWith("wss://other.example.test");
    gate.button("Connect").click();
    expect(gate.calls.connect).toHaveBeenCalledOnce();
  });

  it("shows the lobster, still for reduced motion, or the mark of the theme", () => {
    const gate = mountGate();
    gate.fixture.componentRef.setInput("resourceBasePath", "/team/");
    TestBed.tick();
    expect(gate.find("img.login-gate__logo")?.getAttribute("src")).toMatch(
      /^\/team\/favicon\.svg/u,
    );
    const still = gate.find('source[media="(prefers-reduced-motion: reduce)"]');
    expect(still?.getAttribute("srcset")).toMatch(/^\/team\/favicon-still\.svg/u);
    expect(gate.text(".login-gate__brand-name")).toBe("OpenClaw");

    setCurrentThemeBranding(resolveThemeBranding({ mascot: "none", critters: [] }));
    TestBed.tick();
    expect(gate.find("img.login-gate__logo")).toBeNull();
    expect(gate.find(".login-gate__logo svg")).not.toBeNull();
  });
});

describe("login failure recovery", () => {
  it("pauses the busy countdown while hidden and catches up on return", async () => {
    vi.useFakeTimers();
    let visibility: DocumentVisibilityState = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
    const gate = mountGate({
      lastError: "Gateway busy",
      lastErrorCode: "GATEWAY_BUSY",
      reconnectPending: true,
      reconnectAt: Date.now() + 5_000,
    });
    const countdown = () => gate.text(".login-gate__retry");
    const pass = async (ms: number) => {
      await vi.advanceTimersByTimeAsync(ms);
      TestBed.tick();
    };
    expect(gate.text(title)).toBe("Gateway is busy");
    expect(gate.part("retry").getAttribute("aria-live")).toBe("off");
    expect(countdown()).toBe("Retrying in 5s…");
    await pass(1_000);
    expect(countdown()).toBe("Retrying in 4s…");

    visibility = "hidden";
    document.dispatchEvent(new Event("visibilitychange"));
    await pass(2_000);
    expect(countdown()).toBe("Retrying in 4s…");
    visibility = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
    TestBed.tick();
    expect(countdown()).toBe("Retrying in 2s…");
    await pass(2_000);
    expect(countdown()).toBe("Retrying now…");

    gate.patch({ reconnectAt: Date.now() + 5_000 });
    TestBed.tick();
    expect(countdown()).toBe("Retrying in 5s…");
  });

  it("drags the native window only by the empty background", () => {
    const postMessage = vi.fn();
    vi.stubGlobal("webkit", { messageHandlers: { openclawWindowDrag: { postMessage } } });
    const gate = fail("unauthorized", Codes.AUTH_TOKEN_MISSING);
    gate.fixture.componentRef.setInput("offersSettings", true);
    TestBed.tick();
    const press = (selector: string) => {
      const event = new MouseEvent("mousedown", {
        bubbles: true,
        cancelable: true,
        composed: true,
        button: 0,
      });
      gate.find(selector)!.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(press(".login-gate")).toBe(true);
    expect(postMessage).toHaveBeenCalledExactlyOnceWith({ type: "window-drag" });
    for (const selector of [
      ".login-gate__card",
      title,
      summary,
      "#login-gate-url",
      ".login-gate__connect",
      ".login-gate__recovery cds-button",
    ]) {
      expect(press(selector)).toBe(false);
    }
    expect(postMessage).toHaveBeenCalledOnce();
  });

  it("offers the settings only where a saved sign-in can be repaired", () => {
    const gate = fail("unauthorized", Codes.AUTH_TOKEN_MISSING);
    const opened = vi.fn();
    gate.fixture.componentInstance.openSettings.subscribe(opened);
    expect(gate.find(".login-gate__recovery")).toBeNull();
    gate.fixture.componentRef.setInput("offersSettings", true);
    TestBed.tick();
    gate.find(".login-gate__recovery cds-button")!.click();
    expect(opened).toHaveBeenCalledOnce();
  });

  it("explains setup codes instead of generic mismatch copy", () => {
    const gate = fail("unauthorized", Codes.AUTH_TOKEN_MISMATCH, setupCode);
    expect(gate.text(summary)).toBe(gate.text("#login-gate-secret-hint"));
    expect(gate.text(summary)).toContain("Paste it in the app's Gateway settings instead");
    expect(gate.find("#login-gate-credential")?.getAttribute("aria-describedby")).toBe(
      "login-gate-secret-hint",
    );
    gate.type("login-gate-credential", "a-token");
    expect(gate.find("#login-gate-secret-hint")).toBeNull();
    expect(gate.find("#login-gate-credential")?.hasAttribute("aria-describedby")).toBe(false);
  });

  it("preserves unrelated failure summaries with a setup code entered", () => {
    const gate = fail("rate limit", Codes.AUTH_RATE_LIMITED, setupCode);
    expect(gate.part("failure").dataset["kind"]).toBe("auth-rate-limited");
    expect(gate.text(summary)).not.toContain("device setup code");
    expect(gate.steps()).toEqual([
      "Stop retrying from this tab for a moment.",
      "After waiting, choose Connect to try again.",
      "If you manage other apps or devices that connect to this Gateway, check whether they’re also failing to sign in.",
    ]);
    expect(gate.text(".login-gate__connect")).toBe("Connect");
  });

  it("explains how to reconnect with a verified user identity", () => {
    const gate = fail("unauthorized", Codes.AUTH_VERIFIED_USER_REQUIRED);
    expect(gate.part("failure").dataset["kind"]).toBe("verified-user-required");
    expect(gate.text(title)).toBe("Verified identity required");
    expect(gate.text(summary)).toBe(
      "This Gateway requires a verified sign-in for this connection. Device and setup tokens don’t identify a person.",
    );
    expect(gate.steps()).toEqual([
      "Open OpenClaw through your sign-in proxy or Tailscale Serve, if your Gateway is set up for it.",
      "If you’re authorized to administer this Gateway and it accepts a shared token or password, open Change, enter it in Gateway secret, and choose Connect.",
    ]);
    expect(gate.find<HTMLAnchorElement>("cds-link.login-gate__failure-docs")?.href).toBe(
      "https://docs.openclaw.ai/gateway/operator-scopes",
    );
  });

  it("explains missing identity headers even with credentials entered", () => {
    const gate = fail("unauthorized", Codes.AUTH_IDENTITY_HEADER_REQUIRED, "secret");
    expect(gate.part("failure").dataset["kind"]).toBe("trusted-proxy");
    expect(gate.text(title)).toBe("Proxy sign-in failed");
    expect(gate.text(".login-gate__failure-raw")).toBe("unauthorized");
    expect(gate.find(".login-gate__failure-steps code")).toBeNull();
    const steps = gate.text(".login-gate__failure-steps");
    expect(steps).toContain("Open OpenClaw through the sign-in proxy");
    expect(steps).not.toMatch(/headers|WebSocket/iu);
    const details = gate.find<HTMLDetailsElement>(".login-gate__failure-detail")!;
    expect(details.open).toBe(false);
    expect(details.querySelector("summary")?.textContent).toBe("Show details");
    expect(details.querySelector("p")?.textContent).toContain(
      "The proxy must forward the identity header",
    );
  });

  it("explains operator access denial without credential or network recovery", () => {
    const gate = fail("access denied", Codes.OPERATOR_ACCESS_DENIED);
    const failure = gate.part("failure");
    expect(failure.dataset).toMatchObject({ kind: "access-denied", tone: "warn" });
    expect(gate.text(title)).toBe("No access to this Gateway");
    expect(gate.text(".login-gate__failure-detail")).toContain("openclaw users list --json");
    expect(gate.text(".login-gate__failure-steps")).not.toMatch(
      /users.list|users.setRole|Gateway is running|Gateway URL|token|password/iu,
    );
  });

  it("explains profile verification failures without credential or network recovery", () => {
    const gate = fail("profile unavailable", Codes.AUTHENTICATED_PROFILE_UNAVAILABLE);
    expect(gate.part("failure").dataset).toMatchObject({
      kind: "profile-unavailable",
      tone: "pending",
    });
    expect(gate.text(summary)).toBe(
      "OpenClaw can’t connect this browser until it verifies your account.",
    );
    expect(gate.steps()).toEqual([
      "Wait a moment, then choose Connect.",
      "If you still can’t connect, ask a Gateway admin to check what’s blocking account verification.",
    ]);
  });

  it.each([Codes.AUTH_TOKEN_MISSING, Codes.AUTH_TOKEN_MISMATCH])(
    "shows token recovery for the default and a named profile for %s",
    (code) => {
      const gate = fail("unauthorized", code);
      expect(gate.steps()).toContain(
        "Example for the work profile: openclaw --profile work gateway auth-token --show",
      );
      expect(
        [...gate.element.querySelectorAll(".login-gate__failure-steps code")].map(
          (candidate) => candidate.textContent,
        ),
      ).toContain("openclaw gateway auth-token --show");
    },
  );

  it("recovers an invalid one-time pairing link without blaming the Gateway secret", () => {
    const gate = fail("unauthorized: bootstrap token invalid", Codes.AUTH_BOOTSTRAP_TOKEN_INVALID);
    expect(gate.text(".login-gate__hero-label")).toBe("Run on the computer running OpenClaw");
    expect(gate.text(title)).toBe("Pairing link is no longer valid");
    expect(gate.text(".login-gate__command--hero code")).toBe("openclaw dashboard");
    expect(gate.text(".login-gate__failure-steps code")).toBe(
      "openclaw dashboard --json --browser-only",
    );
    expect(gate.element.textContent).not.toMatch(/Gateway secret rejected/u);
    expect(gate.calls.connect).not.toHaveBeenCalled();
  });

  it("explains a password mismatch without changing the input", () => {
    const gate = fail("unauthorized", Codes.AUTH_PASSWORD_MISMATCH, "entered-secret");
    expect(gate.part("failure").dataset["kind"]).toBe("auth-failed");
    expect(gate.text(title)).toBe("This Gateway expects its password");
    const input = gate.find<HTMLInputElement>("#login-gate-credential")!;
    expect(input.value).toBe("entered-secret");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(gate.find("#login-gate-url")?.hasAttribute("aria-invalid")).toBe(false);
    expect(gate.text(".login-gate__failure-steps")).not.toMatch(/auth-token|auth mode/u);
  });

  it("keeps the fields and what is open while another failure arrives", () => {
    const gate = fail("unauthorized", Codes.AUTH_RATE_LIMITED);
    const connection = gate.find<HTMLDetailsElement>("details.login-gate__connection")!;
    expect(connection.querySelector("summary")?.textContent).toMatch(
      /Connecting to 127\.0\.0\.1:18789.*no secret.*Change/su,
    );
    connection.open = true;
    const input = gate.find("#login-gate-url");
    gate.patch({ lastErrorCode: Codes.OPERATOR_ACCESS_DENIED, secret: "secret" });
    expect(gate.find("details.login-gate__connection")).toBe(connection);
    expect(connection.open).toBe(true);
    expect(gate.find("#login-gate-url")).toBe(input);
    expect(connection.querySelector("summary")?.textContent).toContain("secret entered");
    expect(connection.querySelector(".login-gate__connect")).toBeNull();
  });

  it("shows automatic pairing recovery only while reconnect is pending", () => {
    const gate = mountGate({
      lastError: "pairing required",
      lastErrorCode: Codes.PAIRING_REQUIRED,
      reconnectPending: true,
    });
    expect(gate.element.textContent).toContain(
      "Waiting for approval… This page connects automatically once approved.",
    );
    expect(gate.element.textContent).not.toContain("Once approved, choose Connect.");
    expect(gate.find("app-spinner")).not.toBeNull();
    const checkNow = gate.part("connect");
    expect(checkNow.textContent).toBe("Check now");
    checkNow.click();
    expect(gate.calls.connect).toHaveBeenCalledOnce();

    gate.patch({ reconnectPending: false });
    expect(gate.element.textContent).toContain("Once approved, choose Connect.");
    expect(gate.element.textContent).not.toContain("Waiting for approval…");
    expect(gate.find("app-spinner")).toBeNull();
    expect(gate.part("connect")).toBe(checkNow);
    expect(checkNow.textContent).toBe("Connect");
  });

  it.each([
    [Codes.PAIRING_EXPIRED, "pairing-expired"],
    [Codes.PAIRING_REJECTED, "pairing-rejected"],
  ])("offers to ask again after %s", (code, kind) => {
    const gate = fail("pairing ended", code);
    expect(gate.part("failure").dataset["kind"]).toBe(kind);
    expect(gate.text(".login-gate__connect")).toBe("Request again");
    expect(gate.element.textContent).not.toContain("Waiting for approval…");
  });

  it("limits the Dashboard handoff guidance to intended administrator access", () => {
    const gate = fail("pairing required (requestId: req-123)", Codes.PAIRING_REQUIRED);
    expect(gate.steps().find((step) => step?.includes("openclaw dashboard"))).toBe(
      "If you manage this Gateway and intend to give this browser admin access, run openclaw dashboard on the computer running OpenClaw. Open the one-time link in this browser.",
    );
  });

  it.each([
    {
      requestedScopes: ["operator.read", "operator.write"],
      approvedRoles: ["operator"],
      title: "Approve this browser again",
      summary: "The request doesn’t add access.",
    },
    {
      requestedScopes: ["operator.read", "operator.admin"],
      approvedRoles: ["operator"],
      title: "Approve the new access level",
      summary: "asking for more access: operator.admin.",
    },
    {
      requestedScopes: ["operator.read"],
      approvedRoles: ["node"],
      title: "Approve the new role",
      summary: "asking for the operator role",
    },
  ])("titles a role request by what it adds: $title", (pairing) => {
    const gate = mountGate({
      lastError: "role upgrade pending approval (requestId: req-123)",
      lastErrorCode: Codes.PAIRING_REQUIRED,
      lastErrorPairing: {
        code: Codes.PAIRING_REQUIRED,
        reason: "role-upgrade",
        requestedRole: "operator",
        requestedScopes: pairing.requestedScopes,
        approvedRoles: pairing.approvedRoles,
        approvedScopes: ["operator.read", "operator.write"],
      },
    });
    expect(gate.text(title)).toBe(pairing.title);
    expect(gate.text(summary)).toContain(pairing.summary);
  });

  it("renders only a normalized pairing request in the approve command", () => {
    const safe = fail(
      "scope upgrade pending approval (requestId: req-123)",
      Codes.PAIRING_REQUIRED,
    );
    expect(safe.text(".login-gate__command--hero code")).toBe("openclaw devices approve req-123");
    expect(safe.steps()).toHaveLength(3);
    expect(safe.steps()).toContain(
      "If the Gateway uses a named profile, use that profile. For example: openclaw --profile work devices approve req-123",
    );
    const example = [...safe.element.querySelectorAll(".login-gate__failure-steps li")].find(
      (step) => step.textContent?.includes("--profile"),
    );
    expect(example?.querySelector('button, [role="button"]')).toBeNull();
    safe.fixture.destroy();

    const unsafe = fail(
      "scope upgrade pending approval (requestId: req-123;touch-owned)",
      Codes.PAIRING_REQUIRED,
    );
    expect(unsafe.text(".login-gate__command--hero code")).toBe(
      "openclaw devices approve --latest",
    );
    expect(unsafe.steps()).toContain(
      "If the Gateway uses a named profile, use that profile. For example: openclaw --profile work devices approve --latest",
    );
    expect(unsafe.text(".login-gate__hero")).not.toContain("touch-owned");
    expect(unsafe.text(".login-gate__failure-steps")).not.toContain("touch-owned");
  });

  it("keeps the recovery commands in their sentences and in order", () => {
    const gate = fail("Handshake did not complete");
    expect(gate.find(".login-gate__failure-refresh")).toBeNull();
    expect(gate.text(title)).toBe("Gateway connection failed");
    expect(gate.text(summary)).toBe(
      "Couldn’t connect to 127.0.0.1:18789. Check the Gateway URL and your network connection.",
    );
    expect(gate.steps()).toEqual([
      "If you manage the Gateway, run openclaw status on the computer running OpenClaw. If you normally run the Gateway in a terminal and it’s stopped, start it with openclaw gateway run.",
      "If you reach this Gateway over HTTPS, including through Tailscale Serve, use its wss:// address in Gateway URL.",
      "If you manage the Gateway, run openclaw dashboard --no-open on the computer running OpenClaw. On success, it prints the local Control UI address and tries to copy a one-time pairing link.",
    ]);
    expect(
      [...gate.element.querySelectorAll(".login-gate__failure-steps code")].map(
        (code) => code.textContent,
      ),
    ).toEqual(["openclaw status", "openclaw gateway run", "openclaw dashboard --no-open"]);
  });

  it("keeps the Gateway URL editable when the browser blocks the connection", () => {
    const reason = "Browser refused the Gateway WebSocket for security reasons.";
    const gate = fail(reason, "BROWSER_WEBSOCKET_SECURITY_ERROR");
    expect(gate.text(summary)).toContain("wss://");
    expect(gate.find("#login-gate-url")?.closest("details")).toBeNull();
    expect(gate.text(".login-gate__failure-raw")).toBe(reason);

    gate.patch({ gatewayUrl: "wss://gateway.example" });
    expect(gate.find("#login-gate-url")?.getAttribute("aria-invalid")).not.toBe("true");
    expect(gate.text(summary)).toContain("open Show details");
  });

  it("has the texts for a Gateway that serves a newer build", () => {
    const gate = fail("build mismatch", Codes.CONTROL_UI_BUILD_MISMATCH);
    expect(gate.part("failure").dataset["kind"]).toBe("build-mismatch");
    expect(gate.element.textContent).not.toMatch(/chat\.sidebar/u);
    expect(gate.part("failure-refresh").textContent).toBe("Refresh page");
  });

  it("offers only supported recovery for an insecure browser context", () => {
    const gate = fail("device identity required", Codes.CONTROL_UI_DEVICE_IDENTITY_REQUIRED);
    expect(gate.find(".login-gate__failure-refresh")).toBeNull();
    expect(gate.text(title)).toBe("Secure access requirements");
    expect(gate.steps()).toHaveLength(2);
  });

  it("shows an explicit recovery choice when unsaved work blocks the refresh", async () => {
    const gate = fail("protocol mismatch", Codes.PROTOCOL_MISMATCH);
    const discard = vi.fn();
    const release = registerControlUiReloadGuard(
      () => false,
      () => {
        showToast({
          severity: "error",
          message: "Recovery needs a reload. Unsaved starts will be lost.",
          actionLabel: "Discard unsaved starts and reload",
          onAction: discard,
        });
      },
    );
    try {
      gate.part("failure-refresh").click();
      await vi.waitFor(() => {
        TestBed.tick();
        expect(gate.element.textContent).toContain("Unsaved starts will be lost.");
      });
      expect(gate.part("failure-refresh").textContent).toBe("Refresh page");
      const action = [...gate.element.querySelectorAll<HTMLElement>("button, cds-button")].find(
        (candidate) => candidate.textContent?.trim() === "Discard unsaved starts and reload",
      );
      expect(discard).not.toHaveBeenCalled();
      action?.click();
      expect(discard).toHaveBeenCalledOnce();
    } finally {
      release();
    }
  });
});

describe("copying recovery commands", () => {
  const labels = (gate: MountedGate) =>
    copyButtons(gate).map((button) => button.getAttribute("aria-label"));

  it("surfaces denied copying from the Space key", async () => {
    const { writeText, execCommand } = clipboard(
      vi.fn().mockRejectedValue(new DOMException("Clipboard access denied")),
    );
    const gate = fail("WebSocket connection failed");
    gate
      .part("command")
      .dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: " " }));
    await vi.waitFor(() => expect(labels(gate)[0]).toBe("Couldn’t copy. Try again."));
    expect(gate.text('.login-gate__command [role="status"]')).toBe("Couldn’t copy. Try again.");
    expect(writeText).toHaveBeenCalledExactlyOnceWith("openclaw status");
    expect(execCommand).toHaveBeenCalledOnce();
  });

  it("keeps the result of each button through other changes", async () => {
    const { writeText } = clipboard();
    const gate = fail("WebSocket connection failed");
    const buttons = copyButtons(gate);
    buttons[0]?.click();
    buttons[1]?.click();
    await vi.waitFor(() => expect(labels(gate)).toEqual(["Copied", "Copied", "Copy command"]));
    expect(writeText.mock.calls).toEqual([["openclaw status"], ["openclaw gateway run"]]);
    gate.patch({ secretShown: true });
    expect(copyButtons(gate)).toEqual(buttons);
    expect(labels(gate)).toEqual(["Copied", "Copied", "Copy command"]);
  });
});
