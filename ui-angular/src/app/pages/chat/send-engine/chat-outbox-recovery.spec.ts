import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { t } from "@ui/i18n/index.ts";
import {
  loadDurableComposerStore,
  loadExistingComposerStore,
} from "@ui/lib/chat/composer-draft-store.ts";
import { readChatOutboxRecovery } from "@ui/lib/chat/outbox-recovery.ts";
import {
  notifyStoredChatOutboxChanges,
  readStoredOutboxStore,
  storageTargetForComposer,
  storageTargetForGateway,
  type StoredComposerRecovery,
} from "@ui/lib/chat/outbox-store.ts";
import { chatRunPresentation } from "@ui/pages/chat/chat-run-presentation.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DialogService } from "../../../core/dialogs/dialog.service";
import {
  CHAT_OUTBOX_RECOVERY_STORES,
  chatOutboxRecoveryIdentity,
  createChatOutboxRecovery,
  type ChatOutboxRecoveryStores,
  type RecoveryHost,
} from "./chat-outbox-recovery";
import { accountClient, memoryStorage } from "./testing/chat-send-host";
import { installOutboxBrowserStorage } from "./testing/outbox-browser";

type DraftStore = Awaited<ReturnType<typeof loadDurableComposerStore>>;

const confirm = vi.fn<DialogService["confirm"]>();
const prepare = vi.fn<DraftStore["prepareDurableComposerRecovery"]>();
const readDraft = vi.fn<DraftStore["readDurableComposerDraft"]>();
const discardDraft = vi.fn<DraftStore["discardDurableComposerRecovery"]>();
const loadMutations = vi.fn(() => import("@ui/lib/chat/outbox-recovery-mutations.runtime.ts"));

const draftText = "Saved input for explicit review";
const queuedText = "Saved queued input";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("sessionStorage", memoryStorage());
  confirm.mockReset().mockResolvedValue(true);
  prepare.mockReset().mockResolvedValue({ status: "ready", entries: [] });
  readDraft.mockReset().mockResolvedValue({ status: "not-found", revision: 0 });
  discardDraft.mockReset().mockResolvedValue({ status: "discarded" });
  loadMutations.mockImplementation(
    () => import("@ui/lib/chat/outbox-recovery-mutations.runtime.ts"),
  );
  return () => vi.unstubAllGlobals();
});

function createHost(name = "recovery-owner", sessionKey = "agent:main:main") {
  const request = vi.fn(async () => ({}));
  const host = {
    settings: { gatewayUrl: `ws://${name}.test` },
    connected: true,
    client: accountClient(request),
    agentsList: { defaultId: "main", mainKey: "main", scope: "per-sender" },
    sessionKey,
    currentSessionId: "current-session",
    connectionEpoch: 1,
    chatMessage: "",
    chatAttachments: [],
    chatQueue: [],
    chatMessages: [],
  } satisfies RecoveryHost;
  const typed: RecoveryHost = host;
  return { host: typed, request };
}

function seed(host: RecoveryHost, kind: "draft" | "queue", recovery?: StoredComposerRecovery) {
  const target = recovery
    ? storageTargetForComposer(host)
    : storageTargetForGateway(host.settings.gatewayUrl);
  const legacyDraft = !recovery && kind === "draft";
  sessionStorage.setItem(
    legacyDraft ? target.previousKey : target.key,
    JSON.stringify({
      version: legacyDraft ? 2 : 4,
      gatewayOwner: target.gatewayOwner,
      recovery: recovery ? { fixture: recovery } : {},
      sessions: recovery
        ? {}
        : {
            [legacyDraft ? "global\u0000agent:main" : "agent:main:main\u0000agent:main"]: {
              ...(legacyDraft
                ? { draft: draftText }
                : {
                    queue: [
                      {
                        id: "queued-input",
                        text: queuedText,
                        createdAt: 1,
                        sendRunId: "pending-delivery",
                        sessionId: host.currentSessionId,
                      },
                    ],
                  }),
              draftRevision: 1,
              updatedAt: 1,
            },
          },
    }),
  );
}

function stubbedStores(): ChatOutboxRecoveryStores {
  const store: Partial<DraftStore> = {
    prepareDurableComposerRecovery: prepare,
    readDurableComposerDraft: readDraft,
    discardDurableComposerRecovery: discardDraft,
  };
  const loadDrafts = async () => store as DraftStore;
  return { loadMutations, loadDrafts, loadExistingDrafts: loadDrafts };
}

function mount(initial: RecoveryHost | undefined, stores = stubbedStores()) {
  TestBed.configureTestingModule({
    providers: [
      { provide: DialogService, useValue: { confirm } },
      { provide: CHAT_OUTBOX_RECOVERY_STORES, useValue: stores },
    ],
  });
  const host = signal(initial);
  const identity = signal("current-owner");
  const onRestored = vi.fn();
  const recovery = TestBed.runInInjectionContext(() =>
    createChatOutboxRecovery({ host, identity, onRestored }),
  );
  TestBed.tick();
  return { recovery, host, identity, onRestored };
}

async function mountSeeded(
  kind: "draft" | "queue" = "draft",
  sessionKey?: string,
  stored?: StoredComposerRecovery,
) {
  const fixture = createHost("recovery-owner", sessionKey);
  seed(fixture.host, kind, stored);
  const view = mount(fixture.host);
  await vi.waitFor(() => expect(prepare).toHaveBeenCalled());
  await vi.waitFor(() => expect(view.recovery.rows()).toHaveLength(1));
  const entry = view.recovery.rows()[0]!.entry;
  return { ...fixture, ...view, state: fixture.host, entry };
}

const delivered = (id: string | null) => [
  { role: "user", __openclaw: { id, seq: null, idempotencyKey: "pending-delivery" } },
];

const settle = async () => {
  await vi.dynamicImportSettled();
  await new Promise((resolve) => setTimeout(resolve));
};

describe("reading saved input", () => {
  it("shows nothing without a host, an account or outside private chats", async () => {
    expect(mount(undefined).recovery.rows()).toEqual([]);
    const { host } = createHost();
    seed(host, "draft");
    host.selectedChatSessionIncognito = true;
    TestBed.resetTestingModule();
    const { recovery } = mount(host);
    await settle();
    expect(recovery.rows()).toEqual([]);
    expect(recovery.canRecover()).toBe(false);
    expect(prepare).not.toHaveBeenCalled();
    expect(loadMutations).not.toHaveBeenCalled();
  });

  it("describes a saved draft and a saved queue", async () => {
    const draft = await mountSeeded("draft");
    expect(draft.recovery.rows()[0]).toMatchObject({
      kind: "draft",
      kindLabel: t("chat.outboxRecoveryDraft"),
      preview: draftText,
      sourceLabel: "",
    });
    expect(draft.recovery.rows()[0]!.updatedLabel).not.toBe("");
    expect(draft.recovery.canRecover()).toBe(true);
    sessionStorage.clear();
    TestBed.resetTestingModule();
    const queued = await mountSeeded("queue");
    expect(queued.recovery.rows()[0]).toMatchObject({ kind: "queued", preview: queuedText });
  });

  it("retires durable delivery receipts from the run owner", async () => {
    const { host } = createHost();
    seed(host, "queue");
    const { recovery } = mount(host);
    await settle();
    const initialReads = prepare.mock.calls.length;
    chatRunPresentation(host).publish();
    await settle();
    expect(prepare).toHaveBeenCalledTimes(initialReads);

    host.chatMessages = delivered(null);
    chatRunPresentation(host).publish();
    await vi.waitFor(() => expect(prepare).toHaveBeenCalledTimes(initialReads + 1));
    await settle();
    expect(readChatOutboxRecovery(host).entries).toHaveLength(1);

    host.chatMessages = delivered("delivered");
    chatRunPresentation(host).publish();
    await vi.waitFor(() => expect(recovery.rows()).toEqual([]));
    expect(readChatOutboxRecovery(host).entries).toEqual([]);
  });

  it.each(["removed", "reconnect"] as const)(
    "keeps a receipt when the pane is %s while retirement loads",
    async (reason) => {
      const loading = Promise.withResolvers<void>();
      loadMutations.mockImplementation(async () => {
        await loading.promise;
        return import("@ui/lib/chat/outbox-recovery-mutations.runtime.ts");
      });
      const { host } = createHost();
      seed(host, "queue");
      host.chatMessages = delivered("delivered");
      mount(host);
      await vi.waitFor(() => expect(loadMutations).toHaveBeenCalledOnce());
      const before = JSON.stringify(readChatOutboxRecovery(host));
      if (reason === "removed") {
        TestBed.resetTestingModule();
      } else {
        host.connectionEpoch = 2;
      }
      loading.resolve();
      await settle();
      expect(JSON.stringify(readChatOutboxRecovery(host))).toBe(before);
    },
  );

  it("reports capacity without deleting legacy input", async () => {
    const { state, recovery, request } = await mountSeeded();
    const target = storageTargetForGateway(state.settings.gatewayUrl);
    const legacy = JSON.stringify({
      version: 3,
      gatewayOwner: target.gatewayOwner,
      sessions: Object.fromEntries(
        Array.from({ length: 81 }, (_, index) => [
          String(index),
          { draft: "Retained legacy input", updatedAt: index + 1 },
        ]),
      ),
    });
    sessionStorage.setItem(target.blobKey, legacy);
    notifyStoredChatOutboxChanges();
    await vi.waitFor(() => expect(recovery.error()).toBe(t("chat.outboxRecoveryFull")));
    expect(recovery.canRecover()).toBe(true);
    expect(sessionStorage.getItem(target.blobKey)).toBe(legacy);
    expect(request).not.toHaveBeenCalled();
  });

  it("keeps a storage error until a background refresh succeeds", async () => {
    prepare.mockResolvedValue({ status: "storage-failed" });
    const { recovery } = await mountSeeded();
    const failed = t("chat.outboxRecoveryStorageFailed");
    await vi.waitFor(() => expect(recovery.error()).toBe(failed));
    for (const status of ["storage-failed", "ready"] as const) {
      const refresh = Promise.withResolvers<Awaited<ReturnType<typeof prepare>>>();
      prepare.mockReturnValue(refresh.promise);
      const reads = prepare.mock.calls.length;
      notifyStoredChatOutboxChanges();
      notifyStoredChatOutboxChanges();
      await vi.waitFor(() => expect(prepare).toHaveBeenCalledTimes(reads + 1));
      expect(recovery.error()).toBe(failed);
      refresh.resolve(status === "ready" ? { status, entries: [] } : { status });
      await vi.waitFor(() => expect(recovery.error()).toBe(status === "ready" ? "" : failed));
    }
  });

  it("shows durable drafts when receipt retirement cannot load", async () => {
    loadMutations.mockRejectedValue(new Error("chunk failed"));
    prepare.mockImplementation(async (owner) => ({
      status: "ready",
      entries: [
        {
          owner,
          scopeKey: "recovery:draft",
          revision: 1,
          writeId: "saved-draft",
          updatedAt: 1,
          text: "Independent saved draft",
          attachmentNames: [],
        },
      ],
    }));
    const { host } = createHost();
    seed(host, "queue");
    const { recovery } = mount(host);
    await vi.waitFor(() =>
      expect(recovery.rows().map(({ preview, key }) => [key.split(":")[0], preview])).toEqual([
        ["outbox", queuedText],
        ["draft", "Independent saved draft"],
      ]),
    );
    await vi.waitFor(() => expect(recovery.error()).toBe(t("chat.outboxRecoveryStorageFailed")));
    await recovery.discard(recovery.rows()[1]!.entry);
    expect(discardDraft).toHaveBeenCalledOnce();
  });

  it("drops the previous owner's rows as soon as the owner changes", async () => {
    const { recovery, host, state } = await mountSeeded();
    const before = JSON.stringify(readChatOutboxRecovery(state));
    host.set(createHost("recovery-successor").host);
    expect(recovery.rows()).toEqual([]);
    TestBed.tick();
    await settle();
    expect(recovery.rows()).toEqual([]);
    expect(JSON.stringify(readChatOutboxRecovery(state))).toBe(before);
  });
});

describe("restoring and deleting", () => {
  it("clears a failure on retry, admits one review and restores the draft", async () => {
    const { state, recovery, entry, onRestored, request } = await mountSeeded();
    readDraft.mockResolvedValueOnce({ status: "storage-failed" });
    await recovery.restore(entry);
    expect(recovery.error()).toBe(t("chat.outboxRecoveryStorageFailed"));
    expect(recovery.busy()).toBe(false);

    const review = Promise.withResolvers<boolean>();
    confirm.mockReturnValue(review.promise);
    const restoring = recovery.restore(entry);
    void recovery.restore(entry);
    void recovery.discard(entry);
    expect(recovery.busy()).toBe(true);
    expect(recovery.error()).toBe("");
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledOnce());
    expect(confirm.mock.calls[0]![0]).toMatchObject({ details: draftText });
    review.resolve(true);
    await restoring;

    expect(onRestored).toHaveBeenCalledOnce();
    expect(recovery.busy()).toBe(false);
    expect(recovery.rows()).toEqual([]);
    const stored = readStoredOutboxStore(sessionStorage, storageTargetForComposer(state));
    expect(stored.sessions["agent:main:main\u0000agent:main"]?.draft).toBe(draftText);
    expect(request).not.toHaveBeenCalled();
  });

  it("deletes only after confirmation, and while the composer holds a draft", async () => {
    const { state, recovery, entry, onRestored } = await mountSeeded();
    state.chatMessage = "Keep this composer draft";
    confirm.mockResolvedValueOnce(false);
    await recovery.discard(entry);
    expect(readChatOutboxRecovery(state).entries).toHaveLength(1);
    await recovery.discard(entry);
    expect(confirm.mock.lastCall![0]).toMatchObject({ danger: true, details: draftText });
    expect(readChatOutboxRecovery(state).entries).toEqual([]);
    expect(recovery.rows()).toEqual([]);
    expect(onRestored).not.toHaveBeenCalled();
    expect(state.chatMessage).toBe("Keep this composer draft");
  });

  it("does not restore over input that is already in the composer", async () => {
    const { state, recovery, entry } = await mountSeeded();
    state.chatMessage = "New draft";
    await recovery.restore(entry);
    expect(confirm).not.toHaveBeenCalled();
    expect(recovery.error()).toBe(t("chat.outboxRecoveryConflict"));
  });

  it.each(["restore", "discard"] as const)(
    "retires a pending %s review when the owner changes",
    async (operation) => {
      const review = Promise.withResolvers<boolean>();
      confirm.mockReturnValue(review.promise);
      const { state, recovery, entry, identity, onRestored } = await mountSeeded();
      const pending = recovery[operation](entry);
      await vi.waitFor(() => expect(confirm).toHaveBeenCalledOnce());
      identity.set("next-owner");
      TestBed.tick();
      expect(recovery.busy()).toBe(false);
      review.resolve(true);
      await pending;
      expect(readChatOutboxRecovery(state).entries).toHaveLength(1);
      expect(onRestored).not.toHaveBeenCalled();
    },
  );

  it("reads and writes the original bare address", async () => {
    const sessionKey = "MAIN:THREAD:$Ab";
    const storedKey = `${sessionKey}\u0000agent:main`;
    const { state, recovery, entry, onRestored } = await mountSeeded("draft", sessionKey);
    await recovery.restore(entry);
    expect(onRestored).toHaveBeenCalledOnce();
    expect(readDraft.mock.calls.map(([scope]) => scope.scopeKey)).toEqual([
      `chat:v3:${storedKey}`,
      `chat:v3:${storedKey}`,
    ]);
    const stored = readStoredOutboxStore(sessionStorage, storageTargetForComposer(state));
    expect(stored.sessions[storedKey]?.draft).toBe(draftText);
    expect(stored.sessions["main:thread:$Ab\u0000agent:main"]).toBeUndefined();
  });

  it("stops when the destination already has a durable draft", async () => {
    readDraft.mockResolvedValue({
      status: "found",
      draft: { text: "Existing", revision: 1, writeId: "occupied", attachments: [] },
    });
    const { state, recovery, entry, onRestored } = await mountSeeded();
    const before = readChatOutboxRecovery(state);
    await recovery.restore(entry);
    expect(recovery.error()).toBe(t("chat.outboxRecoveryConflict"));
    expect(confirm).not.toHaveBeenCalled();
    expect(onRestored).not.toHaveBeenCalled();
    expect(readChatOutboxRecovery(state)).toEqual(before);
  });

  it.each([
    [true, "chat.outboxRecoveryDestinationMismatch"],
    [false, "chat.outboxRecoveryDestinationUnavailable"],
  ] as const)("explains a saved action whose destination is known=%s", async (known, message) => {
    const source = "agent:main:original";
    const { state, recovery, entry, onRestored } = await mountSeeded("queue", "agent:main:review", {
      sourceVersion: 4,
      sourceScopeKey: known ? `${source}\u0000agent:main` : "unverifiable",
      session: {
        updatedAt: 1,
        queue: [
          {
            id: "restricted",
            text: "Retained saved action",
            createdAt: 1,
            agentId: "main",
            ...(known ? { sessionKey: source } : {}),
            localCommandName: "compact",
          },
        ],
      },
    });
    const before = readChatOutboxRecovery(state);
    await recovery.restore(entry);
    expect(recovery.error()).toBe(t(message));
    expect(readChatOutboxRecovery(state)).toEqual(before);
    expect(onRestored).not.toHaveBeenCalled();
  });
});

describe("durable drafts in IndexedDB", () => {
  const savedText = "Draft from before the update";
  const contents = "Attached before the update";

  async function mountDurable() {
    installOutboxBrowserStorage();
    const { host } = createHost();
    const store = await loadDurableComposerStore();
    const owner = {
      gatewayOwner: storageTargetForGateway(host.settings.gatewayUrl).gatewayOwner,
      recoveryScope: host.client!.recoveryScope!,
    };
    const legacy = { ...owner, scopeKey: "global\u0000agent:main" };
    const destination = { ...owner, scopeKey: "chat:v3:agent:main:main\u0000agent:main" };
    const file = {
      blob: new Blob([contents], { type: "text/plain" }),
      mimeType: "text/plain",
      fileName: "notes.txt",
      sizeBytes: contents.length,
    };
    await expect(
      store.writeDurableComposerDraft(
        legacy,
        { text: savedText, revision: 1, attachments: [file] },
        { expectedRevision: 0, writeId: "legacy-write" },
      ),
    ).resolves.toMatchObject({ status: "persisted" });
    const stores = {
      loadMutations,
      loadDrafts: loadDurableComposerStore,
      loadExistingDrafts: loadExistingComposerStore,
    };
    const view = mount(host, stores);
    await vi.waitFor(() => expect(view.recovery.rows()).toHaveLength(1));
    const row = view.recovery.rows()[0]!;
    expect(JSON.stringify(row)).toContain(savedText);
    expect(JSON.stringify(row)).toContain("notes.txt");
    return { ...view, state: host, store, legacy, destination, entry: row.entry };
  }

  it("moves the draft and its file to the open chat", async () => {
    const { recovery, onRestored, store, legacy, destination, entry } = await mountDurable();
    await recovery.restore(entry);
    expect(recovery.error()).toBe("");
    expect(onRestored).toHaveBeenCalledOnce();
    const restored = await store.readDurableComposerDraft(destination);
    expect(restored).toMatchObject({
      status: "found",
      draft: { text: savedText, attachments: [{ fileName: "notes.txt" }] },
    });
    const blob = restored.status === "found" ? restored.draft.attachments[0]?.blob : undefined;
    await expect(new Response(blob).text()).resolves.toBe(contents);
    await expect(store.readDurableComposerDraft(legacy)).resolves.toMatchObject({
      status: "not-found",
    });
    await vi.waitFor(() => expect(recovery.rows()).toEqual([]));
  });

  it("deletes the draft after confirmation", async () => {
    const { recovery, onRestored, store, legacy, destination, entry } = await mountDurable();
    confirm.mockResolvedValueOnce(false);
    await recovery.discard(entry);
    await expect(store.readDurableComposerDraft(legacy)).resolves.toMatchObject({
      status: "found",
    });
    await recovery.discard(entry);
    await vi.waitFor(() => expect(recovery.rows()).toEqual([]));
    for (const scope of [legacy, destination]) {
      await expect(store.readDurableComposerDraft(scope)).resolves.toMatchObject({
        status: "not-found",
      });
    }
    expect(onRestored).not.toHaveBeenCalled();
  });

  it("keeps both drafts when another tab writes during the review", async () => {
    const { recovery, onRestored, store, legacy, destination, entry } = await mountDurable();
    confirm.mockImplementationOnce(async () => {
      await store.writeDurableComposerDraft(
        destination,
        { text: "Written in another tab", revision: 1, attachments: [] },
        { expectedRevision: 0, writeId: "other-tab" },
      );
      return true;
    });
    await recovery.restore(entry);
    expect(recovery.error()).toBe(t("chat.outboxRecoveryConflict"));
    expect(onRestored).not.toHaveBeenCalled();
    await expect(store.readDurableComposerDraft(destination)).resolves.toMatchObject({
      draft: { text: "Written in another tab" },
    });
    await expect(store.readDurableComposerDraft(legacy)).resolves.toMatchObject({
      draft: { text: savedText },
    });
  });
});

it("changes identity with the account, conversation and physical session", () => {
  const base = {
    settings: { gatewayUrl: "ws://identity.test" },
    connected: true,
    client: createHost().host.client,
    sessionKey: "agent:main:main",
    currentSessionId: "one",
    agentsList: null,
    hello: null,
    assistantAgentId: "main",
  } as unknown as Parameters<typeof chatOutboxRecoveryIdentity>[0];
  const identities = [
    base,
    { ...base, connected: false },
    { ...base, sessionKey: "agent:main:other" },
    { ...base, currentSessionId: "two" },
  ].map(chatOutboxRecoveryIdentity);
  expect(new Set(identities).size).toBe(4);
});
