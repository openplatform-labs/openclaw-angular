import type { ApplicationContext } from "@ui/app/context.ts";
import { vi } from "vitest";
import { SidebarPeoplePreferences } from "../session-data/sidebar-people";
import type { SectionFilterOptions } from "../sessions/section-filter";
import { automationFilterOptions } from "./automation-filter-options";
import { peopleFilterOptions } from "./people-filter-options";
import {
  automationsFilter,
  automationsFiltered,
  DEFAULT_AUTOMATIONS_FILTER,
  setAutomationsFilter,
} from "./substitutes/automations-filter";

const picker = (options: SectionFilterOptions, id: string) => {
  const found = options.pickers().find((candidate) => candidate.id === id);
  if (!found) {
    throw new Error(`Missing picker: ${id}`);
  }
  return found;
};

// SAFETY: the options read only the agents and the selected one.
const contextWith = (ids: string[], selected = ids[0]) =>
  ({
    agents: { state: { agentsList: { defaultId: ids[0], agents: ids.map((id) => ({ id })) } } },
    agentSelection: { state: { selectedId: selected, scopeId: selected } },
    gateway: { snapshot: { sessionKey: `agent:${selected}:main`, assistantAgentId: selected } },
  }) as unknown as ApplicationContext;

describe("automations", () => {
  beforeEach(() => setAutomationsFilter(DEFAULT_AUTOMATIONS_FILTER));
  afterEach(() => setAutomationsFilter(DEFAULT_AUTOMATIONS_FILTER));

  it("changes one choice at a time and resets all of them", () => {
    const options = automationFilterOptions(undefined);
    expect(options.filtered()).toBe(false);
    picker(options, "sidebar-automations-status").onChange("paused");
    picker(options, "sidebar-automations-sortDir").onChange("desc");
    expect(automationsFilter()).toMatchObject({ status: "paused", sortDir: "desc" });
    expect(picker(options, "sidebar-automations-status").value).toBe("paused");
    expect(options.filtered()).toBe(true);
    // The value comes from a DOM event.
    picker(options, "sidebar-automations-status").onChange("no such status");
    expect(automationsFilter().status).toBe("paused");
    options.onReset();
    expect(automationsFilter()).toEqual(DEFAULT_AUTOMATIONS_FILTER);
    expect(automationsFiltered()).toBe(false);
  });

  it("asks for the agent only when there are several", () => {
    const ids = (context: ApplicationContext) =>
      automationFilterOptions(context)
        .pickers()
        .map(({ id }) => id);
    expect(ids(contextWith(["main"]))).not.toContain("sidebar-automations-agent");
    const options = automationFilterOptions(contextWith(["main", "scout"], "scout"));
    const agent = () => picker(options, "sidebar-automations-agent");
    expect(agent().options.map(({ value }) => value)).toEqual(["", "main", "scout"]);
    agent().onChange("main");
    expect(automationsFilter().agentId).toBe("main");
    expect(agent().value).toBe("main");
    agent().onChange("");
    expect(automationsFilter().agentId).toBeNull();
    expect(agent().value).toBe("");
  });
});

describe("people", () => {
  afterEach(() => vi.unstubAllGlobals());

  const start = (mobile: boolean) => {
    vi.stubGlobal("matchMedia", () => ({ matches: mobile }));
    const notify = vi.fn();
    const people = new SidebarPeoplePreferences(notify);
    return { notify, people, options: () => peopleFilterOptions(people) };
  };

  it("changes the list of people and resets it", () => {
    const { notify, options, people } = start(false);
    expect(options().filtered()).toBe(false);
    picker(options(), "sidebar-people-presence").onChange("all");
    picker(options(), "sidebar-people-status").onChange("running");
    picker(options(), "sidebar-people-sort").onChange("name");
    expect(notify).toHaveBeenCalledTimes(3);
    expect(people).toMatchObject({
      presenceFilter: "all",
      statusFilter: "running",
      sortMode: "name",
    });
    expect(options().filtered()).toBe(true);
    options().onReset();
    expect(people).toMatchObject({
      presenceFilter: "online",
      statusFilter: "all",
      sortMode: "presence",
    });
  });

  it("keeps everyone listed after a reset on a phone", () => {
    const { options, people } = start(true);
    picker(options(), "sidebar-people-presence").onChange("all");
    picker(options(), "sidebar-people-status").onChange("running");
    options().onReset();
    expect(people).toMatchObject({ presenceFilter: "all", statusFilter: "all" });
  });
});
