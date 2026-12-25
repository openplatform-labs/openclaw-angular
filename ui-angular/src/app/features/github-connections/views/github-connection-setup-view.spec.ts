import { TestBed } from "@angular/core/testing";
import { createDeferredCore } from "@openclaw-src/shared/deferred.ts";
import type { ToolsGitHubStatusResult } from "@ui/api/types.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  authorizationCode,
  availableStatus,
  createIdentityFixture,
  createMutationRunner,
  disposeIdentities,
  setupRequest,
  type TestGitHubIdentity,
} from "../../../pages/agents/state/testing/github-identity-harness";
import { createRoot } from "../../../pages/agents/state/testing/page-root";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { createGitHubConnectionSetup } from "../github-connection-setup";
import { innerInput, mount, type } from "../testing/view-queries";
import { GitHubConnectionSetupView } from "./github-connection-setup-view";
import { GitHubIdentitySection } from "./github-identity-view";

prepareJsdomForCarbon();

const writeText = vi.fn<(text: string) => Promise<void>>();
const fallback = vi.fn(() => true);
const originals = [
  [navigator, "clipboard", Object.getOwnPropertyDescriptor(navigator, "clipboard")],
  [document, "execCommand", Object.getOwnPropertyDescriptor(document, "execCommand")],
] as const;

beforeEach(() => {
  vi.useFakeTimers();
  writeText.mockReset().mockResolvedValue(undefined);
  fallback.mockClear();
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  Object.defineProperty(document, "execCommand", { configurable: true, value: fallback });
});

afterEach(() => {
  disposeIdentities();
  vi.useRealTimers();
  for (const [target, name, descriptor] of originals) {
    if (descriptor) {
      Object.defineProperty(target, name, descriptor);
    } else {
      Reflect.deleteProperty(target, name);
    }
  }
});

async function settle(milliseconds = 0): Promise<void> {
  TestBed.tick();
  await vi.advanceTimersByTimeAsync(milliseconds);
  TestBed.tick();
}

async function mountSetup(identity: TestGitHubIdentity, saveLabel?: string) {
  const setup = createRoot(() =>
    createGitHubConnectionSetup(identity, saveLabel === undefined ? undefined : () => saveLabel),
  );
  const view = mount(GitHubConnectionSetupView, { setup });
  await settle();
  return {
    ...view,
    token: () => view.get<HTMLInputElement>("app-settings-secret-input input"),
    copy: () => view.get<HTMLButtonElement>("app-copy-button button"),
    copied: () => view.get<HTMLElement>("app-copy-button [role=status]"),
  };
}

const signIn = {
  "tools.github.authorize.start": () => authorizationCode,
  "tools.github.authorize.poll": () => ({ status: "pending" }),
};

describe("Sign-in with a code", () => {
  it.each([
    ["system", false, "You need admin access to change this GitHub account."],
    ["agent", true, "You need admin access to change this GitHub account."],
  ] as const)(
    "explains missing %s access without internal scopes",
    async (scope, statusReadable, message) => {
      const { identity, sync } = setupRequest({});
      sync({ scope, statusReadable, authorizable: false });
      const view = await mountSetup(identity);
      expect(view.row("Access required").textContent).toContain(message);
      expect(view.text()).not.toContain("operator.");
      expect(view.all("cds-button")).toEqual([]);
    },
  );

  it("offers a token beside the sign-in, and only for shared accounts", async () => {
    const { identity, sync } = setupRequest({});
    const view = await mountSetup(identity);
    expect(view.row("Personal access token").contains(view.button("Use a PAT instead"))).toBe(true);
    sync({ target: { kind: "personal", profileId: "profile-a" } });
    await settle();
    expect(view.button("Continue with GitHub").disabled).toBeFalsy();
    expect(view.findButton("Use a PAT instead")).toBeNull();
  });

  it("shows the request, the code and a cancellation before the gateway settles", async () => {
    const start = createDeferredCore<typeof authorizationCode>();
    const cancel = createDeferredCore<{ cancelled: boolean }>();
    const { identity } = setupRequest({
      "tools.github.authorize.start": () => start.promise,
      "tools.github.authorize.cancel": () => cancel.promise,
    });
    const view = await mountSetup(identity);
    view.button("Continue with GitHub").click();
    await settle();
    expect(view.text()).toContain("Requesting code…");
    expect(view.findButton("Continue with GitHub")).toBeNull();

    start.resolve(authorizationCode);
    await settle();
    expect(view.get(".github-device-code").textContent).toBe("ABCD-1234");
    const link = view.get<HTMLAnchorElement>("a");
    expect(link.href).toBe(authorizationCode.verificationUri);
    expect(link.target).toBe("_blank");
    expect(link.rel).toContain("noreferrer");

    view.button("Cancel").click();
    await settle();
    expect(view.text()).toContain("Requesting cancellation…");
    expect(view.findButton("Cancel")).toBeNull();
    cancel.resolve({ cancelled: true });
    await settle();
    expect(view.findButton("Continue with GitHub")).not.toBeNull();
  });

  it("keeps the technical text of a failure closed and apart", async () => {
    const { identity } = setupRequest(
      {
        "tools.github.authorize.start": () =>
          Promise.reject(new Error("Synthetic provider detail")),
      },
      { mutation: true },
    );
    const view = await mountSetup(identity);
    view.button("Continue with GitHub").click();
    await settle();
    const row = view.row("Couldn’t sign in to GitHub. Try again.");
    const details = row.querySelector("details")!;
    expect(details.open).toBe(false);
    expect(details.textContent).toContain("Synthetic provider detail");
    expect(row.contains(view.button("Use a PAT instead"))).toBe(true);
    expect(view.all(".settings-row")).toHaveLength(1);
  });

  it("allows another attempt after a cancellation nobody confirmed", async () => {
    const cancel = vi.fn().mockRejectedValueOnce(new Error("Synthetic Gateway detail"));
    cancel.mockResolvedValueOnce({ cancelled: true });
    const { identity } = setupRequest({ ...signIn, "tools.github.authorize.cancel": cancel });
    const view = await mountSetup(identity);
    await identity.startAuthorization();
    await settle();
    view.button("Cancel").click();
    await settle();
    expect(view.text()).toContain("Couldn’t confirm cancellation");
    expect(view.text()).toContain("Sign-in may still be active.");
    const details = view.get<HTMLDetailsElement>("details");
    expect([details.open, details.textContent.includes("Synthetic Gateway detail")]).toEqual([
      false,
      true,
    ]);
    view.button("Try canceling again").click();
    await settle();
    expect(cancel).toHaveBeenCalledTimes(2);
    expect(view.findButton("Continue with GitHub")).not.toBeNull();
  });
});

describe("Copying the code", () => {
  async function mountCode() {
    const codes = ["FIRST-CODE", "SECOND-CODE"];
    const { identity } = setupRequest(
      {
        ...signIn,
        "tools.github.authorize.start": () => ({ ...authorizationCode, userCode: codes.shift() }),
        "tools.github.authorize.cancel": () => ({ cancelled: true }),
      },
      { mutation: true },
    );
    await identity.startAuthorization();
    return { identity, ...(await mountSetup(identity)) };
  }

  it("announces the result", async () => {
    const view = await mountCode();
    expect(view.copy().getAttribute("aria-label")).toBe("Copy code");
    view.copy().click();
    await settle();
    expect([view.copied().hidden, view.copied().textContent]).toEqual([false, "Copied"]);

    await settle(1500);
    writeText.mockRejectedValueOnce(new Error("Synthetic clipboard rejection"));
    fallback.mockReturnValueOnce(false);
    view.copy().click();
    await settle();
    expect(view.copied().textContent).toBe("Couldn’t copy. Try again.");
  });

  it("keeps the button while the sign-in goes on, and replaces it with the code", async () => {
    const pending = createDeferredCore<void>();
    writeText.mockReturnValueOnce(pending.promise);
    const view = await mountCode();
    const first = view.copy();
    first.click();
    await settle(authorizationCode.pollAfterMs);
    expect(view.text()).toContain("Waiting for approval…");
    expect(view.copy()).toBe(first);

    await view.identity.cancelAuthorization();
    await view.identity.startAuthorization();
    await settle();
    expect(view.get(".github-device-code").textContent).toBe("SECOND-CODE");
    const second = view.copy();
    expect(second).not.toBe(first);
    pending.reject(new Error("Synthetic clipboard rejection"));
    await settle();
    expect(fallback).not.toHaveBeenCalled();
    expect(second.dataset["copyState"]).toBeUndefined();

    second.click();
    await settle();
    expect(writeText.mock.calls.map(([text]) => text)).toEqual(["FIRST-CODE", "SECOND-CODE"]);
    expect(second.dataset["copyState"]).toBe("copied");
  });
});

describe("Token form", () => {
  it("keeps the focused field while drafts and a save change the form", async () => {
    const stored = createDeferredCore<unknown>();
    const { identity } = setupRequest(
      async (method) => (method === "secrets.store.set" ? stored.promise : { ok: true }),
      {
        context: { scope: "agent" },
        runExternalMutation: async () => ({
          ok: false,
          reason: "unavailable",
          error: "Not dispatched in this view test.",
        }),
      },
    );
    identity.showPatFallback();
    const view = await mountSetup(identity, "Save for Clawd");
    const input = view.token();
    expect(input.type).toBe("password");
    input.focus();
    type(input, "synthetic-pat");
    await settle();
    expect(identity.read().draft.token).toBe("synthetic-pat");
    expect(view.token()).toBe(input);
    expect(document.activeElement).toBe(input);
    type(innerInput(view.field("Commit author name (optional)")!), "Draft author");
    type(innerInput(view.field("Commit author email (optional)")!), "draft@example.com");
    expect(identity.read().draft).toMatchObject({
      name: "Draft author",
      email: "draft@example.com",
    });

    view.button("Save for Clawd").click();
    await settle();
    expect(view.button("Saving…").disabled).toBe(true);
    expect(view.button("Cancel").disabled).toBe(true);
    expect([input.disabled, input.value]).toEqual([true, "synthetic-pat"]);
    expect(view.token()).toBe(input);
    identity.dispose();
    stored.resolve({ ok: true });
    await settle();
  });

  it("shows and hides the token, and comes back hidden after a cancel", async () => {
    const { identity } = setupRequest({}, { context: { scope: "agent" } });
    identity.showPatFallback();
    const view = await mountSetup(identity);
    type(view.token(), "synthetic-pat");
    await settle();
    view.get("app-sensitive-input button").click();
    await settle();
    expect([view.token().type, identity.read().tokenRevealed]).toEqual(["text", true]);
    view.get("app-sensitive-input button").click();
    await settle();
    expect([view.token().type, identity.read().tokenRevealed]).toEqual(["password", false]);
    view.get("app-sensitive-input button").click();
    view.button("Cancel").click();
    await settle();
    expect(view.query("app-settings-secret-input")).toBeNull();
    view.button("Use a PAT instead").click();
    await settle();
    expect(view.token().type).toBe("password");
  });
});

describe("The account of an agent", () => {
  async function mountSection(identity: TestGitHubIdentity) {
    const openConnections = vi.fn();
    const view = mount(GitHubIdentitySection, { identity });
    view.fixture.componentInstance.openConnections.subscribe(openConnections);
    await settle();
    return { ...view, openConnections };
  }

  it("shows a failed read, clears it while it tries again, and shows the account", async () => {
    const first = createDeferredCore<ReturnType<typeof availableStatus>>();
    const retry = createDeferredCore<ReturnType<typeof availableStatus>>();
    const { identity } = setupRequest(
      vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(retry.promise),
    );
    const view = await mountSection(identity);
    const reading = identity.verify();
    await settle();
    expect(view.text()).toContain("Loading account status…");
    first.reject(new Error("Synthetic GitHub status unavailable"));
    await expect(reading).rejects.toThrow("Synthetic GitHub status unavailable");
    await settle();
    expect(view.get("[role=alert]").textContent).toContain("Synthetic GitHub status unavailable");
    expect(view.text()).toContain("Couldn’t load GitHub account status.");
    expect(view.text()).not.toContain("No verified account");
    expect(view.query("button[aria-label='Account details']")).toBeNull();

    view.button("Verify").click();
    await settle();
    expect(view.query("[role=alert]")).toBeNull();
    expect(view.button("Verify").disabled).toBe(true);
    retry.resolve(availableStatus("system"));
    await settle();
    expect(view.row("@managed-user").textContent).toContain("Verified");
    expect(view.text()).toContain("Own account");
  });

  it("opens the details, offers no credentials, and leads to the profile", async () => {
    const { identity } = setupRequest(async () => availableStatus(), {
      context: { scope: "agent" },
    });
    const view = await mountSection(identity);
    void identity.verify();
    await settle();
    expect(view.text()).not.toContain("Git author in use");
    view.button("Account details").click();
    await settle();
    expect(view.row("Git author in use").textContent).toContain("Agent Author");
    expect(view.row("GitHub permissions").textContent).toContain("repo");
    expect(view.query("app-settings-secret-input")).toBeNull();
    expect(view.text()).not.toMatch(/Continue with GitHub|Use a PAT instead|agent-override/u);
    view.button("Manage accounts in Profile").click();
    expect(view.openConnections).toHaveBeenCalledOnce();
  });

  it("claims a missing account only after a successful read", async () => {
    const pending = createDeferredCore<ToolsGitHubStatusResult>();
    const { identity, sync } = setupRequest(() => pending.promise, { context: { scope: "agent" } });
    const view = await mountSection(identity);
    expect(view.text()).toContain("Status not loaded");
    void identity.verify();
    await settle();
    expect(view.text()).not.toContain("No verified account");
    pending.resolve({
      agentId: "main",
      selectedScope: "agent",
      selected: { scope: "agent", configured: false, identity: null },
      effective: {
        ...availableStatus().effective,
        source: "system-detected",
        credentialState: "unavailable",
        account: null,
      },
    });
    await settle();
    expect(view.row("No verified account").textContent).toContain("Uses the shared agent account");
    sync({ statusReadable: false, configurable: false, authorizable: false });
    await settle();
    expect(view.text()).toContain("Status not loaded");
    expect(view.findButton("Verify")).toBeNull();
  });
});

it("leaves the page while a token is being stored, and stores nothing further", async () => {
  const stored = createDeferredCore<unknown>();
  const request = vi.fn(async (method: string) =>
    method === "secrets.store.set" ? stored.promise : availableStatus("system"),
  );
  const client = createTestGatewayClient(request);
  const { identity, sync } = createIdentityFixture(client, {
    runExternalMutation: createMutationRunner(client),
  });
  sync();
  identity.showPatFallback();
  const setup = await mountSetup(identity);
  const section = mount(GitHubIdentitySection, { identity });
  type(setup.token(), "synthetic-navigation-token");
  await settle();
  setup.button("Save account").click();
  await settle();
  expect(setup.button("Saving…").disabled).toBe(true);
  expect(section.button("Verify").disabled).toBe(true);

  setup.fixture.destroy();
  section.fixture.destroy();
  identity.dispose();
  expect(request.mock.calls.map(([method]) => method)).toEqual(["secrets.store.set"]);
  stored.resolve({ ok: true });
  await settle();
  expect(request.mock.calls.map(([method]) => method)).toEqual([
    "secrets.store.set",
    "secrets.store.delete",
  ]);
  expect(identity.read().status).toBeNull();
});
