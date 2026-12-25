import { runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { RouteLocation } from "@openclaw/uirouter";
import type { ApplicationContext } from "@ui/app/context.ts";
import { retainInstantThreadRestore } from "@ui/pages/new-session/instant-thread-restore.ts";
import type { NewSessionRouteData } from "@ui/pages/new-session/location.ts";
import { expect, it, vi } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { ROUTE_PAGE, type RoutePageSource } from "../../../shell/outlet/route-page";
import { createNewSessionRoute } from "./new-session-route";

type Group = { name: string; cwd?: string; worktree?: boolean };

function setup(search: string, prepare?: (context: ApplicationContext) => void) {
  const location = signal<RouteLocation>({ pathname: "/new", search, hash: "" });
  const loads: PromiseWithResolvers<Group[] | null>[] = [];
  const groupsLoad = vi.fn(() => {
    const load = Promise.withResolvers<Group[] | null>();
    loads.push(load);
    return load.promise;
  });
  const context = { sessions: { groupsLoad } } as unknown as ApplicationContext;
  prepare?.(context);
  let source: RoutePageSource | undefined;
  const injector = createPageInjector([
    {
      provide: ROUTE_PAGE,
      useValue: {
        routeId: signal("new-session"),
        location,
        presented: signal(true),
        connect: (next: RoutePageSource) => (source = next),
      },
    },
    { provide: APPLICATION_CONTEXT, useValue: context },
  ]);
  const route = runInInjectionContext(injector, createNewSessionRoute);
  const settle = async () => {
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  return {
    groupsLoad,
    injector,
    loads,
    route,
    settle,
    status: () => source!.status().kind,
    reload: () => source!.reload!(),
    go: (next: string) => location.set({ pathname: "/new", search: next, hash: "" }),
  };
}

const CLIENT = [{ name: "Client", cwd: "/client", worktree: true }];

it("is ready with the data of its address", async () => {
  const { groupsLoad, route, settle, status } = setup("?agent=research");
  expect(status()).toBe("pending");
  expect(route.data()).toBeUndefined();
  await settle();
  expect(status()).toBe("ready");
  expect(route.data()).toMatchObject({ agentId: "research", catalogId: "", startTerminal: false });
  expect(groupsLoad).not.toHaveBeenCalled();
});

it("has a draft that comes back from the first moment, and loads the next address", async () => {
  const data: NewSessionRouteData = {
    agentId: "main",
    requestedAgentId: "main",
    catalogId: "",
    catalogLabel: "",
    startTerminal: false,
  };
  const { go, groupsLoad, loads, route, settle, status } = setup("?group=Client", (context) =>
    retainInstantThreadRestore(context, {
      draft: {
        page: document.createElement("div"),
        data,
        synchronizeGateway() {},
        release() {},
      },
      owns: () => true,
      canDisplay: () => true,
      search: "?group=Client",
    }),
  );
  expect(route.data()).toBe(data);
  expect(status()).toBe("ready");
  await settle();
  expect(route.data()).toBe(data);
  expect(groupsLoad).not.toHaveBeenCalled();

  go("?group=Other");
  await settle();
  loads[0]!.resolve([{ name: "Other", cwd: "/other" }]);
  await settle();
  expect(route.data()).toMatchObject({ group: "Other", groupCwd: "/other" });
});

it("ignores the answer for an address that was left", async () => {
  const { go, loads, route, settle, status } = setup("?group=Client");
  await settle();
  go("?group=Other");
  await settle();
  loads[0]!.resolve(CLIENT);
  await settle();
  expect(status()).toBe("pending");
  expect(route.data()).toBeUndefined();
  loads[1]!.resolve([{ name: "Other", cwd: "/other" }]);
  await settle();
  expect(status()).toBe("ready");
  expect(route.data()).toMatchObject({ group: "Other", groupCwd: "/other", groupWorktree: false });
});

it("keeps what it shows while it asks again, also when that fails", async () => {
  const { loads, reload, route, settle, status } = setup("?group=Client");
  await settle();
  loads[0]!.resolve(CLIENT);
  await settle();
  const first = route.data();
  expect(first).toMatchObject({ groupStatus: "resolved", groupCwd: "/client" });

  void reload();
  expect(route.loading()).toBe(true);
  expect(status()).toBe("ready");
  expect(route.data()).toBe(first);
  loads[1]!.reject(new Error("Groups are unavailable"));
  await settle();
  expect(route.loading()).toBe(false);
  expect(status()).toBe("error");
  expect(route.data()).toBe(first);

  void reload();
  loads[2]!.resolve([{ name: "Client", cwd: "/moved" }]);
  await settle();
  expect(status()).toBe("ready");
  expect(route.data()).toMatchObject({ groupCwd: "/moved" });
});

it("uses only the newest answer for the same address", async () => {
  const { loads, reload, route, settle } = setup("?group=Client");
  await settle();
  void reload();
  loads[1]!.resolve([{ name: "Client", cwd: "/new" }]);
  await settle();
  loads[0]!.resolve(CLIENT);
  await settle();
  expect(route.data()).toMatchObject({ groupCwd: "/new" });
});

it("reports a first load that failed, and changes nothing after it is destroyed", async () => {
  const { injector, loads, reload, route, settle, status, groupsLoad } = setup("?group=Client");
  await settle();
  loads[0]!.reject(new Error("Groups are unavailable"));
  await settle();
  expect(status()).toBe("error");
  expect(route.data()).toBeUndefined();
  void reload();
  injector.destroy();
  loads[1]!.resolve(CLIENT);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(route.data()).toBeUndefined();
  await reload();
  expect(groupsLoad).toHaveBeenCalledTimes(2);
});
