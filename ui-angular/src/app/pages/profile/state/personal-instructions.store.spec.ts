import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { describe, expect, it, vi } from "vitest";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { APPLICATION_RUNTIME } from "../../../core/runtime/application-runtime.token";
import { PersonalInstructionsStore } from "./personal-instructions.store";
import {
  createProfileGateway,
  createStore,
  profileClient,
  profileHello,
} from "./testing/profile-fixture";

type Request = (method: string, params?: unknown) => unknown;
type PersonalFile = {
  agentId: string;
  profileId: string;
  content: string;
  hash: string | null;
  missing: boolean;
};
const file: PersonalFile = {
  agentId: "main",
  profileId: "profile-1",
  content: "Keep it concise.",
  hash: "hash-1",
  missing: false,
};
const other = { ...file, agentId: "other", content: "Other instructions" };

const hello = (options: { scopes?: string[]; connId?: string; multipleProfiles?: boolean } = {}) =>
  profileHello(options.scopes ?? ["operator.read"], {
    server: { connId: options.connId ?? "connection-1" },
    policy: { hasMultipleSessionSharingIdentities: options.multipleProfiles ?? true },
  });

function createOwner<T extends object>(state: T) {
  const listeners = new Set<() => void>();
  return {
    state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    publish(patch: Partial<T>) {
      Object.assign(state, patch);
      listeners.forEach((listener) => listener());
    },
  };
}

type Roster = {
  agentsList: { agents: { id: string }[] } | null;
  agentsError: string | null;
  agentsLoading: boolean;
};

function open(
  request: Request,
  options: { hello?: ReturnType<typeof hello>; signedIn?: boolean; roster?: Roster } = {},
) {
  const source = createProfileGateway({
    client: profileClient(request),
    hello: options.hello ?? hello(),
    selfUser: options.signedIn === false ? null : { id: "profile-1", name: "Ada" },
  });
  const agents = {
    ...createOwner<Roster>(
      options.roster ?? {
        agentsList: { agents: [{ id: "main" }, { id: "other" }] },
        agentsError: null,
        agentsLoading: false,
      },
    ),
    ensureList: vi.fn(async () => null),
  };
  const selection = createOwner<{ selectedId: string | null }>({ selectedId: "main" });
  const confirm = vi.fn(async () => true);
  const { store, destroy } = createStore(PersonalInstructionsStore, source.gateway, [
    { provide: APPLICATION_RUNTIME, useValue: { agents, settingsAgentSelection: selection } },
    { provide: DialogService, useValue: { confirm, dialogs: signal([]) } },
  ]);
  TestBed.tick();
  return {
    store,
    source,
    agents,
    confirm,
    destroy,
    select: (selectedId: string) => selection.publish({ selectedId }),
  };
}

function replies(...results: (Partial<PersonalFile> | Promise<PersonalFile> | Error)[]) {
  const request = vi.fn<Request>();
  for (const result of results) {
    if (result instanceof Error) {
      request.mockImplementationOnce(() => Promise.reject(result));
    } else {
      request.mockReturnValueOnce(result instanceof Promise ? result : { ...file, ...result });
    }
  }
  return request;
}

const idle = (store: PersonalInstructionsStore) =>
  vi.waitFor(() => expect(store.pending()).toBeNull());

async function opened(request = replies({})) {
  const h = open(request);
  await idle(h.store);
  return { ...h, request };
}

describe("PersonalInstructionsStore", () => {
  it("keeps a pending, failed and empty roster apart", () => {
    const request = vi.fn(() => file);
    const { store, agents } = open(request, {
      roster: { agentsList: null, agentsError: null, agentsLoading: true },
    });
    expect(agents.ensureList).toHaveBeenCalledOnce();
    expect(store.phase()).toBe("roster-loading");
    agents.publish({ agentsError: "Roster unavailable", agentsLoading: false });
    expect(store.phase()).toBe("roster-failed");
    expect(store.rosterError()).toContain("Roster unavailable");
    store.retryRoster();
    expect(agents.ensureList).toHaveBeenCalledTimes(2);
    agents.publish({ agentsError: null, agentsList: { agents: [] } });
    expect(store.phase()).toBe("no-agents");
    expect(request).not.toHaveBeenCalled();
    agents.publish({ agentsList: { agents: [{ id: "main" }] } });
    expect(store.phase()).toBe("editor");
    expect(request).toHaveBeenCalledWith("users.personalFile.get", { agentId: "main" });
  });

  it("creates a missing file", async () => {
    const { store, request } = await opened(
      replies({ content: "", hash: null, missing: true }, { content: "New file", hash: "hash-2" }),
    );
    expect([store.missing(), store.canSave()]).toEqual([true, false]);
    store.setDraft("x".repeat(4001));
    expect([store.tooLong(), store.canSave()]).toEqual([true, false]);
    store.setDraft("New file");
    store.save();
    store.save();
    expect(store.pending()).toBe("save");
    await idle(store);
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenLastCalledWith("users.personalFile.set", {
      agentId: "main",
      content: "New file",
      expectedHash: null,
    });
    expect([store.saved(), store.dirty(), store.missing()]).toEqual([true, false, false]);
  });

  it("never loads without a sign-in, access or several profiles", () => {
    const request = vi.fn();
    const { store, source } = open(request, { signedIn: false });
    expect(store.phase()).toBe("unavailable");
    const signIn = store.unavailableMessage();
    source.publish({ selfUser: { id: "profile-1" }, hello: hello({ scopes: [] }) });
    const access = store.unavailableMessage();
    source.publish({ phase: "reconnecting" });
    expect(new Set([signIn, access, store.unavailableMessage()]).size).toBe(3);
    source.publish({ phase: "connected", hello: hello({ multipleProfiles: false }) });
    expect(store.phase()).toBe("hidden");
    expect(request).not.toHaveBeenCalled();
  });

  it("keeps a conflicting draft and confirms before reloading", async () => {
    const { store, request, confirm } = await opened(
      replies({}, new Error("Changed since read"), new Error("Offline"), { content: "External" }),
    );
    store.setDraft("My draft");
    store.save();
    await idle(store);
    expect(store.draft()).toBe("My draft");
    expect(store.error()).toContain("Changed since read");
    confirm.mockResolvedValueOnce(false);
    await store.reload();
    expect(request).toHaveBeenCalledTimes(2);
    await store.reload();
    await idle(store);
    expect(store.draft()).toBe("My draft");
    await store.reload();
    await idle(store);
    expect([store.draft(), store.error()]).toEqual(["External", null]);
  });

  it("never restores a former person's draft", async () => {
    const { store, source, select } = await opened(replies({}, other));
    store.setDraft("Former person's draft");
    select("other");
    await idle(store);
    source.publish({
      selfUser: { id: "profile-2" },
      client: profileClient(() => ({ ...other, profileId: "profile-2" })),
    });
    await idle(store);
    select("main");
    await idle(store);
    expect(store.draft()).not.toBe("Former person's draft");
  });

  it.each(["agent", "profile", "hello", "access"])(
    "retires reads after a %s change",
    async (kind) => {
      const old = Promise.withResolvers<PersonalFile>();
      const current = {
        ...file,
        content: "Current",
        agentId: kind === "agent" ? "other" : "main",
        profileId: kind === "profile" ? "profile-2" : "profile-1",
      };
      const { store, source, select } = open(replies(old.promise, current));
      if (kind === "agent") {
        select("other");
      } else if (kind === "profile") {
        source.publish({ selfUser: { id: "profile-2" } });
      } else {
        source.publish({
          hello: kind === "hello" ? hello({ connId: "connection-2" }) : hello({ scopes: [] }),
        });
      }
      await idle(store);
      old.resolve(file);
      await old.promise;
      await Promise.resolve();
      expect(store.draft()).toBe(kind === "access" ? "" : "Current");
    },
  );

  it("keeps the unsettled draft but ignores the old save after a reconnect", async () => {
    const saving = Promise.withResolvers<PersonalFile>();
    const { store, source } = await opened(replies({}, saving.promise));
    store.setDraft("Old draft");
    store.save();
    source.publish({ client: profileClient(() => ({ ...file, content: "Newer" })) });
    saving.resolve({ ...file, content: "Old draft" });
    await saving.promise;
    await idle(store);
    expect([store.draft(), store.dirty()]).toEqual(["Old draft", true]);
  });

  it.each(["success", "failure"])(
    "keeps newer edits after returning to a pending save: %s",
    async (outcome) => {
      const saving = Promise.withResolvers<PersonalFile>();
      const { store, request, select } = await opened(
        replies({}, saving.promise, other, { content: "Second edit", hash: "hash-3" }),
      );
      store.setDraft("First edit");
      store.save();
      select("other");
      await idle(store);
      select("main");
      expect(store.draft()).toBe("First edit");
      store.setDraft("Second edit");
      if (outcome === "success") {
        saving.resolve({ ...file, content: "First edit", hash: "hash-2" });
        await saving.promise;
        await Promise.resolve();
      } else {
        saving.reject(new Error("Save rejected"));
        await vi.waitFor(() => expect(store.error()).toContain("Save rejected"));
      }
      expect([store.draft(), store.canSave()]).toEqual(["Second edit", true]);
      await Promise.resolve();
      store.save();
      expect(request).toHaveBeenLastCalledWith("users.personalFile.set", {
        agentId: "main",
        content: "Second edit",
        expectedHash: outcome === "success" ? "hash-2" : "hash-1",
      });
      await idle(store);
      expect(store.saved()).toBe(true);
    },
  );

  it.each(["First edit", "Second edit"])("reconciles a background save with %s", async (draft) => {
    const saving = Promise.withResolvers<PersonalFile>();
    const { store, select } = await opened(replies({}, saving.promise, other, other));
    store.setDraft("First edit");
    store.save();
    select("other");
    await idle(store);
    if (draft === "Second edit") {
      select("main");
      store.setDraft(draft);
      select("other");
      await idle(store);
    }
    saving.resolve({ ...file, content: "First edit", hash: "hash-2" });
    await saving.promise;
    await new Promise((resolve) => setTimeout(resolve));
    expect([store.draft(), store.saved()]).toEqual([other.content, false]);
    select("main");
    if (draft === "Second edit") {
      expect([store.draft(), store.canSave()]).toEqual([draft, true]);
    }
  });

  it.each(["success", "failure"])(
    "ignores a replaced save's %s while its replacement is pending",
    async (outcome) => {
      const first = Promise.withResolvers<PersonalFile>();
      const replacement = Promise.withResolvers<PersonalFile>();
      const { store, select } = await opened(
        replies({}, first.promise, other, replacement.promise),
      );
      store.setDraft("Exact draft");
      store.save();
      select("other");
      await idle(store);
      select("main");
      store.save();
      if (outcome === "success") {
        first.resolve({ ...file, content: "Exact draft", hash: "superseded" });
      } else {
        first.reject(new Error("Superseded refusal"));
      }
      await first.promise.catch(() => {});
      await new Promise((resolve) => setTimeout(resolve));
      expect([store.pending(), store.error(), store.dirty()]).toEqual(["save", null, true]);
      replacement.reject(new Error("Current refusal"));
      await idle(store);
      expect(store.error()).toContain("Current refusal");
      expect(store.draft()).toBe("Exact draft");
    },
  );

  it("rejects a reply for another profile", async () => {
    const { store } = await opened(replies({ profileId: "someone-else" }));
    expect([store.hasFile(), store.canSave()]).toEqual([false, false]);
    expect(store.error()).toContain("does not match");
  });

  it("keeps drafts while offline for the same person only", async () => {
    const { store, source, request } = await opened(replies({}));
    store.setDraft("Unsaved");
    source.publish({ phase: "offline", selfUser: null });
    expect(store.phase()).toBe("unavailable");
    source.publish({ phase: "connected", selfUser: { id: "profile-1" } });
    expect(store.draft()).toBe("Unsaved");
    expect(request).toHaveBeenCalledTimes(1);
    source.publish({
      selfUser: { id: "profile-2" },
      client: profileClient(() => ({ ...file, profileId: "profile-2", content: "Other person" })),
    });
    await vi.waitFor(() => expect(store.draft()).toBe("Other person"));
  });
});
