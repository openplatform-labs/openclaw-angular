import { ChangeDetectionStrategy, Component, type Type } from "@angular/core";
import { i18n } from "@ui/i18n/index.ts";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { mount } from "../../../features/github-connections/testing/view-queries";
import type { AgentsPageView } from "../state/agents-page-state";
import { eventually } from "../state/testing/page-fixture";
import { AgentPanel } from "./agent-panel";
import { AgentPanelOutlet } from "./panel-outlet";
import { LAZY_AGENT_PANELS, type LazyAgentPanel } from "./panels";

beforeEach(() => i18n.setLocale("en"));

@Component({
  template: `<output>{{ agent().id }} at "{{ page().basePath }}"</output>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class StubPanel extends AgentPanel {}

/** Each test needs a panel of its own, because the outlet keeps the code that arrived. */
function replaceLoader(panel: LazyAgentPanel, load?: () => Promise<Type<AgentPanel>>): void {
  const loaders: Partial<Record<LazyAgentPanel, () => Promise<Type<AgentPanel>>>> =
    LAZY_AGENT_PANELS;
  const previous = loaders[panel];
  delete loaders[panel];
  if (load) {
    loaders[panel] = load;
  }
  onTestFinished(() => {
    delete loaders[panel];
    if (previous) {
      loaders[panel] = previous;
    }
  });
}

const inputs = (panel: LazyAgentPanel, basePath = "") => ({
  panel,
  // SAFETY: the outlet hands the page on, and the panel above reads this member only.
  page: { basePath } as AgentsPageView,
  agent: { id: "main" },
});

it("shows that the code is on its way, and then the panel with its inputs", async () => {
  const code = Promise.withResolvers<Type<AgentPanel>>();
  const load = vi.fn(() => code.promise);
  replaceLoader("skills", load);
  const view = mount(AgentPanelOutlet, inputs("skills"));
  expect(view.query("app-settings-skeleton")).not.toBeNull();
  code.resolve(StubPanel);
  await eventually(() => expect(view.texts("output")).toEqual(['main at ""']));
  const output = view.get("output");
  view.set("page", inputs("skills", "/gateway").page);
  view.set("agent", { id: "writer" });
  expect(view.texts("output")).toEqual(['writer at "/gateway"']);
  expect(view.get("output")).toBe(output);
  // The next time it is there at once.
  const again = mount(AgentPanelOutlet, inputs("skills"));
  expect(again.query("app-settings-skeleton")).toBeNull();
  expect(again.texts("output")).toEqual(['main at ""']);
  expect(load).toHaveBeenCalledOnce();
});

it("shows a failure to load the code and loads it again", async () => {
  const load = vi
    .fn<() => Promise<Type<AgentPanel>>>()
    .mockRejectedValueOnce(new Error("Out of memory"))
    .mockResolvedValue(StubPanel);
  replaceLoader("channels", load);
  const view = mount(AgentPanelOutlet, inputs("channels"));
  await eventually(() => expect(view.query("app-lazy-view-error")).not.toBeNull());
  expect(view.text()).toContain("Out of memory");
  view.button("Retry").click();
  await eventually(() => expect(view.texts("output")).toEqual(['main at ""']));
  expect(load).toHaveBeenCalledTimes(2);
});

it("does not hide that a panel is missing in the build", async () => {
  replaceLoader("cron");
  const view = mount(AgentPanelOutlet, inputs("cron"));
  await eventually(() =>
    expect(view.text()).toContain('The agent panel "cron" is missing in this build.'),
  );
});
