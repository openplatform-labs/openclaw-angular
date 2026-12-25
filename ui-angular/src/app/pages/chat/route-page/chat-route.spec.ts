import { INTERNAL_SESSION_PATH_PARAM } from "@ui/app-route-paths.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { sessionNavigationTarget } from "@ui/lib/sessions/route-navigation.ts";
import { onTestFinished } from "vitest";
import { registerPendingSessionCreateView } from "../platform";
import { chatRouteKey, resolveChatRoute } from "./chat-route";
import { createRouteContext, locationOf } from "./testing/route-fixture";

const signal = new AbortController().signal;
const pathTo = (sessionKey: string, agentId: string, mainKey = "main") => {
  const { options } = sessionNavigationTarget({
    face: "chat",
    sessionKey,
    fallbackAgentId: agentId,
    mainKey,
    exactKey: true,
    preferenceDerivedFace: true,
  });
  return `${options.pathname ?? ""}${options.search ?? ""}`;
};
const bridge = (path: string, face = "chat") => {
  const { pathname, search } = locationOf(path);
  const parameters = new URLSearchParams(search);
  parameters.set(INTERNAL_SESSION_PATH_PARAM, pathname);
  return `/${face}?${parameters}`;
};

beforeEach(() => registerPendingSessionCreateView(async () => undefined));

describe("chatRouteKey", () => {
  const { context } = createRouteContextOnce();
  const keyOf = (path: string, face: "chat" | "dashboard" = "chat") =>
    chatRouteKey(context, locationOf(path), face);

  it("follows path and search, and not the hash", () => {
    expect(keyOf("/chat/main?draft=a#message")).toBe(keyOf("/chat/main?draft=a"));
    expect(keyOf("/chat/main?draft=a")).not.toBe(keyOf("/chat/main?draft=b"));
    expect(keyOf("/chat/main")).not.toBe(keyOf("/chat/other"));
  });

  it("treats a bridged address as the one it stands for", () => {
    expect(keyOf(bridge("/chat/main/research?draft=a"))).toBe(keyOf("/chat/main/research?draft=a"));
    // Only the base route of the same face carries one.
    expect(keyOf(bridge("/chat/main/research", "dashboard"))).not.toBe(
      keyOf("/chat/main/research"),
    );
    expect(keyOf(bridge("/dashboard/main/research", "dashboard"), "dashboard")).toBe(
      keyOf("/dashboard/main/research", "dashboard"),
    );
  });

  it("changes with the account of the Gateway", () => {
    const before = keyOf("/chat/main");
    Object.defineProperty(context.gateway, "connectionRevision", { value: 1 });
    expect(keyOf("/chat/main")).not.toBe(before);
  });
});

/** The key needs no request, so its tests share a context outside of one. */
function createRouteContextOnce() {
  // SAFETY: the key reads nothing else.
  const context = {
    basePath: "",
    gateway: { snapshot: { phase: "connected", client: null, hello: null, selfUser: null } },
  } as unknown as ApplicationContext;
  return { context };
}

describe("resolveChatRoute", () => {
  it.each([
    { mainKey: "main", bridged: false },
    { mainKey: "workspace", bridged: false },
    { mainKey: "main", bridged: true },
    { mainKey: "workspace", bridged: true },
  ])(
    "opens a new agent's $mainKey chat without the Gateway (bridged: $bridged)",
    async ({ mainKey, bridged }) => {
      const loadView = vi.fn(async () => undefined);
      registerPendingSessionCreateView(loadView);
      const { context, request } = createRouteContext();
      context.agents.state.agentsList!.mainKey = mainKey;
      const agentId = "bot-30c3b5be-7f13-4057-866c-17b3c6d51896";
      const sessionKey = `agent:${agentId}:${mainKey}`;
      const creation = { sessionKey, admitted: false };
      onTestFinished(
        context.chatSubmissions.beginCreate({
          creation,
          message: null,
          displayName: "New agent",
          canDisplay: () => true,
        }),
      );
      const path = pathTo(sessionKey, agentId, mainKey);

      const route = await resolveChatRoute(
        context,
        locationOf(bridged ? bridge(path) : path),
        "chat",
        { signal },
      );

      expect(route).toMatchObject({ kind: "session", sessionKey, agentId, face: "chat", creation });
      expect(loadView).toHaveBeenCalledOnce();
      expect(request).not.toHaveBeenCalled();
    },
  );

  it.each(["admitted", "other-session"])("asks the Gateway for a %s route", async (scenario) => {
    const { context, request } = createRouteContext();
    onTestFinished(
      context.chatSubmissions.beginCreate({
        creation: { sessionKey: "agent:new-agent:main", admitted: scenario === "admitted" },
        message: null,
        displayName: "New agent",
        canDisplay: () => true,
      }),
    );
    const agentId = scenario === "admitted" ? "new-agent" : "roboclaw";

    await resolveChatRoute(context, locationOf(pathTo(`agent:${agentId}:main`, agentId)), "chat", {
      signal,
    });

    expect(request.mock.calls.map(([method]) => method)).toEqual(["sessions.resolve"]);
  });

  it("hands on the creation of a session that the Gateway already has", async () => {
    const { context } = createRouteContext();
    const creation = { sessionKey: "agent:roboclaw:main", admitted: true };
    onTestFinished(
      context.chatSubmissions.beginCreate({
        creation,
        message: null,
        displayName: "Main",
        canDisplay: () => true,
      }),
    );
    const route = await resolveChatRoute(context, locationOf("/chat/roboclaw"), "chat", { signal });
    expect(route).toMatchObject({ kind: "session", sessionKey: creation.sessionKey, creation });
  });

  it("knows no address of the other face", async () => {
    const { context } = createRouteContext();
    await expect(
      resolveChatRoute(context, locationOf("/dashboard/roboclaw"), "chat", { signal }),
    ).resolves.toBeNull();
    await expect(
      resolveChatRoute(context, locationOf("/dashboard/roboclaw"), "dashboard", { signal }),
    ).resolves.toMatchObject({ kind: "session", face: "dashboard" });
  });

  it("rejects once it is aborted", async () => {
    const { context, request } = createRouteContext();
    const controller = new AbortController();
    const answer = Promise.withResolvers<unknown>();
    request.mockReturnValue(answer.promise);
    const route = resolveChatRoute(context, locationOf("/chat/roboclaw/a-12345678#x"), "chat", {
      signal: controller.signal,
    });
    controller.abort();
    answer.resolve({ ok: false });
    await expect(route).rejects.toThrow();
  });
});
