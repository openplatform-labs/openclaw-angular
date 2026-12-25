import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { sameRouteLocation } from "@ui/app-route-paths.ts";
import { afterEach, expect, it, vi } from "vitest";
import { NavigationService } from "../routing/navigation.service";
import {
  createSettingsTargetArrival,
  createSettingsTargetId,
  createSettingsTargetReveal,
} from "./settings-target";
import { createPageInjector } from "./testing/gateway-fixture";

afterEach(() => document.body.replaceChildren());

function setup(hash: string) {
  const location = signal(
    { pathname: "/settings/search", search: "", hash },
    { equal: sameRouteLocation },
  );
  TestBed.configureTestingModule({
    providers: [{ provide: NavigationService, useValue: { location } }],
  });
  const host = document.body.appendChild(document.createElement("main"));
  const injector = createPageInjector();
  return {
    host,
    injector,
    go(next: string, pathname = location().pathname) {
      location.set({ pathname, search: "", hash: next });
      TestBed.tick();
    },
    row(id: string) {
      const element = document.createElement("div");
      element.className = "settings-row";
      element.id = id;
      const scroll = vi.fn();
      element.scrollIntoView = scroll;
      host.append(element);
      return scroll;
    },
  };
}

it("brings in a setting that renders after the page, and follows later links", async () => {
  const { host, injector, go, row } = setup("#tools.web.search.provider");
  createSettingsTargetArrival(() => host, { injector });
  TestBed.tick();
  const late = row("tools.web.search.provider");
  await vi.waitFor(() => expect(late).toHaveBeenCalledOnce());
  const next = row("tools.web.search.enabled");
  go("#tools.web.search.enabled");
  await vi.waitFor(() => expect(next).toHaveBeenCalledOnce());
  expect(late).toHaveBeenCalledOnce();
  go("#tools.web.search.enabled", "/settings/agents/work");
  await vi.waitFor(() => expect(next).toHaveBeenCalledTimes(2));
});

it.each(["replaced", "destroyed"])(
  "drops a link that was %s before its row rendered",
  async (how) => {
    const { host, injector, go, row } = setup("#tools.web.search.provider");
    createSettingsTargetArrival(() => host, { injector });
    TestBed.tick();
    if (how === "replaced") {
      go("");
    } else {
      injector.destroy();
    }
    const late = row("tools.web.search.provider");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(late).not.toHaveBeenCalled();
  },
);

it("reads the target and tolerates a malformed hash", () => {
  const { injector, go } = setup("#a%20b");
  const target = createSettingsTargetId({ injector });
  expect(target()).toBe("a b");
  go("#%E0%A4%A");
  expect(target()).toBeNull();
});

it("opens the disclosure that contains the target", () => {
  const { injector, go } = setup("#local.customTheme");
  const open = createSettingsTargetReveal("local.theme", { injector });
  expect(open()).toBe(true);
  go("#local.theme");
  expect(open()).toBe(false);
});
