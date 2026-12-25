import type { RouteId } from "@ui/app-route-paths.ts";
import type { ChatPageReport } from "../../core/bootstrap/foreground-chat";
import type { ApplicationRouterState } from "../../core/routing/application-router";
import { createShellRouteSource } from "./shell-route-source";

type Location = ApplicationRouterState["location"];

const at = (pathname: string, search = ""): Location => ({ pathname, search, hash: "" });

function setup() {
  const show = (routeId: RouteId, location: Location): ApplicationRouterState => ({
    location,
    resolvedLocation: location,
    matches: [
      {
        id: routeId,
        routeId,
        location,
        deps: "",
        status: "success",
        isFetching: false,
        updatedAt: 0,
        fetchCount: 1,
        abortController: new AbortController(),
        cause: "navigation",
        preload: false,
        invalid: false,
      },
    ],
    pendingMatches: [],
    cachedMatches: [],
    status: "idle",
  });
  let state = show("usage", at("/usage"));
  let report: ChatPageReport | undefined;
  const source = createShellRouteSource(
    { getState: () => state, subscribe: () => () => undefined },
    {
      get report() {
        return report;
      },
      subscribe: () => () => undefined,
    },
  );
  return {
    source,
    open: (...route: Parameters<typeof show>) => {
      state = show(...route);
      return source.read();
    },
    report: (next: ChatPageReport) => {
      report = next;
      return source.read();
    },
  };
}

it("counts Chat as opening until it knows its session", () => {
  const { source, open, report } = setup();
  expect(source.read().routeId).toBe("usage");
  const chat = at("/chat/main/dashboard/notes");
  expect(open("chat", chat)).toMatchObject({
    routeId: "chat",
    committedRouteId: "usage",
    sessionUrlPending: true,
  });
  expect(
    report({
      location: chat,
      data: { kind: "session", sessionKey: "agent:main:dashboard:notes", face: "chat" },
    }),
  ).toMatchObject({
    committedRouteId: "chat",
    renderedSessionKey: "agent:main:dashboard:notes",
    sessionUrlPending: false,
  });

  const next = at("/chat/main/dashboard/other");
  expect(open("chat", next)).toMatchObject({
    committedSessionKey: "agent:main:dashboard:notes",
    committedLocation: chat,
    sessionUrlPending: true,
  });
});

it("shows the failure of Chat only for the address that failed", () => {
  const { open, report } = setup();
  const chat = at("/chat/main");
  open("chat", chat);
  expect(report({ location: at("/chat/work"), data: null }).routeFailed).not.toBe(true);
  expect(report({ location: chat, data: null }).routeFailed).toBe(true);
  expect(open("usage", at("/usage"))).toMatchObject({ routeId: "usage" });
});
