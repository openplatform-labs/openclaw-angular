import { TestBed } from "@angular/core/testing";
import { createSessionRouteRow } from "@ui/pages/chat/route-resolution.test-support.ts";
import type { SessionsResolveResult } from "@openclaw/gateway-protocol";
import type { GatewayHelloOk } from "@ui/api/gateway.ts";
import { gatewayHello } from "../../../core/adapters/testing/gateway-fixture";
import { prewarmChatSnapshot } from "@ui/pages/chat/chat-snapshot-prewarm.ts";
import { clearStoredChatSnapshots } from "@ui/pages/chat/session-snapshot-invalidation.ts";
import { SessionSnapshotStore } from "@ui/pages/chat/session-snapshot-store.ts";
import { writeSnapshotFixture } from "@ui/pages/chat/session-snapshot.test-support.ts";
import { IDBFactory } from "fake-indexeddb";
import { onTestFinished } from "vitest";
import { createResolverFixture, locationOf } from "./testing/route-fixture";

const uuid = "12345678-90ab-cdef-1234-567890abcdef";
const sessionKey = `agent:main:dashboard:${uuid}`;
// A hash keeps the loader from showing the session before the Gateway confirms it.
const short = "/chat/main/research-12345678#message";
const found = (key = sessionKey): SessionsResolveResult => ({ ok: true, key, agentId: "main" });
const missing: SessionsResolveResult = { ok: false };
const isLoad = (parameters: unknown) =>
  typeof parameters === "object" && parameters !== null && "shortId" in parameters;

type Fixture = ReturnType<typeof createResolverFixture>;
const requests = ({ request }: Fixture) => ({
  loads: request.mock.calls.filter(([, parameters]) => isLoad(parameters)).length,
  checks: request.mock.calls.filter(([, parameters]) => !isLoad(parameters)).length,
});
/** Answers a short reference and a full key differently. */
const answer = (f: Fixture, load: () => unknown, check: () => unknown) =>
  f.request.mockImplementation(async (_method, parameters) =>
    isLoad(parameters) ? load() : check(),
  );
const shownKey = ({ resolver }: Fixture) => {
  const data = resolver.data();
  return data?.kind === "session" ? data.sessionKey : data?.kind;
};

describe("createChatRouteResolver", () => {
  it("resolves the address and reports the session", async () => {
    const f = createResolverFixture("/chat/main");
    expect(f.resolver.state()).toEqual({ kind: "pending" });
    expect(f.source.status()).toEqual({ kind: "pending" });
    expect(f.report.resolved).not.toHaveBeenCalled();

    await f.settle();
    expect(f.resolver.data()).toMatchObject({ kind: "session", sessionKey: "agent:main:main" });
    expect(f.source.status()).toEqual({ kind: "ready", retain: true });
    expect(f.report.resolved).toHaveBeenCalledExactlyOnceWith(
      locationOf("/chat/main"),
      f.resolver.data(),
    );
  });

  it("keeps the session for another hash, and reports the new address", async () => {
    const f = createResolverFixture("/chat/main");
    await f.settle();
    const data = f.resolver.data();

    f.open("/chat/main#message");
    expect(f.source.status()).toEqual({ kind: "ready", retain: true });
    expect(f.resolver.loading()).toBe(false);
    expect(f.resolver.data()).toBe(data);
    expect(f.report.resolved).toHaveBeenLastCalledWith(locationOf("/chat/main#message"), data);
  });

  it("loads again for another search, path and face, and shows the last session meanwhile", async () => {
    const f = createResolverFixture("/chat/main");
    await f.settle();

    f.open("/chat/main?draft=hello");
    expect(f.source.status()).toEqual({ kind: "pending" });
    expect(shownKey(f)).toBe("agent:main:main");
    await f.settle();
    expect(f.resolver.data()).toMatchObject({ draft: "hello" });

    f.open("/chat/research");
    expect(shownKey(f)).toBe("agent:main:main");
    await f.settle();
    expect(shownKey(f)).toBe("agent:research:main");

    f.open("/dashboard/research", "dashboard");
    await f.settle();
    expect(f.resolver.data()).toMatchObject({ face: "dashboard" });
  });

  it("forgets the session when the Gateway has another account", async () => {
    const f = createResolverFixture("/chat/main");
    await f.settle();
    f.publishGateway({ selfUser: { id: "someone-else" } });
    TestBed.tick();
    expect(f.resolver.data()).toBeUndefined();
    expect(f.source.status()).toEqual({ kind: "pending" });
    await f.settle();
    expect(shownKey(f)).toBe("agent:main:main");
  });

  it("stays on the page through the replacement by the canonical address", async () => {
    const f = createResolverFixture(short);
    f.request.mockResolvedValue({ ...found(), displayName: "Deploy Monitor" });
    await f.settle();
    const data = f.resolver.data();
    if (data?.kind !== "session" || !data.canonicalLocation) {
      throw new Error("Expected a canonical address");
    }
    const { pathname, search, hash } = data.canonicalLocation;
    expect(pathname).toBe("/chat/main/deploy-monitor-12345678");

    f.open(`${pathname}${search}${hash}`);
    expect(shownKey(f)).toBe(sessionKey);
    await f.settle();
    expect(shownKey(f)).toBe(sessionKey);
    expect(requests(f)).toEqual({ loads: 1, checks: 0 });
  });

  it("drops the answer for an address that was left", async () => {
    const f = createResolverFixture(short);
    const late = Promise.withResolvers<unknown>();
    f.request.mockReturnValue(late.promise);
    await vi.waitFor(() => expect(f.request).toHaveBeenCalledOnce());

    f.open("/chat/research");
    late.resolve(found());
    await f.settle();
    expect(shownKey(f)).toBe("agent:research:main");
    expect(f.report.resolved).toHaveBeenCalledOnce();
  });

  it("shows a known address at once and checks it in the background", async () => {
    const f = createResolverFixture(short);
    f.request.mockResolvedValue(found());
    await f.settle();
    f.open("/chat/research");
    await f.settle();

    f.request.mockResolvedValue(missing);
    f.open(short);
    expect(shownKey(f)).toBe(sessionKey);
    expect(f.source.status()).toEqual({ kind: "ready", retain: true });
    expect(f.resolver.loading()).toBe(true);
    await f.settle();
    expect(shownKey(f)).toBe("missing-session");
    expect(f.source.status()).toEqual({ kind: "ready", retain: false });
  });

  it("does not show an address again that was left half an hour ago", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const f = createResolverFixture(short);
    f.request.mockResolvedValue(found());
    await f.settle();
    f.open("/chat/research");
    await f.settle();
    vi.setSystemTime(Date.now() + 30 * 60_000);
    f.open(short);
    expect(f.source.status()).toEqual({ kind: "pending" });
    expect(shownKey(f)).toBe("agent:research:main");
    await f.settle();
    expect(shownKey(f)).toBe(sessionKey);
  });

  it("checks the session once when the reader comes back from another page", async () => {
    const f = createResolverFixture(short);
    f.request.mockResolvedValue(found());
    await f.settle();
    f.openOther();
    expect(f.resolver.loading()).toBe(false);
    f.open(short);
    expect(shownKey(f)).toBe(sessionKey);
    await f.settle();
    expect(requests(f).loads).toBe(2);
  });

  it("reports an address without a session", async () => {
    const f = createResolverFixture("/chat/main");
    await f.settle();
    f.open("/dashboard/main");
    await f.settle();
    expect(f.resolver.state()).toEqual({ kind: "not-found" });
    expect(f.source.status()).toEqual({ kind: "not-found" });
    expect(f.report.failed).toHaveBeenCalledExactlyOnceWith(locationOf("/dashboard/main"));
  });

  it("reports a failure, and loads again on request", async () => {
    const f = createResolverFixture(short);
    const error = new Error("Access denied");
    f.request.mockRejectedValue(error);
    await f.settle();
    expect(f.source.status()).toEqual({ kind: "error", error });
    expect(f.report.failed).toHaveBeenCalledExactlyOnceWith(locationOf(short));

    f.request.mockResolvedValue(found());
    await f.source.reload?.();
    expect(f.source.status()).toEqual({ kind: "ready", retain: true });
    expect(shownKey(f)).toBe(sessionKey);
  });

  it("checks the open session by its key on a reload", async () => {
    const f = createResolverFixture(short);
    f.request.mockResolvedValue(found());
    await f.settle();
    await f.resolver.reload();
    expect(f.request).toHaveBeenLastCalledWith(
      "sessions.resolve",
      expect.objectContaining({ reference: { key: sessionKey } }),
    );
    expect(requests(f)).toEqual({ loads: 1, checks: 1 });
  });

  it("ends with the page", async () => {
    const f = createResolverFixture(short);
    const late = Promise.withResolvers<unknown>();
    f.request.mockReturnValue(late.promise);
    await vi.waitFor(() => expect(f.request).toHaveBeenCalledOnce());
    f.injector.destroy();
    late.resolve(found());
    await new Promise((resolve) => setTimeout(resolve));
    expect(f.report.close).toHaveBeenCalledOnce();
    expect(f.report.resolved).not.toHaveBeenCalled();
    expect(f.routerListeners.size).toBe(0);
  });
});

/** ui/src/app/session-route-recovery.test.ts, against the resolver. */
describe("reconnect", () => {
  it("checks a session that was opened offline on the first connection", async () => {
    const f = createResolverFixture(short, {
      phase: "connecting",
      cachedSessions: [createSessionRouteRow({ key: sessionKey })],
      prepare: (context) => {
        context.sessions.state.resultCached = true;
      },
    });
    await f.settle();
    expect(shownKey(f)).toBe(sessionKey);
    expect(f.request).not.toHaveBeenCalled();

    f.request.mockResolvedValue(missing);
    f.reconnect();
    await vi.waitFor(() => {
      TestBed.tick();
      expect(shownKey(f)).toBe("missing-session");
    });
    expect(f.request).toHaveBeenCalledWith(
      "sessions.resolve",
      expect.objectContaining({ reference: { key: sessionKey } }),
    );
  });

  // From ui/src/pages/chat/route-snapshot.test.ts, which starts the Solid router.
  it.each(
    (["snapshot", "roster"] as const).flatMap((source) =>
      (["same", "deleted", "moved"] as const).map((outcome) => ({ source, outcome })),
    ),
  )("asks once about a session known from the $source, which is $outcome", async (example) => {
    const { source, outcome } = example;
    const gatewayUrl = "ws://snapshot.example";
    if (source === "snapshot") {
      vi.stubGlobal("indexedDB", new IDBFactory());
      onTestFinished(async () => {
        await clearStoredChatSnapshots();
        vi.unstubAllGlobals();
      });
      const cacheKey = `scope:["${gatewayUrl}","account-a"]\u0000${sessionKey}`;
      const store = new SessionSnapshotStore();
      writeSnapshotFixture(store, cacheKey, {
        messages: [{ role: "assistant", content: "Remembered" }],
        sessionId: "stored-session",
        pagination: { hasMore: false, completeSnapshot: true },
      });
      await store.flush();
      void prewarmChatSnapshot(cacheKey);
    }
    const f = createResolverFixture(`/chat/main/${uuid.replaceAll("-", "")}`, {
      phase: source === "roster" ? "connecting" : "connected",
      cachedSessions: source === "roster" ? [createSessionRouteRow({ key: sessionKey })] : [],
      prepare: (context) => {
        if (source === "roster") {
          context.sessions.state.resultCached = true;
          Object.defineProperty(context.sessions, "cachedRoutingDefaults", {
            value: { mainKey: "main", scope: "per-sender" },
          });
          return;
        }
        Object.assign(context.gateway, { connection: { gatewayUrl } });
        Object.assign(context.gateway.snapshot.client ?? {}, {
          offlineRecoveryScope: "account-a",
        });
      },
    });
    const confirmed = Promise.withResolvers<SessionsResolveResult>();
    f.request.mockImplementation(() => confirmed.promise);
    await vi.waitFor(() => {
      TestBed.tick();
      expect(f.resolver.data()).toMatchObject({
        kind: "session",
        sessionKey,
        sessionResolutionFromCache: source,
      });
    });
    if (source === "roster") {
      f.reconnect();
    }
    await vi.waitFor(() => {
      TestBed.tick();
      expect(f.request).toHaveBeenCalledOnce();
    });
    expect(shownKey(f)).toBe(sessionKey);

    const answered = outcome === "moved" ? `agent:other:dashboard:${uuid}` : sessionKey;
    confirmed.resolve(
      outcome === "deleted"
        ? missing
        : { ok: true, key: answered, agentId: outcome === "moved" ? "other" : "main" },
    );
    await f.settle();
    expect(shownKey(f)).toBe(outcome === "deleted" ? "missing-session" : answered);
    expect(f.resolver.data()).not.toHaveProperty("sessionResolutionFromCache");
    expect(f.request).toHaveBeenCalledOnce();
  });

  it("retries a first load that failed, without another check", async () => {
    const f = createResolverFixture(short);
    f.request.mockRejectedValueOnce(new Error("Gateway unavailable")).mockResolvedValue(found());
    f.disconnect();
    f.reconnect();
    await vi.waitFor(() => {
      TestBed.tick();
      expect(shownKey(f)).toBe(sessionKey);
    });
    await f.settle();
    expect(requests(f)).toEqual({ loads: 2, checks: 0 });
  });

  it.each(["before", "after"])(
    "checks a session that was resolved %s the new connection",
    async (settlement) => {
      const f = createResolverFixture(short);
      const load = Promise.withResolvers<unknown>();
      answer(
        f,
        () => load.promise,
        () => missing,
      );
      await vi.waitFor(() => expect(requests(f).loads).toBe(1));
      f.disconnect();
      if (settlement === "after") {
        f.reconnect();
      }
      load.resolve(found());
      await f.settle();
      if (settlement === "before") {
        f.reconnect();
      }
      await vi.waitFor(() => {
        TestBed.tick();
        expect(shownKey(f)).toBe("missing-session");
      });
      // One check of the session, and one by the reload that follows.
      expect(requests(f)).toEqual({ loads: 1, checks: 2 });
    },
  );

  it.each(["/chat/main", "/chat/main/~key/research"])(
    "leaves an address alone that needs no lookup: %s",
    async (path) => {
      const f = createResolverFixture(path);
      await f.settle();
      f.request.mockClear();
      f.disconnect();
      f.reconnect();
      await f.settle();
      expect(f.request).not.toHaveBeenCalled();
      expect(f.resolver.state().kind).toBe("ready");
    },
  );

  it.each(["present", "unavailable"])("keeps the session when it is %s", async (result) => {
    const f = createResolverFixture(short);
    answer(f, found, () => {
      if (result === "unavailable") {
        throw new Error("Gateway starting");
      }
      return found();
    });
    await f.settle();
    const data = f.resolver.data();
    f.disconnect();
    f.reconnect();
    await vi.waitFor(() => expect(requests(f).checks).toBe(1));
    await f.settle();
    expect(f.resolver.data()).toBe(data);
    expect(requests(f)).toEqual({ loads: 1, checks: 1 });
  });

  it.each(["navigation", "connection", "stop"])(
    "ignores a late missing answer after a %s",
    async (change) => {
      const f = createResolverFixture(short);
      const check = Promise.withResolvers<unknown>();
      answer(f, found, () => check.promise);
      await f.settle();
      f.disconnect();
      f.reconnect();
      await vi.waitFor(() => expect(requests(f).checks).toBe(1));
      if (change === "navigation") {
        f.openOther();
      } else if (change === "connection") {
        f.disconnect();
      } else {
        f.injector.destroy();
      }
      check.resolve(missing);
      await new Promise((resolve) => setTimeout(resolve));
      expect(requests(f)).toEqual({ loads: 1, checks: 1 });
      expect(shownKey(f)).toBe(sessionKey);
    },
  );

  it.each(["before", "after"])(
    "resumes a load that failed %s the new connection",
    async (settlement) => {
      const f = createResolverFixture(short);
      const load = Promise.withResolvers<unknown>();
      f.request.mockReturnValueOnce(load.promise).mockResolvedValue(found());
      await vi.waitFor(() => expect(f.request).toHaveBeenCalledOnce());
      f.disconnect();
      if (settlement === "after") {
        f.reconnect();
      }
      load.reject(new Error("gateway closed (1006):"));
      await f.settle();
      if (settlement === "before") {
        f.reconnect();
      }
      await vi.waitFor(() => {
        TestBed.tick();
        expect(shownKey(f)).toBe(sessionKey);
      });
      expect(f.request).toHaveBeenCalledTimes(2);
      f.reconnect();
      await f.settle();
      expect(f.request).toHaveBeenCalledTimes(2);
    },
  );

  it("does not repeat a failed load once another page opens", async () => {
    const f = createResolverFixture(short);
    f.request.mockImplementation(async () => {
      f.disconnect();
      throw new Error("gateway closed (1006):");
    });
    await f.settle();
    expect(f.resolver.state().kind).toBe("error");
    f.reconnect();
    f.openOther();
    await f.settle();
    expect(f.request).toHaveBeenCalledOnce();
  });

  it("does not repeat a load that failed for another reason", async () => {
    const f = createResolverFixture(short);
    f.request.mockRejectedValue(new Error("Access denied"));
    await f.settle();
    f.disconnect();
    f.reconnect();
    await f.settle();
    expect(f.request).toHaveBeenCalledOnce();
  });

  /** "warm Home" in ui/src/pages/chat/route-resolution.test.ts. */
  describe("Home of an account with fewer rights", () => {
    const openOffline = (homeRequiresConfirmation?: boolean) =>
      createResolverFixture("/chat/main", {
        phase: "connecting",
        prepare: (context) => {
          Object.defineProperty(context, "offlineSessionDefaults", {
            value: { mainKey: "main", scope: "per-sender", homeRequiresConfirmation },
          });
        },
      });
    const helloWith = (sessionCap: "none" | "invited" | "view"): GatewayHelloOk => {
      const hello = gatewayHello(["sessions.resolve"], ["operator.sessions.write"]);
      return { ...hello, auth: { ...hello.auth!, sessionCap } };
    };

    it("waits for the Gateway when the account was limited before", async () => {
      const f = openOffline(true);
      await new Promise((resolve) => setTimeout(resolve));
      TestBed.tick();
      expect(f.resolver.data()).toBeUndefined();
      expect(f.source.status()).toEqual({ kind: "pending" });

      f.publishGateway({ phase: "connected", hello: helloWith("invited") });
      await f.settle();
      expect(f.resolver.data()).toMatchObject({ kind: "unavailable-home", agentId: "main" });
      expect(f.request).toHaveBeenCalledOnce();
    });

    it.each(["none", "invited", "view"] as const)(
      "is checked for an account with %s, and comes back with its rights",
      async (sessionCap) => {
        const f = openOffline();
        await f.settle();
        expect(shownKey(f)).toBe("agent:main:main");
        expect(f.request).not.toHaveBeenCalled();

        f.publishGateway({ phase: "connected", hello: helloWith(sessionCap) });
        await vi.waitFor(() => {
          TestBed.tick();
          expect(f.resolver.data()).toMatchObject({ kind: "unavailable-home", agentId: "main" });
        });
        expect(f.request.mock.calls).toEqual([
          ["sessions.resolve", { key: "agent:main:main", agentId: "main", allowMissing: true }],
        ]);

        f.disconnect();
        f.request.mockResolvedValue(found("agent:main:main"));
        f.publishGateway({ phase: "connected", hello: helloWith("view") });
        await vi.waitFor(() => {
          TestBed.tick();
          expect(shownKey(f)).toBe("agent:main:main");
        });
        expect(f.request).toHaveBeenCalledTimes(2);
      },
    );
  });

  it("does not carry an interrupted load over to another account", async () => {
    const f = createResolverFixture(short);
    const load = Promise.withResolvers<unknown>();
    f.request.mockReturnValueOnce(load.promise).mockResolvedValue(found());
    await vi.waitFor(() => expect(f.request).toHaveBeenCalledOnce());
    f.disconnect();
    Object.defineProperty(f.context.gateway, "connectionRevision", { value: 1 });
    f.reconnect();
    load.reject(new Error("gateway closed (1006):"));
    await f.settle();
    // The new account opens the address itself, once.
    expect(f.request).toHaveBeenCalledTimes(2);
    expect(shownKey(f)).toBe(sessionKey);
  });
});
