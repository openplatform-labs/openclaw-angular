import type { UsersSelfProfile } from "@openclaw/gateway-protocol";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { createGatewaySelfProfile } from "@ui/app/gateway-store.self-profile.ts";
import { describe, expect, it, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { ProfileIdentityStore } from "./identity.store";
import {
  createProfileGateway,
  createStore,
  profileClient,
  profileHello,
} from "./testing/profile-fixture";

const ORGANIZATION_KEY = "git.coauthor.organization";
const CONSENT_KEY = "git.coauthor.enabled";
const PULL_REQUEST_KEY = "github.prAttribution.enabled";
const organization = { name: "Ada Works", email: "ada@works.example.test", policy: "works:v1" };
const ada: UsersSelfProfile = {
  id: "profile-1",
  displayName: "Ada",
  avatarMime: null,
  mergedInto: null,
  createdAt: 1,
  updatedAt: 2,
  emails: ["ada@example.test"],
  githubIdentity: null,
  hasAvatar: false,
};
const adaUser = { id: ada.id, identity: { type: "profile" as const, id: ada.id }, name: "Ada" };
type Handlers = Record<string, (params: unknown) => unknown>;

const flush = async () => {
  for (let turn = 0; turn < 20; turn += 1) {
    await Promise.resolve();
  }
};

function mount(overrides: Handlers = {}, snapshot: Partial<ApplicationGatewaySnapshot> = {}) {
  let hash = "";
  const handlers: Handlers = {
    "users.self": () => ({ profile: ada }),
    "users.prefs.get": () => ({ status: "ok", entries: {} }),
    "users.prefs.set": () => ({ status: "ok" }),
    ...overrides,
  };
  const request = vi.fn((method: string, params?: unknown) => handlers[method]?.(params));
  const harness = createProfileGateway({
    client: profileClient(request),
    selfUser: adaUser,
    ...snapshot,
  });
  const { gateway } = harness;
  const self = createGatewaySelfProfile({
    getSnapshot: () => gateway.snapshot,
    getConnection: () => gateway.connection,
    publish: (selfUser) => harness.publish({ selfUser }),
  });
  const connect = vi.fn();
  Object.assign(gateway, {
    connect,
    loadSelfProfile: self.load,
    readSelfProfile: self.read,
    invalidateSelfProfile: self.invalidate,
    updateSelfUser: (patch: object) => {
      const { selfUser } = gateway.snapshot;
      if (selfUser) {
        harness.publish({ selfUser: { ...selfUser, ...patch } });
      }
    },
  });
  const uploads = { enabled: true, changed: new Set<() => void>() };
  const navigations = new Set<() => void>();
  const subscribe = () => () => {};
  const context = {
    gateway,
    resourceBasePath: "",
    router: {
      getState: () => ({ location: { pathname: "/profile", search: "", hash } }),
      subscribe: (listener: () => void) => {
        navigations.add(listener);
        return () => navigations.delete(listener);
      },
    },
    config: {
      get current() {
        return { uploadsEnabled: uploads.enabled };
      },
      subscribe: (listener: () => void) => {
        uploads.changed.add(listener);
        return () => uploads.changed.delete(listener);
      },
    },
    agents: { state: { agentsList: null }, ensureList: async () => null, subscribe },
    agentIdentity: { get: () => null, ensure: async () => {}, subscribe },
    scopeUpgrade: { state: { phase: "hidden" }, activate: vi.fn(), subscribe },
  };
  const open = () =>
    createStore(ProfileIdentityStore, gateway, [
      { provide: APPLICATION_CONTEXT, useValue: context },
    ]);
  return {
    ...harness,
    ...open(),
    handlers,
    request,
    connect,
    calls: (method: string) =>
      request.mock.calls.filter(([name]) => name === method).map(([, params]) => params),
    navigate(nextHash = "") {
      hash = nextHash;
      navigations.forEach((listener) => listener());
    },
    setUploads(enabled: boolean) {
      uploads.enabled = enabled;
      uploads.changed.forEach((listener) => listener());
    },
  };
}

describe("reading the profile", () => {
  it("shows the person first and unlocks the fields once the preferences are there", async () => {
    const preferences = Promise.withResolvers<unknown>();
    const page = mount({ "users.prefs.get": () => preferences.promise }, { selfUser: undefined });
    const { store } = page;
    expect(store.phase()).toBe("loading");
    expect(store.access()).not.toBeNull();
    expect(page.calls("users.self")).toEqual([]);
    page.publish({ selfUser: adaUser });
    expect(store.hero()).toMatchObject({ kind: "user", name: "Ada" });
    expect(store.access()).toBeNull();
    await flush();
    expect(store).toSatisfy(() => store.phase() === "ready" && store.displayName() === "Ada");
    expect(store.canEditName()).toBe(false);
    expect(page.calls("users.prefs.get")).toEqual([
      { keys: [CONSENT_KEY, PULL_REQUEST_KEY, ORGANIZATION_KEY] },
    ]);
    preferences.resolve({
      status: "ok",
      entries: { [CONSENT_KEY]: false, [PULL_REQUEST_KEY]: true },
    });
    await flush();
    expect(store.canEditName()).toBe(true);
    expect(store.attribution()).toMatchObject({
      coauthor: { checked: false, disabled: false },
      pullRequests: { checked: true, disabled: false },
    });
  });

  it("keeps the draft through a reconnect, but not for another person", async () => {
    const page = mount();
    const { store } = page;
    await flush();
    store.setDisplayName("Ada draft");
    page.publish({ phase: "reconnecting" });
    expect(store.displayName()).toBe("Ada draft");
    expect(store.canSaveName()).toBe(false);
    const reads = page.calls("users.self").length;
    page.publish({ phase: "connected", selfUser: undefined });
    await flush();
    expect(page.calls("users.self")).toHaveLength(reads);
    page.publish({ selfUser: adaUser });
    await flush();
    expect(store.displayName()).toBe("Ada draft");
    expect(store.canSaveName()).toBe(true);
    page.handlers["users.self"] = () => ({
      profile: { ...ada, id: "profile-2", displayName: "Grace" },
    });
    page.publish({ selfUser: { id: "profile-2", name: "Grace" } });
    expect(store.displayName()).toBe("");
    await flush();
    expect(store.displayName()).toBe("Grace");
  });

  it("drops the profile and a running read when read access is revoked", async () => {
    const page = mount();
    const { store } = page;
    await flush();
    const late = Promise.withResolvers<unknown>();
    page.handlers["users.self"] = () => late.promise;
    store.refresh();
    page.publish({ hello: profileHello([]) });
    expect(store.profile()).toBeNull();
    expect(store.identityPhase()).toBe("unavailable");
    late.resolve({ profile: ada });
    await flush();
    expect(store.profile()).toBeNull();
    expect(store.modelAccountsTarget.read().profileId).toBeNull();
  });

  it("reads again when the gateway reports changed preferences", async () => {
    const page = mount();
    await flush();
    page.handlers["users.prefs.get"] = () => ({
      status: "ok",
      entries: { [PULL_REQUEST_KEY]: true },
    });
    page.emitEvent("users.prefs.changed", {});
    await flush();
    expect(page.store.attribution()?.pullRequests.checked).toBe(true);
  });

  it("explains a failed read", async () => {
    const page = mount({
      "users.self": () => {
        throw new Error("profile store is locked");
      },
    });
    await flush();
    expect(page.store.identityPhase()).toBe("unavailable");
    expect(page.store.identityError()).toContain("profile store is locked");
    expect(page.store.readFailed()).toBe(true);
    page.handlers["users.self"] = () => ({ profile: ada });
    page.store.refresh();
    expect(page.store.readFailed()).toBe(false);
    await flush();
    expect(page.store.identityPhase()).toBe("profile");
  });

  it("asks nothing about a connection without a person or read access", async () => {
    const page = mount({}, { selfUser: null, hello: profileHello([]) });
    await flush();
    expect(page.store.identityPhase()).toBe("unidentified");
    expect(page.store.hero()).toMatchObject({ kind: "agent", handle: "@main" });
    expect(page.store.access()).toMatchObject({ scopes: [] });
    expect(page.request).not.toHaveBeenCalled();
  });

  it("names the section of the address once the page is ready", async () => {
    const page = mount({}, { selfUser: undefined });
    page.navigate("#settings-profile-identity");
    expect(page.store.revealTargetId()).toBeNull();
    page.publish({ selfUser: adaUser });
    await flush();
    expect(page.store.revealTargetId()).toBe("settings-profile-identity");
  });

  it("stops with the page", async () => {
    const pending = Promise.withResolvers<unknown>();
    const page = mount({ "users.self": () => pending.promise });
    page.destroy();
    pending.resolve({ profile: ada });
    await flush();
    page.publish({ selfUser: { id: "profile-2", name: "Grace" } });
    expect(page.calls("users.self")).toHaveLength(1);
    expect(page.calls("users.prefs.get")).toEqual([]);
    expect(page.listeners.size).toBe(0);
  });
});

describe("changing the profile", () => {
  it("saves the name, updates the account label and keeps details only the read returns", async () => {
    let profile: UsersSelfProfile = { ...ada, ssoEmail: "ada@sso.example.test" };
    const page = mount({
      "users.self": () => ({ profile }),
      "users.setDisplayName": (params) => {
        const { ssoEmail: _, ...saved } = {
          ...profile,
          displayName: Object(params).displayName as string,
        };
        return { profile: saved };
      },
    });
    const { store } = page;
    await flush();
    const reread = Promise.withResolvers<unknown>();
    page.handlers["users.self"] = () => reread.promise;
    store.setDisplayName(" Augusta ");
    const saving = store.saveDisplayName();
    expect(store.busy()).toBe("display-name");
    void store.saveDisplayName();
    await flush();
    expect(page.calls("users.setDisplayName")).toEqual([
      { profileId: ada.id, displayName: "Augusta" },
    ]);
    expect(store.profile()?.ssoEmail).toBe("ada@sso.example.test");
    expect(store.modelAccountsTarget.personLabel?.()).toBe("Augusta");
    expect(store.busy()).toBe("display-name");
    profile = { ...profile, displayName: "Augusta" };
    reread.resolve({ profile });
    await saving;
    expect(store.busy()).toBeNull();
    expect(store.hero()?.name).toBe("Augusta");
  });

  it("shows a toggle at once and takes it back when the gateway refuses", async () => {
    const page = mount();
    const { store } = page;
    await flush();
    const answer = Promise.withResolvers<unknown>();
    page.handlers["users.prefs.set"] = () => answer.promise;
    const saving = store.setPullRequestAttribution(true);
    expect(store.attribution()?.pullRequests).toEqual({ checked: true, disabled: true });
    answer.reject(new Error("read-only profile"));
    await saving;
    expect(store.attribution()).toMatchObject({
      pullRequests: { checked: false, disabled: false },
      error: expect.stringContaining("read-only profile"),
    });
  });

  it("asks for consent to the credit on screen and reports that it changed", async () => {
    let entries: Record<string, unknown> = { [ORGANIZATION_KEY]: organization };
    const page = mount({
      "users.prefs.get": () => ({ status: "ok", entries }),
      "users.prefs.set": () => ({ status: "conflict" }),
    });
    const { store } = page;
    await flush();
    expect(store.attribution()?.coauthor).toMatchObject({
      checked: false,
      identity: "Ada Works <ada@works.example.test>",
    });
    entries = { [ORGANIZATION_KEY]: { ...organization, name: "Ada Labs" } };
    await store.setGitCoauthor(true);
    expect(page.calls("users.prefs.set")).toEqual([
      { entries: { [CONSENT_KEY]: true }, expectedEntries: { [ORGANIZATION_KEY]: organization } },
    ]);
    expect(store.attribution()).toMatchObject({
      coauthor: { checked: false, identity: "Ada Labs <ada@works.example.test>" },
      error: expect.any(String),
    });
  });

  it("offers no co-author credit to the gateway owner", async () => {
    const page = mount(
      { "users.self": () => ({ profile: { ...ada, id: "gateway-owner" } }) },
      { selfUser: { id: "gateway-owner", name: "Owner" } },
    );
    await flush();
    expect(page.store.isOwner()).toBe(true);
    expect(page.calls("users.prefs.get")).toEqual([{ keys: [PULL_REQUEST_KEY] }]);
    await page.store.setGitCoauthor(true);
    expect(page.calls("users.prefs.set")).toEqual([]);
  });

  it("stops showing a submitted change on navigation, and forgets it for another person", async () => {
    const page = mount();
    const { store } = page;
    await flush();
    const answer = Promise.withResolvers<unknown>();
    page.handlers["users.prefs.set"] = () => answer.promise;
    const saving = store.setPullRequestAttribution(true);
    page.navigate();
    expect(store.attribution()?.pullRequests).toEqual({ checked: false, disabled: true });
    page.publish({ selfUser: { id: "profile-2", name: "Grace" } });
    answer.resolve({ status: "ok" });
    await saving;
    await flush();
    expect(store.attribution()?.pullRequests.checked).toBe(false);
  });

  it("rejects an unsuitable picture and offers no upload where uploads are off", async () => {
    const page = mount();
    const { store } = page;
    await flush();
    await store.uploadAvatar(new File(["text"], "notes.txt", { type: "text/plain" }));
    expect(store.identityError()).toBeTruthy();
    expect(store.busy()).toBeNull();
    page.setUploads(false);
    expect(store.showAvatarUpload()).toBe(false);
    await store.uploadAvatar(new File(["x"], "me.png", { type: "image/png" }));
    expect(page.calls("users.setAvatar")).toEqual([]);
  });
});
