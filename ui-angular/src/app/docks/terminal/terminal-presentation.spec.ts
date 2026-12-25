import { TestBed } from "@angular/core/testing";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { createTerminalPresentation } from "./terminal-presentation";
import { createBareContext } from "./testing/bare-context";
import {
  createGatewayDouble,
  createRendererDouble,
  forgetPanels,
  mountPanel,
} from "./testing/mount-panel";

beforeEach(forgetPanels);

it("names the agents of the sessions as the rest of the application does", async () => {
  const listeners = new Set<() => void>();
  const agents = {
    state: { agentsList: { agents: [{ id: "main", name: "main" }] } },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const { renderer } = createRendererDouble();
  const { client } = createGatewayDouble();
  const { find } = mountPanel(
    { available: true, embedded: true, client },
    {
      renderer,
      providers: [
        { provide: APPLICATION_CONTEXT, useFactory: () => createBareContext({ agents }) },
      ],
    },
  );
  await vi.waitFor(() => expect(find(".tp-session__cwd")?.textContent).toContain("main"));
  agents.state = { agentsList: { agents: [{ id: "main", name: "Molty" }] } };
  listeners.forEach((listener) => listener());
  await vi.waitFor(() => expect(find(".tp-session__cwd")?.textContent).toContain("Molty"));
});

it("gives each panel ids of its own, and ties the tab to the terminal", async () => {
  const { renderer } = createRendererDouble();
  const { client } = createGatewayDouble();
  const { panel, element, find } = mountPanel({ available: true, client }, { renderer });
  await vi.waitFor(() => expect(panel.attached()).toBe(true));
  element.toggle();
  await vi.waitFor(() => expect(find(".tabstrip-tab.is-live")).not.toBeNull());
  const tab = find(".tabstrip-tab")!;
  const viewport = find(".tp-viewport")!;
  expect(tab.getAttribute("aria-controls")).toBe(viewport.id);
  expect(viewport.getAttribute("aria-labelledby")).toBe(tab.id);
  const other = TestBed.runInInjectionContext(() =>
    createTerminalPresentation(panel, { context: createBareContext() }),
  );
  expect(other.ids.viewport).not.toBe(viewport.id);
  expect(other.tabs()).toHaveLength(1);
});
