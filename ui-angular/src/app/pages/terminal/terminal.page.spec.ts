import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationContext } from "@ui/app/context.ts";
import {
  createGatewayFixture,
  gatewayHello,
} from "../../core/adapters/testing/gateway-fixture";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { TERMINAL_RENDERER } from "../../docks/terminal/renderer";
import type { TerminalPanelElement } from "../../docks/terminal/terminal-panel";
import {
  createGatewayDouble,
  createRendererDouble,
  forgetPanels,
} from "../../docks/terminal/testing/mount-panel";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { TerminalPage } from "./terminal.page";

prepareJsdomForCarbon();
beforeEach(forgetPanels);

type Snapshot = Parameters<typeof createGatewayFixture>[0];

function openPage(options: { snapshot?: Snapshot; enabled?: boolean; path?: string } = {}) {
  const double = createGatewayDouble();
  const client = double.client as unknown as NonNullable<Snapshot>["client"];
  const { gateway, publish } = createGatewayFixture({
    client,
    assistantAgentId: "main",
    hello: gatewayHello(["terminal.open", "terminal.list", "terminal.attach"]),
    ...options.snapshot,
  });
  const silent = { subscribe: () => () => {} };
  const navigate = vi.fn();
  // SAFETY: the page and the panel read no other members.
  const context = {
    basePath: "",
    gateway,
    navigate,
    config: { ...silent, current: { terminalEnabled: options.enabled ?? true } },
    theme: { ...silent, settings: {}, resolvedMode: "dark" },
    agents: { ...silent, state: { agentsList: null } },
    agentIdentity: { ...silent, get: () => undefined },
    agentSelection: { ...silent, state: { selectedId: null } },
  } as unknown as ApplicationContext;
  const location = signal({ pathname: options.path ?? "/terminal", search: "", hash: "" });
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_CONTEXT, useValue: context },
      { provide: TERMINAL_RENDERER, useValue: createRendererDouble().renderer },
      { provide: ROUTE_PAGE, useValue: { location, connect: () => {} } },
    ],
  });
  const fixture = TestBed.createComponent(TerminalPage);
  fixture.componentRef.setInput("routeId", "terminal");
  const page: HTMLElement = fixture.nativeElement;
  document.body.append(page);
  onTestFinished(() => page.remove());
  const panel = () => page.querySelector<TerminalPanelElement>("openclaw-terminal-panel")!;
  return { ...double, fixture, location, navigate, page, panel, publish };
}

const live = (panel: () => TerminalPanelElement) =>
  vi.waitFor(() => expect(panel().hostedTabs[0]?.className).toBe("is-live"));

it("fills the page with a terminal of the selected agent", async () => {
  const { calls, fixture, page, panel } = openPage();
  await live(panel);
  await fixture.whenStable();
  expect(calls("terminal.open")).toMatchObject([{ agentId: "main" }]);
  expect(panel().hidden).toBe(false);
  expect(panel().hasAttribute("embedded")).toBe(true);
  expect(page.querySelector(":scope > app-panel-loading-skeleton")).toBeNull();
  expect(page.querySelector(":scope > app-panel-empty-state")).toBeNull();
});

it("attaches to the session of the address, and gives another one a panel of its own", async () => {
  const { calls, fixture, location, panel } = openPage({ path: "/terminal/replay" });
  await vi.waitFor(() =>
    expect(calls("terminal.attach")).toMatchObject([{ sessionId: "replay" }]),
  );
  const first = panel();
  location.set({ pathname: "/terminal/replay", search: "", hash: "#end" });
  await fixture.whenStable();
  expect(panel()).toBe(first);
  location.set({ pathname: "/terminal/build", search: "", hash: "" });
  await fixture.whenStable();
  expect(panel()).not.toBe(first);
  await vi.waitFor(() => expect(calls("terminal.attach")).toHaveLength(2));
  expect(calls("terminal.attach")[1]).toMatchObject({ sessionId: "build" });
});

it("waits for the first connection without calling the terminal unavailable", async () => {
  const { fixture, page, panel, publish } = openPage({
    snapshot: { phase: "connecting", hello: null },
  });
  await fixture.whenStable();
  expect(panel().hidden).toBe(true);
  expect(page.querySelectorAll(":scope > app-panel-loading-skeleton")).toHaveLength(1);
  expect(page.textContent).not.toContain("The terminal is unavailable.");
  publish({ phase: "connected", hello: gatewayHello(["terminal.open"]) });
  await live(panel);
  await fixture.whenStable();
  expect(page.querySelector(":scope > app-panel-loading-skeleton")).toBeNull();
});

it.each([
  ["is turned off", { enabled: false }],
  [
    "needs an administrator",
    { snapshot: { hello: gatewayHello(["terminal.open"], ["operator.read"]) } },
  ],
  ["is not offered by the gateway", { snapshot: { hello: gatewayHello(["terminal.list"]) } }],
] as const)("offers a new session when the terminal %s", async (_reason, options) => {
  const { calls, fixture, navigate, page, panel } = openPage(options);
  await fixture.whenStable();
  expect(panel().hidden).toBe(true);
  expect(page.textContent).toContain("The terminal is unavailable.");
  expect(calls("terminal.open")).toEqual([]);
  const action = page.querySelector<HTMLElement>("app-panel-empty-state cds-button")!;
  expect(action.textContent.trim()).toBe("New session");
  action.click();
  expect(navigate).toHaveBeenCalledWith("new-session");
});
