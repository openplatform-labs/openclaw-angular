import { createDeferredCore } from "@openclaw-src/shared/deferred.ts";
import type { ToolsGitHubStatusResult } from "@ui/api/types.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  authorizationCode,
  availableIdentity,
  availableStatus,
  disposeIdentities,
  setupRequest,
} from "../../pages/agents/state/testing/github-identity-harness";
import { createRoot, flush } from "../../pages/agents/state/testing/page-root";
import { createGitHubConnectionSetup } from "./github-connection-setup";
import { createGitHubIdentitySection } from "./github-identity-section";
import { gitHubDetails } from "./github-identity-status";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  disposeIdentities();
  vi.useRealTimers();
});

const settle = async (milliseconds = 0) => {
  await vi.advanceTimersByTimeAsync(milliseconds);
  flush();
};
function mountSetup(...options: Parameters<typeof setupRequest>) {
  const fixture = setupRequest(...options);
  const setup = createRoot(() => createGitHubConnectionSetup(fixture.identity));
  const step = <K extends NonNullable<ReturnType<typeof setup.authorization>>["kind"]>(kind: K) => {
    const current = setup.authorization();
    expect(current?.kind).toBe(kind);
    return current as Extract<typeof current, { kind: K }>;
  };
  return { ...fixture, setup, step };
}

it.each([
  ["failed", "Couldn’t renew GitHub access."],
  ["unavailable", "OpenClaw can’t renew GitHub access. An admin can sign in again."],
] as const)("describes %s account renewal apart from the current access", (refreshState, value) => {
  expect(gitHubDetails({ ...availableIdentity, refreshState })).toContainEqual({
    label: "Account renewal",
    value,
  });
  expect(gitHubDetails({ ...availableIdentity, credentialKind: "native" })).toHaveLength(2);
  expect(gitHubDetails(null)).toEqual([]);
});

describe("Sign-in", () => {
  it.each([
    ["personal", false, "danger", "You need read access to view this GitHub account."],
    ["system", false, "danger", "You need admin access to change this GitHub account."],
    ["personal", true, "warn", "Sign in with a personal profile to change My GitHub."],
    ["agent", true, "warn", "You need admin access to change this GitHub account."],
  ] as const)(
    "explains missing %s access (status readable: %s)",
    (scope, statusReadable, kind, description) => {
      const { sync, step } = mountSetup({}, {});
      sync({
        ...(scope === "personal"
          ? { target: { kind: "personal", profileId: "profile-a" } }
          : { scope }),
        statusReadable,
        authorizable: false,
      });
      expect(step("unavailable")).toMatchObject({ status: { kind }, description });
    },
  );

  it("says that the connection is lost before it asks for access", () => {
    const { sync, step } = mountSetup({});
    sync({ connected: false, authorizable: false, statusReadable: false });
    expect(step("unavailable")).toMatchObject({
      status: { kind: "muted", label: "Disconnected" },
      description: null,
    });
  });

  it.each([
    ["access_denied", "GitHub sign-in was denied. Select Continue with GitHub to start again."],
    [
      "expired",
      "This one-time code is no longer active. Select Continue with GitHub to request a new code.",
    ],
    [
      "incorrect_device_code",
      "GitHub rejected the code for this sign-in. Select Continue with GitHub to request a new code.",
    ],
  ] as const)("explains %s and starts again only when asked", async (status, description) => {
    const start = vi
      .fn()
      .mockReturnValueOnce(authorizationCode)
      .mockReturnValueOnce({
        ...authorizationCode,
        requestId: "44444444-4444-4444-8444-444444444444",
        userCode: "FAKE-5678",
      });
    const poll = vi.fn(() => ({ status }));
    const { step } = mountSetup(
      { "tools.github.authorize.start": start, "tools.github.authorize.poll": poll },
      { mutation: true },
    );
    step("connect").start.run();
    await settle(authorizationCode.pollAfterMs);
    expect(step("connect").failure).toEqual({
      status: { kind: "danger", label: expect.any(String) },
      description,
      detail: null,
    });
    await settle(authorizationCode.expiresInMs);
    expect([start.mock.calls.length, poll.mock.calls.length]).toEqual([1, 1]);
    step("connect").start.run();
    await settle();
    expect(start).toHaveBeenCalledTimes(2);
    expect(step("code").code.value).toBe("FAKE-5678");
  });

  it("keeps the raw detail of a failure apart from its summary", async () => {
    const { step } = mountSetup(
      {
        "tools.github.authorize.start": () => {
          throw new Error("Synthetic provider detail");
        },
      },
      { mutation: true },
    );
    step("connect").start.run();
    await settle();
    const { failure } = step("connect");
    expect(failure?.status.label).toBe("Couldn’t sign in to GitHub. Try again.");
    expect(failure?.description).toBeNull();
    expect(failure?.detail).toContain("Synthetic provider detail");
  });

  it("shows the request and the cancellation before the server answers", async () => {
    const start = createDeferredCore<typeof authorizationCode>();
    const cancel = createDeferredCore<{ cancelled: boolean }>();
    const { step } = mountSetup({
      "tools.github.authorize.start": () => start.promise,
      "tools.github.authorize.cancel": () => cancel.promise,
    });
    step("connect").start.run();
    expect(step("starting").status.label).toBe("Requesting code…");
    start.resolve(authorizationCode);
    await settle();
    const code = step("code");
    expect(code).toMatchObject({
      code: { value: "ABCD-1234" },
      open: { href: "https://github.com/login/device" },
      status: { kind: "accent" },
    });
    code.cancel!.run();
    expect(step("code")).toMatchObject({
      status: { label: "Requesting cancellation…" },
      cancel: null,
    });
    cancel.resolve({ cancelled: true });
    await settle();
    expect(step("connect").failure).toBeNull();
  });

  it("allows another attempt after an unconfirmed cancellation", async () => {
    const cancel = vi
      .fn()
      .mockRejectedValueOnce(new Error("Synthetic Gateway detail"))
      .mockResolvedValueOnce({ cancelled: true });
    const { identity, step } = mountSetup({
      "tools.github.authorize.start": () => authorizationCode,
      "tools.github.authorize.cancel": cancel,
    });
    await identity.startAuthorization();
    step("code").cancel!.run();
    await settle();
    expect(step("code")).toMatchObject({
      status: { kind: "warn", label: "Couldn’t confirm cancellation" },
      description: "Sign-in may still be active.",
      detail: expect.stringContaining("Synthetic Gateway detail"),
      cancel: { label: "Try canceling again" },
    });
    step("code").cancel!.run();
    await settle();
    expect(cancel).toHaveBeenCalledTimes(2);
    expect(step("connect").failure).toBeNull();
  });

  it("keeps the code while a failed check repeats by itself", async () => {
    const { identity, step } = mountSetup(
      {
        "tools.github.authorize.start": () => authorizationCode,
        "tools.github.authorize.poll": () => ({ status: "network_error", retryAfterMs: 5_000 }),
      },
      { mutation: true },
    );
    await identity.startAuthorization();
    await settle(authorizationCode.pollAfterMs);
    expect(step("code")).toMatchObject({
      status: {
        kind: "warn",
        label: "Couldn’t check GitHub sign-in. Retrying automatically.",
      },
      code: { value: authorizationCode.userCode },
    });
  });
});

it("retires the saving state when a pending token loses its agent", async () => {
  const secrets = [createDeferredCore<unknown>(), createDeferredCore<unknown>()];
  const [oldSecret, newSecret] = secrets;
  let stored = 0;
  const { identity, sync, setup } = mountSetup(
    async (method) => {
      if (method === "secrets.store.set") {
        return secrets[stored++]!.promise;
      }
      return method === "tools.github.configure"
        ? { ...availableStatus(), agentId: "replacement" }
        : { ok: true };
    },
    { mutation: true, context: { scope: "agent" } },
  );
  const save = async (token: string) => {
    identity.showPatFallback();
    setup.setDraft("token", token);
    setup.save();
    await settle();
    expect(setup.tokenForm()).toMatchObject({ saving: true, saveLabel: "Saving…" });
  };
  await save("synthetic-first-token");
  sync({ agentId: "replacement" });
  await settle();
  expect(setup.tokenForm()?.saving ?? false).toBe(false);
  expect(identity.read().draft.token).toBe("");
  await save("synthetic-new-token");
  oldSecret!.resolve({ ok: true });
  await settle();
  expect(identity.read().status).toBeNull();
  newSecret!.resolve({ ok: true });
  await settle();
  expect(setup.tokenForm()?.saving ?? false).toBe(false);
});

describe("Account of one agent", () => {
  const mountSection = (...options: Parameters<typeof setupRequest>) => {
    const fixture = setupRequest(...options);
    return {
      ...fixture,
      section: createRoot(() => createGitHubIdentitySection(fixture.identity)),
    };
  };

  it("shows a failed read, then the refused token, and clears both on a retry", async () => {
    const first = createDeferredCore<unknown>();
    const retry = createDeferredCore<unknown>();
    const { identity, section } = mountSection(
      vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(retry.promise),
    );
    const reading = identity.verify();
    flush();
    expect(section.health().label).toBe("Loading account status…");
    first.reject(new Error("Synthetic GitHub status unavailable"));
    await expect(reading).rejects.toThrow("Synthetic GitHub status unavailable");
    await settle();
    expect(section.error()).toContain("Synthetic GitHub status unavailable");
    expect(section.health()).toEqual({
      kind: "warn",
      label: "Couldn’t load GitHub account status.",
    });
    expect([section.account(), section.use()]).toEqual([null, null]);
    identity.showPatFallback();
    await identity.configure();
    expect(section.error()).toContain("Paste a fine-grained personal access token first.");
    section.verify()!.run();
    await settle();
    expect(section.error()).toBeNull();
    expect(section.health().label).toBe("Loading account status…");
    expect(section.verify()?.disabled).toBe(true);
    retry.resolve(availableStatus("system"));
    await settle();
    expect([section.account(), section.health().label]).toEqual(["@managed-user", "Verified"]);
  });

  it("shows a missing account only after a read, and forgets it without access", async () => {
    const pending = createDeferredCore<ToolsGitHubStatusResult>();
    const { identity, sync, section } = mountSection(() => pending.promise, {
      context: { scope: "agent" },
    });
    flush();
    expect([section.account(), section.health().label]).toEqual([null, "Status not loaded"]);
    void identity.verify();
    flush();
    expect([section.account(), section.health().label]).toEqual([null, "Loading account status…"]);
    pending.resolve({
      agentId: "main",
      selectedScope: "agent",
      selected: { scope: "agent", configured: false, identity: null },
      effective: {
        ...availableIdentity,
        source: "system-detected",
        credentialState: "unavailable",
        account: null,
      },
    });
    await settle();
    expect([section.account(), section.use()]).toEqual([
      "No verified account",
      "Uses the shared agent account",
    ]);
    sync({ statusReadable: false, configurable: false, authorizable: false });
    flush();
    expect([section.account(), section.verify(), section.health().label]).toEqual([
      null,
      null,
      "Status not loaded",
    ]);
  });
});
