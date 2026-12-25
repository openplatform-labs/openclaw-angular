import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { adoptBootComposer, retireBootComposer } from "@ui/app/boot-composer.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ChatRouteData } from "@ui/pages/chat/session-route-data.ts";
import { onTestFinished } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import type { ChatRouteState } from "./chat-route-resolver";
import { createChatRouteView } from "./chat-route-view";

const ambiguous = (count: number, truncated: boolean): ChatRouteData => ({
  kind: "ambiguous",
  face: "chat",
  shortId: "deadbeef",
  truncated,
  candidates: Array.from({ length: count }, (_, index) => ({
    displayName: `Checklist ${index}`,
    agentId: "main",
    href: `/chat/main/checklist-deadbeef${index}`,
    idPrefix: `deadbeef${index}`,
  })),
});
const missing: ChatRouteData = {
  kind: "missing-session",
  face: "chat",
  currentSessionHref: "/ui/chat/main?draft=a#b",
  sessionsHref: "/ui/sessions",
};
const home: ChatRouteData = { kind: "unavailable-home", face: "chat", agentId: "research" };
const failed: ChatRouteData = { kind: "route-error", face: "chat", message: "Cannot open this" };

function setup(data?: ChatRouteData) {
  const navigate = vi.fn();
  const agents = [{ id: "main" }];
  // SAFETY: the view model uses nothing else.
  const context = {
    basePath: "/ui",
    navigate,
    agents: { state: { agentsList: { agents } } },
  } as unknown as ApplicationContext;
  const shown = signal(data);
  const state = signal<ChatRouteState>(data ? { kind: "ready", data } : { kind: "pending" });
  const injector = createPageInjector([{ provide: APPLICATION_CONTEXT, useValue: context }]);
  const model = injector.runInContext(() => createChatRouteView({ data: shown, state }));
  TestBed.tick();
  return { navigate, agents, shown, state, model };
}

const actionsOf = ({ model }: ReturnType<typeof setup>) => {
  const view = model.view();
  if (!("actions" in view)) {
    throw new Error(`No actions at ${view.kind}`);
  }
  return view.actions;
};

describe("createChatRouteView", () => {
  it("keeps the session while the next address loads", () => {
    const data: ChatRouteData = { kind: "session", sessionKey: "agent:main:main", face: "chat" };
    const f = setup();
    expect(f.model.view()).toEqual({ kind: "loading" });
    f.shown.set(data);
    expect(f.model.view()).toEqual({ kind: "session", data });
    f.state.set({ kind: "not-found" });
    expect(f.model.view()).toEqual({ kind: "not-found" });
  });

  it.each([
    [1, true, "Search results remain. Use a longer id prefix.", undefined],
    [2, false, "More than one session matches deadbeef.", undefined],
    [
      2,
      true,
      "More than one session matches deadbeef.",
      "Search results remain. Use a longer id prefix.",
    ],
  ])("explains %s candidates (more remain: %s)", (count, truncated, explanation, note) => {
    const data = ambiguous(count, truncated);
    expect(setup(data).model.view()).toEqual({
      kind: "ambiguous",
      title: "Choose a session",
      explanation,
      note,
      candidates: data.kind === "ambiguous" && data.candidates,
    });
  });

  it("offers ways on from a missing session", () => {
    const f = setup(missing);
    const [main, sessions] = actionsOf(f);
    main?.run();
    expect(f.navigate).toHaveBeenLastCalledWith("chat", {
      pathname: "/ui/chat/main",
      search: "?draft=a",
      hash: "#b",
    });
    sessions?.run();
    expect(f.navigate).toHaveBeenLastCalledWith("sessions", {
      pathname: "/ui/sessions",
      search: "",
      hash: "",
    });
  });

  it("starts a session with the agent of an unavailable Home, if it still exists", () => {
    const f = setup(home);
    actionsOf(f)[0]?.run();
    expect(f.navigate).toHaveBeenLastCalledWith("new-session", { search: "" });
    f.agents.push({ id: "research" });
    actionsOf(f)[0]?.run();
    expect(f.navigate).toHaveBeenLastCalledWith("new-session", { search: "?agent=research" });
  });
});

describe("text typed before the application was loaded", () => {
  function type(text: string) {
    const element = document.createElement("textarea");
    element.id = "openclaw-boot-composer";
    element.value = text;
    document.documentElement.setAttribute("data-openclaw-boot-chat", "");
    document.body.append(element);
    adoptBootComposer(true);
    onTestFinished(() => {
      retireBootComposer();
      document.documentElement.removeAttribute("data-openclaw-boot-chat");
    });
    return element;
  }

  it.each([missing, failed, ambiguous(0, true), home])("stays at $kind", (data) => {
    const element = type("Keep this early input");
    const { model } = setup(data);
    expect(model.bootDraft()).toBe(element);
    expect(element.isConnected).toBe(true);
    expect(model.bootDraftHint()).toBe("Copy any text below before opening another session.");
  });

  it("waits for the session while the address loads", () => {
    const element = type("Keep this early input");
    const f = setup();
    expect(f.model.bootDraft()).toBeNull();
    expect(element.isConnected).toBe(true);
  });

  it("goes with an empty field, and with the way to another session", () => {
    const empty = type("");
    expect(setup(missing).model.bootDraft()).toBeNull();
    expect(empty.isConnected).toBe(false);

    const element = type("Not for another conversation");
    const f = setup(missing);
    actionsOf(f)[0]?.run();
    expect(element.isConnected).toBe(false);
  });
});
