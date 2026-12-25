import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { buildControlUiFocusPath } from "@openclaw/session-url-contract";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { SessionRouteCandidate } from "@ui/pages/chat/session-route-data.ts";
import { onTestFinished } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { createSessionRouteChoices } from "./route-choices";
import { createStore } from "./testing/store";

const checklist: SessionRouteCandidate = {
  displayName: "Checklist",
  agentId: "release-01",
  href: "/chat/release-01/checklist-deadbeef1",
  idPrefix: "deadbeef1",
};
type Agent = { id: string; name?: string };

function setup(candidates: SessionRouteCandidate[], focusDocument = false) {
  const state: { agentsList: { agents: Agent[] } | null } = { agentsList: null };
  const agents = createStore({ state });
  // SAFETY: the choices use nothing else.
  const context = { basePath: "", agents: agents.store } as unknown as ApplicationContext;
  const injector = createPageInjector([{ provide: APPLICATION_CONTEXT, useValue: context }]);
  const model = injector.runInContext(() =>
    createSessionRouteChoices(signal(candidates), { focusDocument }),
  );
  return { state, agents, injector, model };
}

const choiceOf = ({ model }: ReturnType<typeof setup>) => {
  const [choice] = model.choices();
  if (!choice) {
    throw new Error("Expected a choice");
  }
  return choice;
};

describe("createSessionRouteChoices", () => {
  it("names the agents from the current roster without changing the links", () => {
    const f = setup([checklist]);
    expect(choiceOf(f)).toMatchObject({
      displayName: "Checklist",
      href: checklist.href,
      source: "release-01",
      idPrefix: "deadbeef1",
    });
    const agent = { id: "release-01", name: "Release Coordinator" };
    for (const [agents, label] of [
      [[agent], "Release Coordinator"],
      [[agent, { ...agent, id: "release-02" }], "Release Coordinator (release-01)"],
      [[], "release-01"],
    ] as const) {
      f.state.agentsList = { agents: [...agents] };
      f.agents.publish();
      expect(choiceOf(f)).toMatchObject({
        source: label,
        sourceTitle: "release-01",
        href: checklist.href,
      });
    }
  });

  it("names the catalog of an external session", () => {
    const { displayName, href, idPrefix } = checklist;
    const f = setup([{ displayName, href, idPrefix, catalogLabel: "Codex" }], true);
    expect(choiceOf(f)).toEqual({
      displayName,
      href,
      idPrefix,
      source: "Codex",
      sourceTitle: "Codex",
      focusKey: undefined,
    });
  });
});

describe("focus document", () => {
  const sessionPath = "/dashboard/release-01/checklist-deadbeef1";
  function stubNavigation(
    from: string,
    options: { index?: number; state?: unknown; currentKey?: string } = {},
  ) {
    const updateCurrentEntry = vi.fn();
    const navigation = {
      updateCurrentEntry,
      currentEntry: { index: 1, key: options.currentKey ?? "choices" },
      activation: {
        navigationType: "traverse",
        // As the browser reports it once the router has replaced the entry.
        entry: {
          index: -1,
          key: "choices",
          getState: () => options.state ?? "release-01/deadbeef1",
        },
        from: { index: options.index ?? 2, url: new URL(from, window.location.href).href },
      },
    };
    Object.defineProperty(window, "navigation", { configurable: true, value: navigation });
    onTestFinished(() => {
      Reflect.deleteProperty(window, "navigation");
    });
    return { updateCurrentEntry };
  }
  const focusPath = () => buildControlUiFocusPath({ kind: "dashboard", path: sessionPath }) ?? "";

  function mount(f: ReturnType<typeof setup>) {
    const link = document.body.appendChild(document.createElement("a"));
    link.href = "#";
    onTestFinished(() => link.remove());
    const release = f.model.registerLink(choiceOf(f), link);
    return { link, release };
  }

  it("focuses the choice that the reader comes back from", () => {
    const { updateCurrentEntry } = stubNavigation(focusPath());
    const { link } = mount(setup([checklist], true));
    TestBed.tick();
    expect(document.activeElement).toBe(link);
    expect(updateCurrentEntry).toHaveBeenCalledExactlyOnceWith({ state: "release-01/deadbeef1" });
  });

  it.each([
    ["the way forward", { index: 0 }],
    ["another choice", { state: "release-01/deadbeef2" }],
    ["a later address in the same document", { currentKey: "elsewhere" }],
  ])("leaves the focus alone after %s", (_, options) => {
    stubNavigation(focusPath(), options);
    mount(setup([checklist], true));
    TestBed.tick();
    expect(document.activeElement).toBe(document.body);
  });

  it("restores the focus of a page that the browser kept, until it is destroyed", () => {
    stubNavigation(focusPath());
    const f = setup([checklist], true);
    const { link } = mount(f);
    TestBed.tick();
    link.blur();
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: false }));
    expect(document.activeElement).toBe(document.body);
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    expect(document.activeElement).toBe(link);
    link.blur();
    f.injector.destroy();
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    expect(document.activeElement).toBe(document.body);
  });

  it("remembers the choice for a plain click only", () => {
    const { updateCurrentEntry } = stubNavigation("/chat/main");
    const f = setup([checklist], true);
    f.model.opened(choiceOf(f), new MouseEvent("click", { button: 0, metaKey: true }));
    f.model.opened(choiceOf(f), new MouseEvent("click", { button: 1 }));
    expect(updateCurrentEntry).not.toHaveBeenCalled();
    f.model.opened(choiceOf(f), new MouseEvent("click", { button: 0 }));
    expect(updateCurrentEntry).toHaveBeenCalledExactlyOnceWith({ state: "release-01/deadbeef1" });
  });
});
