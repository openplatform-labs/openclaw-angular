import type { ChatRouteData } from "@ui/pages/chat/session-route-data.ts";
import { startApp } from "./testing/startup-app";

const session = (sessionKey: string): ChatRouteData => ({
  kind: "session",
  sessionKey,
  face: "chat",
});

function start(url: string) {
  const app = startApp(url);
  const routes: (string | null | undefined)[] = [];
  const { connectionBootstrap } = app.context;
  const setRoute = connectionBootstrap.setForegroundRoute;
  vi.spyOn(connectionBootstrap, "setForegroundRoute").mockImplementation((route) => {
    routes.push(route);
    setRoute(route);
  });
  const location = () => app.context.router.getState().location;
  return { ...app, routes, location };
}

it("holds background reads until the address is open, when it names a session", async () => {
  const { connect, context, router } = start("/chat/main/dashboard/notes");
  const opening = Promise.withResolvers<boolean>();
  router.config = [
    { path: "", canActivateChild: [() => opening.promise], children: router.config },
  ];
  await connect();
  const task = vi.fn(async () => undefined);
  void context.connectionBootstrap.run(task, task, { background: true });
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(task).not.toHaveBeenCalled();
  opening.resolve(true);
  await vi.waitFor(() => expect(task).toHaveBeenCalledOnce());
});

it("holds them for the session of the open chat page, and frees them with the page", async () => {
  const { connect, context, owner, routes, location } = start("/chat/main/dashboard/notes");
  await connect();
  await context.navigateAndWait("chat", { pathname: "/chat/main/dashboard/notes" });
  const page = owner.foregroundChat.openPage();
  expect(routes.at(-1)).toBeUndefined();
  page.resolved(location(), session("agent:main:dashboard:notes"));
  expect(routes.at(-1)).toContain("agent:main:dashboard:notes");
  const task = vi.fn(async () => undefined);
  void context.connectionBootstrap.run(task, task, { background: true });
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(task).not.toHaveBeenCalled();
  page.close();
  expect(routes.at(-1)).toBeNull();
  await vi.waitFor(() => expect(task).toHaveBeenCalledOnce());
});

it("ignores a page that another one replaced, and answers for an earlier address", async () => {
  const { connect, context, owner, routes, location } = start("/chat/main/dashboard/notes");
  await connect();
  await context.navigateAndWait("chat", { pathname: "/chat/main/dashboard/notes" });
  const old = owner.foregroundChat.openPage();
  const page = owner.foregroundChat.openPage();
  page.resolved(location(), session("agent:main:main"));
  const current = routes.at(-1);
  expect(current).toContain("agent:main:main");
  old.resolved(location(), session("agent:main:dashboard:other"));
  old.close();
  expect(routes.at(-1)).toBe(current);

  const before = location();
  await context.navigateAndWait("chat", { pathname: "/chat/main/dashboard/other" });
  expect(routes.at(-1)).toBeUndefined();
  page.resolved(before, session("agent:main:main"));
  expect(routes.at(-1)).toBeUndefined();
  page.failed(location());
  expect(routes.at(-1)).toBeNull();
});

it("tells the shell what the page answered", async () => {
  const { owner, location } = start("/chat/main/dashboard/notes");
  const { foregroundChat } = owner;
  const seen: unknown[] = [];
  const stop = foregroundChat.subscribe(() => seen.push(foregroundChat.report?.data ?? null));
  const page = foregroundChat.openPage();
  const data = session("agent:main:dashboard:notes");
  page.resolved(location(), data);
  page.close();
  stop();
  foregroundChat.openPage();
  expect(seen).toEqual([null, data, null]);
});
