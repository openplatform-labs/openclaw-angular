import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GatewayRequestError } from "@ui/api/gateway.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import {
  createGatewayFixture,
  createPageInjector,
  gatewayClient,
  gatewayHello,
  type RequestHandler,
} from "../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { logRowFingerprint, type LogsViewport } from "./logs-reader";
import { LogsStore } from "./logs.store";

const READ_DENIED =
  "This connection doesn’t have read access to logs. Ask the person who manages your access to grant it.";

type Tail = ReturnType<typeof tail>;
type Fixture = ReturnType<typeof createGatewayFixture>;

function tail(cursor: number, lines: string[], file = "/log", truncated = false, reset = false) {
  return { cursor, lines, file, size: 0, truncated, reset };
}

function responding(...payloads: Tail[]) {
  return payloads.reduce((mock, payload) => mock.mockResolvedValueOnce(payload), requestMock());
}

const requestMock = () => vi.fn<RequestHandler>();

function pendingRequests() {
  const replies: PromiseWithResolvers<unknown>[] = [];
  const request = requestMock().mockImplementation(() => {
    const reply = Promise.withResolvers<unknown>();
    replies.push(reply);
    return reply.promise;
  });
  return { request, replies };
}

const helloFrom = (bootId: string): ApplicationGatewaySnapshot["hello"] => ({
  ...gatewayHello(),
  server: { version: "1", connId: "c", bootId },
});

async function settle() {
  for (let turn = 0; turn < 12; turn++) {
    await Promise.resolve();
  }
  TestBed.tick();
}

async function poll() {
  await vi.advanceTimersByTimeAsync(2_000);
  await settle();
}

function createSource(request: RequestHandler, patch: Partial<ApplicationGatewaySnapshot> = {}) {
  const source = createGatewayFixture({ client: gatewayClient(request), ...patch });
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_GATEWAY, useValue: source.gateway }],
  });
  return source;
}

async function open() {
  const page = createPageInjector([LogsStore]);
  const store = page.get(LogsStore);
  const viewport = {
    scrollToEnd: vi.fn<LogsViewport["scrollToEnd"]>(),
    readAnchor: vi.fn<LogsViewport["readAnchor"]>(() => null),
    restoreAnchor: vi.fn<LogsViewport["restoreAnchor"]>(),
    cancelRestore: vi.fn<LogsViewport["cancelRestore"]>(),
  };
  store.attachViewport(viewport);
  TestBed.tick();
  await settle();
  return { store, viewport, close: () => page.destroy() };
}

async function setup(request: RequestHandler, patch?: Partial<ApplicationGatewaySnapshot>) {
  const source = createSource(request, patch);
  return { source, ...(await open()) };
}

const lines = (store: LogsStore) => store.rows().map((row) => row.message);
const cursorOf = (request: ReturnType<typeof requestMock>, call: number) =>
  request.mock.calls[call]?.[1];
const abortedCalls = (request: ReturnType<typeof requestMock>) =>
  request.mock.calls.map((call) => call[2]?.signal?.aborted);

function reconnect(source: Fixture, patch: Partial<ApplicationGatewaySnapshot> = {}) {
  source.publish({ phase: "reconnecting" });
  source.publish({ ...patch, phase: "connected" });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("exports the retained buffer and warns only after old rows are evicted", async () => {
  const all = Array.from({ length: 2_001 }, (_, i) => `line ${i + 1}`);
  let cursor = 0;
  const { store } = await setup(async () => {
    const page = all.slice(cursor, cursor + 500);
    cursor += page.length;
    return tail(cursor, page);
  });
  const blobs: Blob[] = [];
  const names: string[] = [];
  vi.stubGlobal(
    "URL",
    class extends URL {
      static override createObjectURL(blob: Blob) {
        blobs.push(blob);
        return "blob:logs";
      }
      static override revokeObjectURL() {}
    },
  );
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    names.push(this.download);
  });
  for (const count of [1_000, 1_500, 2_000]) {
    await poll();
    expect(store.rowCount()).toBe(count);
    expect(store.truncated()).toBe(false);
  }
  await poll();
  expect(store.truncated()).toBe(true);
  await poll();
  expect(store.truncated()).toBe(true);
  expect(store.exportLabel()).toBe("Export visible");
  store.exportRows();
  store.setFilterText("line 2001");
  expect(store.exportLabel()).toBe("Export filtered");
  store.exportRows();
  expect(names[0]).toMatch(/^openclaw-logs-visible-[\d-]+\.log$/);
  expect(names[1]).toMatch(/^openclaw-logs-filtered-/);
  expect(await blobs[0]!.text()).toBe(`${all.slice(1).join("\n")}\n`);
  expect(await blobs[1]!.text()).toBe("line 2001\n");
});

it.each([false, true])("clears truncation on replacement (server reset: %s)", async (reset) => {
  const request = responding(
    tail(100, ["old tail"], "/log", true),
    tail(110, ["next line"]),
    tail(150, ["complete replacement"], "/log", false, reset),
  );
  const { store } = await setup(request);
  expect(cursorOf(request, 0)).toEqual({ cursor: undefined, limit: 500, maxBytes: 250_000 });
  await poll();
  expect(lines(store)).toEqual(["old tail", "next line"]);
  expect(store.truncated()).toBe(true);
  await (reset ? poll() : store.refresh());
  expect(lines(store)).toEqual(["complete replacement"]);
  expect(store.truncated()).toBe(false);
  expect(cursorOf(request, 2)).toMatchObject({ cursor: reset ? 110 : undefined });
});

it("keeps one first request across metadata snapshots, and polls only while connected", async () => {
  const { request, replies } = pendingRequests();
  const { source, store } = await setup(request, { phase: "stopped" });
  await poll();
  expect(request).not.toHaveBeenCalled();
  source.publish({ phase: "connected" });
  expect(store.loading()).toBe(true);
  source.publish({});
  expect(abortedCalls(request)).toEqual([false]);
  replies[0]!.resolve(tail(100, []));
  await settle();
  expect(store.pending()).toBe(false);
  expect(store.emptyMessage()).toBe("No log entries yet.");
  source.publish({});
  expect(request).toHaveBeenCalledOnce();
  await poll();
  expect(cursorOf(request, 1)).toMatchObject({ cursor: 100 });
  expect(store.pending()).toBe(true);
  expect(store.loading()).toBe(false);
});

it.each(["reconnect", "client", "account", "reopen"])(
  "discards unfinished requests on %s",
  async (transition) => {
    const { request, replies } = pendingRequests();
    const { source, store: first, close } = await setup(request);
    let store = first;
    if (transition === "reconnect") {
      reconnect(source);
    } else if (transition === "client") {
      source.publish({ client: gatewayClient(request) });
    } else if (transition === "account") {
      Object.defineProperty(source.gateway, "connectionRevision", { value: 1 });
      source.publish({});
    } else {
      close();
      ({ store } = await open());
    }
    await settle();
    expect(abortedCalls(request)).toEqual([true, false]);
    replies[1]!.resolve(tail(2, ["current"]));
    await settle();
    replies[0]!.resolve(tail(1, ["stale"]));
    await settle();
    expect(lines(store)).toEqual(["current"]);
  },
);

it.each(["same", "changed"])("resumes %s-boot logs and retries failures", async (boot) => {
  const changed = boot === "changed";
  const { request, replies } = pendingRequests();
  const { source, store, viewport } = await setup(request, { hello: helloFrom("original") });
  replies[0]!.resolve(tail(100, ["before"], "/log", true));
  await settle();
  expect(viewport.scrollToEnd).toHaveBeenCalledOnce();
  store.setAutoFollow(false);
  reconnect(source, { hello: helloFrom(changed ? "replacement" : "original") });
  await settle();
  expect(cursorOf(request, 1)).toMatchObject({ cursor: changed ? undefined : 100 });
  expect(lines(store)).toEqual(["before"]);
  if (changed) {
    replies[1]!.reject(new Error("replacement boot is not ready"));
    await settle();
    expect(lines(store)).toEqual(["before"]);
    expect(store.truncated()).toBe(true);
    expect(store.status()).toMatchObject({ stale: true, error: "replacement boot is not ready" });
    await poll();
    expect(cursorOf(request, 2)).toMatchObject({ cursor: undefined });
    replies[2]!.resolve(tail(200, ["after"]));
  } else {
    replies[1]!.resolve(tail(110, ["after"]));
  }
  await settle();
  expect(lines(store)).toEqual(changed ? ["after"] : ["before", "after"]);
  expect(store.truncated()).toBe(!changed);
  expect(store.status().error).toBeNull();
  // A quiet read after a reconnect leaves the reader where it is.
  expect(viewport.scrollToEnd).toHaveBeenCalledOnce();
});

it("clears rows, file and cursor when another account takes over", async () => {
  const request = responding(tail(42, ["old"], "/old"));
  const { source, store } = await setup(request);
  expect(store.file()).toBe("/old");
  Object.defineProperty(source.gateway, "connectionRevision", { value: 1 });
  source.publish({ phase: "connecting" });
  expect(store.rows()).toEqual([]);
  expect(store.file()).toBeNull();
  request.mockResolvedValueOnce(tail(1, ["new"], "/new"));
  source.publish({ phase: "connected" });
  await settle();
  expect(cursorOf(request, 1)).toMatchObject({ cursor: undefined });
  expect(lines(store)).toEqual(["new"]);
});

it("runs one quiet poll at a time", async () => {
  const { request, replies } = pendingRequests();
  const { store } = await setup(request);
  replies[0]!.resolve(tail(1, ["seed"]));
  await settle();
  await poll();
  await poll();
  expect(request).toHaveBeenCalledTimes(2);
  replies[1]!.resolve(tail(2, ["fresh"]));
  await settle();
  expect(lines(store)).toEqual(["seed", "fresh"]);
  await poll();
  expect(cursorOf(request, 2)).toMatchObject({ cursor: 2 });
});

it("reloads a changed log file before publishing any rows from it", async () => {
  const { request, replies } = pendingRequests();
  const { store } = await setup(request);
  replies[0]!.resolve(tail(6, ["A-one"], "/a", true));
  await settle();
  await poll();
  replies[1]!.resolve(tail(18, ["B-tail"], "/b"));
  await settle();
  expect(lines(store)).toEqual(["A-one"]);
  expect(cursorOf(request, 2)).toMatchObject({ cursor: undefined });
  replies[2]!.resolve(tail(18, ["B-one", "B-tail"], "/b"));
  await settle();
  expect(lines(store)).toEqual(["B-one", "B-tail"]);
  expect(store.truncated()).toBe(false);
  expect(store.file()).toBe("/b");
});

it("keeps a first failure visible until a poll recovers", async () => {
  const request = requestMock()
    .mockRejectedValueOnce(new Error("logs unavailable"))
    .mockResolvedValueOnce(tail(2, ["recovered"]));
  const { store } = await setup(request);
  expect(store.status()).toMatchObject({ error: "logs unavailable", hasLoaded: false });
  expect(store.emptyMessage()).toBeNull();
  await poll();
  expect(lines(store)).toEqual(["recovered"]);
  expect(store.status().error).toBeNull();
});

it("clears rows when the gateway revokes read access", async () => {
  const request = responding(tail(1, ["old"])).mockRejectedValueOnce(
    new GatewayRequestError({
      code: "FORBIDDEN",
      message: "permission denied",
      details: {
        code: "MISSING_SCOPE",
        missingScope: "operator.read",
        requiredScopes: ["operator.read"],
      },
    }),
  );
  const { store } = await setup(request);
  await poll();
  expect(store.rows()).toEqual([]);
  expect(store.canExport()).toBe(false);
  expect(store.status()).toMatchObject({ error: READ_DENIED, hasLoaded: false });
});

it("shows the read-access denial without calling logs.tail", async () => {
  const request = requestMock();
  const { store } = await setup(request, { hello: gatewayHello([], ["operator.sessions.read"]) });
  await poll();
  expect(store.status().error).toBe(READ_DENIED);
  expect(store.pending()).toBe(false);
  expect(request).not.toHaveBeenCalled();
});

it("keeps text and level filters active as quiet polls append rows", async () => {
  const line = (message: string, level: string) =>
    JSON.stringify({ message, _meta: { logLevelName: level } });
  const { store } = await setup(
    responding(
      tail(1, [line("alpha info", "INFO"), line("alpha error", "ERROR"), line("beta", "INFO")]),
      tail(2, [line("alpha next", "ERROR"), line("beta next", "ERROR")]),
    ),
  );
  expect(store.levelsName()).toBe("Filter");
  store.setFilterText("alpha");
  store.toggleLevel("info");
  expect(lines(store)).toEqual(["alpha error"]);
  expect(store.levelsName()).toBe("Filter: trace, debug, warn, error, fatal");
  await poll();
  expect(lines(store)).toEqual(["alpha error", "alpha next"]);
  store.setFilterText("nothing");
  expect(store.emptyMessage()).toBe("No log entries match these filters.");
});

it("scrolls to the end when auto-follow is turned on, unless the user scrolls first", async () => {
  const { store, viewport } = await setup(responding(tail(1, ["one"])));
  viewport.scrollToEnd.mockClear();
  store.setAutoFollow(false);
  TestBed.tick();
  expect(viewport.scrollToEnd).not.toHaveBeenCalled();
  store.setAutoFollow(true);
  TestBed.tick();
  expect(viewport.scrollToEnd).toHaveBeenCalledOnce();
  store.setAutoFollow(true);
  store.readerInput();
  TestBed.tick();
  expect(viewport.scrollToEnd).toHaveBeenCalledOnce();
});

function stubNavigation() {
  // As in a browser, where the router replaces the entry on each Back: another object and id.
  const entry = (key: string) =>
    Object.assign(new EventTarget(), {
      id: crypto.randomUUID(),
      key,
    }) as unknown as NavigationHistoryEntry;
  const navigation = Object.assign(new EventTarget(), { currentEntry: entry("logs") });
  vi.stubGlobal("navigation", navigation);
  return {
    entry,
    go(next: NavigationHistoryEntry) {
      navigation.currentEntry = next;
      navigation.dispatchEvent(new Event("currententrychange"));
    },
  };
}

async function leaveAt(index: number, request: RequestHandler) {
  const navigation = stubNavigation();
  const key = `logs-${crypto.randomUUID()}`;
  navigation.go(navigation.entry(key));
  const first = await setup(request, { hello: helloFrom("boot") });
  first.store.setAutoFollow(false);
  const row = first.store.rows()[index]!;
  first.viewport.readAnchor.mockReturnValue({
    id: row.id,
    fingerprint: logRowFingerprint(row),
    withinRow: 7,
  });
  navigation.go(navigation.entry("elsewhere"));
  first.close();
  navigation.go(navigation.entry(key));
  return { ...first, navigation };
}

it("returns to the saved reading position, also when the replay takes several reads", async () => {
  const request = responding(tail(30, ["a", "b", "c"]), tail(20, ["a", "b"]), tail(30, ["c"]));
  await leaveAt(1, request);
  const { store, viewport } = await open();
  expect(store.autoFollow()).toBe(false);
  expect(viewport.restoreAnchor).not.toHaveBeenCalled();
  await poll();
  expect(viewport.restoreAnchor).toHaveBeenCalledExactlyOnceWith(store.rows()[1]!.id, 7, undefined);
  expect(viewport.scrollToEnd).not.toHaveBeenCalled();
  expect(store.autoFollow()).toBe(false);
});

it.each(["new lines", "other file", "another visit"])(
  "follows the end when the saved position is gone: %s",
  async (reason) => {
    const request = responding(
      tail(30, ["a", "b", "c"]),
      reason === "new lines"
        ? tail(40, ["a", "b", "c", "d"])
        : tail(30, ["a", "b", "c"], reason === "other file" ? "/other" : "/log"),
    );
    const { navigation } = await leaveAt(1, request);
    if (reason === "another visit") {
      navigation.go(navigation.entry("another"));
    }
    const { store, viewport } = await open();
    TestBed.tick();
    expect(viewport.restoreAnchor).not.toHaveBeenCalled();
    expect(viewport.scrollToEnd).toHaveBeenCalled();
    expect(store.autoFollow()).toBe(true);
  },
);

it("gives up the saved position when the user scrolls before it is restored", async () => {
  const request = responding(tail(30, ["a", "b", "c"]), tail(20, ["a", "b"]), tail(30, ["c"]));
  await leaveAt(1, request);
  const { store, viewport } = await open();
  store.readerInput();
  await poll();
  expect(viewport.restoreAnchor).not.toHaveBeenCalled();
  expect(store.autoFollow()).toBe(false);
});
