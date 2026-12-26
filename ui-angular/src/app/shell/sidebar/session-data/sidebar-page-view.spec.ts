import type { ApplicationContext } from "@ui/app/context.ts";
import { createSidebarPageView } from "./sidebar-page-view";

type Match = { id: string; routeId: string; cause?: string; isFetching?: false | string };

function setup(routeId: string, navigationView = "sessions", sidebarAlongsidePage = false) {
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const match = (route: string, extra: Partial<Match> = {}) => ({
    id: route,
    routeId: route,
    status: "success",
    isFetching: false,
    location: { pathname: `/${route}`, search: "", hash: "" },
    ...extra,
  });
  let matches = [match(routeId)];
  // SAFETY: the page view reads only the members below.
  const context = {
    basePath: "",
    router: { getState: () => ({ matches, pendingMatches: [] }), subscribe },
    plugins: { registrations: () => [], subscribe },
    gateway: { snapshot: { hello: null }, subscribe },
  } as unknown as ApplicationContext;
  const owner = {
    navigationView: navigationView as Parameters<typeof createSidebarPageView>[1]["navigationView"],
    sidebarAlongsidePage,
    invalidate: vi.fn(),
  };
  const view = createSidebarPageView(context, owner);
  return {
    listeners,
    open(route: string) {
      matches = [match(route, { cause: "navigation" })];
      listeners.forEach((listener) => listener());
    },
    owner,
    view,
  };
}

it("opens the view of a page once, and leaves a later choice of the user", () => {
  const { listeners, open, owner, view } = setup("chat");
  const stop = view.connect();
  expect(owner.navigationView).toBe("sessions");
  open("cron");
  expect(owner.navigationView).toBe("automations");
  expect(owner.invalidate).toHaveBeenCalledOnce();
  owner.navigationView = "sessions";
  listeners.forEach((listener) => listener());
  expect(owner.navigationView).toBe("sessions");
  stop();
  expect(listeners.size).toBe(0);
});

it("leaves the portals when the sidebar is no longer beside its page", () => {
  const { owner, view } = setup("portals", "portals", true);
  view.synchronize();
  expect(owner.navigationView).toBe("portals");
  owner.sidebarAlongsidePage = false;
  view.synchronize();
  expect(owner.navigationView).toBe("sessions");
});

it("opens the view of the page again after the saved sidebar of another page", () => {
  const { owner, view } = setup("activity");
  const stop = view.connect();
  expect(owner.navigationView).toBe("online");
  owner.navigationView = "automations";
  view.synchronize();
  expect(owner.navigationView).toBe("automations");
  view.restored();
  expect(owner.navigationView).toBe("online");
  stop();
});
