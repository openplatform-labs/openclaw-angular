import { signal } from "@angular/core";
import type { ControlUiView } from "@openclaw-src/plugin-sdk/control-ui.ts";
import type { RouteLocation } from "@openclaw/uirouter";
import type { ApplicationContext } from "@ui/app/context.ts";
import { i18n } from "@ui/i18n/index.ts";
import { beforeEach, expect, it, vi } from "vitest";
import { waitFor } from "../../chat/tools/cards/testing/settle";
import { mountView } from "../../chat/tools/rich-cards/testing/mount-view";
import { createGatewayFixture } from "../../core/adapters/testing/gateway-fixture";
import { CONTROL_UI_BASE_PATH } from "../../core/routing/base-path";
import { provideContext } from "../../shared/plugin-host/testing/plugin-host";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { createPublisher, pageRegistration } from "../plugin/host/testing/plugin-page";
import { WorkboardPage } from "./workboard.page";

beforeEach(() => i18n.setLocale("en"));

const at = (pathname: string, search = "", hash = ""): RouteLocation => ({
  pathname,
  search,
  hash,
});

function mount(initial: RouteLocation, { installed = true } = {}) {
  const location = signal(initial);
  const shown: unknown[] = [];
  const dispose = vi.fn();
  const view: ControlUiView<unknown> = (container, context) => {
    shown.push(["mount", context.props]);
    container.textContent = "The board";
    return { update: (next) => shown.push(["update", next.props]), dispose };
  };
  const registration = pageRegistration("workboard/workboard", view);
  const { subscribe } = createPublisher();
  // Only what the page reads of the context.
  const context = {
    basePath: "/ui",
    gateway: createGatewayFixture().gateway,
    router: { getState: () => ({ location: location() }), subscribe: () => () => {} },
    plugins: {
      errors: [],
      registrations: (kind: string) => (installed && kind === "pages" ? [registration] : []),
      isLoading: () => false,
      reportError: vi.fn(),
      subscribe,
    },
  } as unknown as ApplicationContext;
  provideContext(context, [
    { provide: CONTROL_UI_BASE_PATH, useValue: "/ui" },
    { provide: ROUTE_PAGE, useValue: { location, connect: () => {} } },
  ]);
  const { host } = mountView(WorkboardPage, { routeId: "workboard" });
  return { host, shown, dispose, go: (next: RouteLocation) => location.set(next) };
}

it("opens the board of the address with its parameters", async () => {
  const { host, shown } = mount(at("/ui/workboard/ops", "?agent=main&p.cardId=release"));
  await waitFor(() => expect(host.textContent).toContain("The board"));
  expect(shown).toEqual([["mount", { boardId: "ops", cardId: "release" }]]);
});

it("keeps the page while only its parameters change, and takes a new one for another board", async () => {
  const { shown, dispose, go } = mount(at("/ui/workboard"));
  await waitFor(() => expect(shown).toEqual([["mount", { boardId: "__all__" }]]));
  shown.length = 0;
  go(at("/ui/workboard", "?p.cardId=release"));
  await waitFor(() =>
    expect(shown).toEqual([["update", { boardId: "__all__", cardId: "release" }]]),
  );
  shown.length = 0;
  go(at("/ui/workboard", "?p.cardId=release", "#top"));
  await waitFor(() => {});
  expect(shown).toEqual([]);
  expect(dispose).not.toHaveBeenCalled();
  go(at("/ui/workboard/ops"));
  await waitFor(() => expect(shown).toEqual([["mount", { boardId: "ops" }]]));
  expect(dispose).toHaveBeenCalledOnce();
});

it("says that the plugin is not there, with a way out", () => {
  const { host } = mount(at("/ui/workboard"), { installed: false });
  expect(host.querySelector("h1")?.textContent).toBe("Workboard");
  expect(host.querySelector('[role="status"]')?.textContent).toContain("Plugin panel unavailable");
  expect(Array.from(host.querySelectorAll("a"), (link) => link.getAttribute("href"))).toEqual([
    "/ui/plugins",
    "/ui/chat",
  ]);
});
