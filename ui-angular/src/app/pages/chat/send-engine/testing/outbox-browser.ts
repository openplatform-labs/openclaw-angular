import { restorePropertyDescriptor } from "@ui/test-helpers/property-descriptor.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, onTestFinished, vi } from "vitest";

type FakeTimerOptions = NonNullable<Parameters<typeof vi.useFakeTimers>[0]>;

const DATABASE = "openclaw-control-ui";
const { Blob: NodeBlob, File: NodeFile } =
  await vi.importActual<Pick<typeof globalThis, "Blob" | "File">>("node:buffer");

/** The default of Vitest without setImmediate. */
const FAKE_TIMERS: NonNullable<FakeTimerOptions["toFake"]> = [
  "Date",
  "setTimeout",
  "clearTimeout",
  "setInterval",
  "clearInterval",
  "performance",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "requestIdleCallback",
  "cancelIdleCallback",
];

/**
 * Test support only: substitute for ui/src/pages/chat/outbox-browser.test-support.ts. The original
 * spies on an ES module export, which a bundle does not allow, so this replaces FileReader.
 */
export function useChatSendBrowserFixture(): void {
  beforeEach(() => {
    onTestFinished(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });
    installOutboxBrowserStorage();
    vi.stubGlobal("sessionStorage", createStorageMock());
    vi.stubGlobal("requestAnimationFrame", () => 1);
    vi.stubGlobal("cancelAnimationFrame", () => undefined);
  });
}

export function installOutboxBrowserStorage(): void {
  // fake-indexeddb runs on setImmediate. Under fake timers an open would never finish, and the
  // bundle shares that one connection with every later file.
  vi.setConfig({ fakeTimers: { toFake: FAKE_TIMERS } });
  onTestFinished(() => vi.resetConfig());
  const factory = new IDBFactory();
  vi.stubGlobal("indexedDB", factory);
  // IndexedDB clones values as Node does, and Node cannot clone the jsdom versions.
  vi.stubGlobal("Blob", NodeBlob);
  vi.stubGlobal("File", NodeFile);
  vi.stubGlobal("FileReader", NodeFileReader);
  const descriptor = Object.getOwnPropertyDescriptor(navigator, "locks");
  const target = navigator;
  const locks = documentLocks.get(target) ?? createDocumentLocks();
  documentLocks.set(target, locks);
  Object.defineProperty(target, "locks", { configurable: true, value: locks });
  onTestFinished(async () => {
    try {
      await new Promise<void>((resolve, reject) => {
        const request = factory.deleteDatabase(DATABASE);
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
      });
    } finally {
      restorePropertyDescriptor(target, "locks", descriptor);
    }
  });
}

/** Reads the Blob of node:buffer, which the jsdom reader rejects. */
class NodeFileReader extends EventTarget {
  result: string | null = null;
  error: unknown = null;

  readAsDataURL(blob: Blob): void {
    blob.arrayBuffer().then(
      (bytes) => {
        this.result = `data:${blob.type};base64,${base64(new Uint8Array(bytes))}`;
        this.dispatchEvent(new Event("load"));
      },
      (error: unknown) => {
        this.error = error;
        this.dispatchEvent(new Event("error"));
      },
    );
  }
}

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

const documentLocks = new WeakMap<Navigator, ReturnType<typeof createDocumentLocks>>();

function createDocumentLocks() {
  const held = new Set<string>();
  return {
    async request(
      name: string,
      options: LockOptions,
      callback: (lock: Lock | null) => unknown,
    ): Promise<unknown> {
      if (!options.ifAvailable || (options.mode && options.mode !== "exclusive")) {
        throw new Error("This lock stand-in supports exclusive ifAvailable locks only");
      }
      if (held.has(name)) {
        return callback(null);
      }
      held.add(name);
      try {
        return await callback({ name, mode: "exclusive" });
      } finally {
        held.delete(name);
      }
    },
  };
}
