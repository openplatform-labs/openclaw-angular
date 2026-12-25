import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { createChatSubmissions } from "@ui/app/chat-submissions.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ApplicationPlacementStartupStatus } from "@ui/app/session-placement-startup.ts";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { buildLocalUserMessage } from "@ui/pages/chat/user-message-content.ts";
import type { CreationComposer } from "@ui/pages/new-session/creation-composer.ts";
import {
  createGatewayFixture,
  createPageInjector,
  gatewayClient,
} from "../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { createPendingSession } from "./pending-session";
import { createStore } from "./testing/store";

const sessionKey = "agent:bot-new:main";
const turn = (text: string) =>
  buildLocalUserMessage({ text, createdAt: Date.now() - 22_000 }, "available");

function setup() {
  const gateway = createGatewayFixture();
  const startups = new Map<string, ApplicationPlacementStartupStatus>();
  const placement = createStore({
    get: (key: string) => startups.get(key) ?? null,
    retry: vi.fn(),
  });
  const agentState: {
    agentsList: { agents: { id: string; name?: string }[] };
    pendingAgent?: { id: string; name: string };
  } = { agentsList: { agents: [{ id: "main", name: "Previous agent" }] } };
  const agents = createStore({ state: agentState });
  const sessionState: { result: { sessions: Partial<GatewaySessionRow>[] } | null } = {
    result: null,
  };
  const sessions = createStore({ state: sessionState, deletionState: () => undefined });
  const chatSubmissions = createChatSubmissions();
  // SAFETY: the view model uses nothing else.
  const context = {
    gateway: gateway.gateway,
    placementStartup: placement.store,
    agents: agents.store,
    sessions: sessions.store,
    chatSubmissions,
  } as unknown as ApplicationContext;
  const key = signal(sessionKey);
  const create = () => {
    const injector = createPageInjector([{ provide: APPLICATION_CONTEXT, useValue: context }]);
    const pending = injector.runInContext(() => createPendingSession(key));
    TestBed.tick();
    return { injector, pending };
  };
  return {
    gateway,
    startups,
    placement,
    agentState,
    agents,
    sessionState,
    chatSubmissions,
    create,
  };
}

describe("createPendingSession", () => {
  it("shows a new agent while the Gateway creates it", () => {
    const f = setup();
    f.agentState.pendingAgent = { id: "bot-new", name: "New agent" };
    const clear = f.chatSubmissions.beginCreate({
      creation: { sessionKey, admitted: false },
      displayName: "New agent",
      message: null,
      canDisplay: () => true,
    });
    const { pending } = f.create();
    expect(pending.view()).toMatchObject({
      title: "New agent",
      titlePending: false,
      agentId: "bot-new",
      assistantName: "New agent",
      submitting: true,
      connected: true,
      statusLabel: "Creating new agent",
      message: null,
      error: null,
      close: undefined,
      composer: undefined,
    });

    f.agentState.pendingAgent = undefined;
    f.agents.publish();
    expect(pending.view().statusLabel).toBe("Starting");
    f.gateway.publish({ phase: "reconnecting" });
    expect(pending.view()).toMatchObject({ connected: false, statusLabel: "Reconnecting" });
    clear();
  });

  it("shows the prompt of a start in the background, and retries its failure in place", () => {
    const f = setup();
    const message = turn("Fix the automation timing");
    const creation = { creation: { sessionKey, admitted: false }, message, canDisplay: () => true };
    const preview = f.chatSubmissions.beginBackgroundCreate(creation);
    const { pending } = f.create();
    expect(pending.view()).toMatchObject({
      title: "New session",
      titlePending: false,
      statusLabel: "Starting",
      message,
    });

    const retry = vi.fn();
    preview.update({ ...creation, failure: { error: "Gateway refused the session", retry } });
    const view = pending.view();
    expect(view).toMatchObject({
      submitting: false,
      message,
      completion: "Not sent",
      error: {
        message: "Gateway refused the session",
        action: { label: "Try again", disabled: false },
      },
    });
    view.error?.action?.run();
    expect(retry).toHaveBeenCalledOnce();

    f.gateway.publish({ phase: "reconnecting" });
    expect(pending.view().error?.action?.disabled).toBe(true);
  });

  it("offers to retry the start of a deleted session once its account is known", () => {
    const f = setup();
    f.startups.set(sessionKey, {
      sessionKey,
      phase: "cancelled",
      startedAt: 1,
      initialTurn: { id: "turn", text: "Hello", createdAt: 1 },
    });
    const { pending } = f.create();
    expect(pending.view()).toMatchObject({
      submitting: false,
      error: null,
      message: { role: "user" },
    });
    expect(pending.view().completion).toEqual(expect.any(String));

    f.startups.set(sessionKey, {
      sessionKey,
      phase: "cancelled",
      startedAt: 1,
      error: "The environment is gone",
      initialTurn: { id: "turn", text: "Hello", createdAt: 1 },
    });
    f.placement.publish();
    expect(pending.view().completion).toBe("The environment is gone");
  });

  it("takes further messages while the composer of the creation can be shown", () => {
    const f = setup();
    const { store, publish, listeners } = createStore({ canDisplay: vi.fn(() => true) });
    // SAFETY: the view model hands the composer on and reads only whether it can be shown.
    const composer = store as unknown as CreationComposer;
    f.chatSubmissions.beginCreate({
      creation: { sessionKey, admitted: false },
      message: null,
      composer,
      canDisplay: () => true,
    });
    const { pending, injector } = f.create();
    expect(pending.view().composer).toBe(composer);
    store.canDisplay.mockReturnValue(false);
    publish();
    expect(pending.view().composer).toBeUndefined();
    expect(listeners.size).toBe(1);
    injector.destroy();
    expect(listeners.size).toBe(0);
  });

  it("focuses a draft pane, and lets the owner know when it goes", async () => {
    const f = setup();
    const focusInput = vi.fn();
    const { store } = createStore({ canDisplay: () => true, focusInput });
    const draft = {
      close: vi.fn(),
      unmounted: vi.fn(),
      focus: { current: undefined as (() => void) | undefined, mount: () => true },
    };
    f.chatSubmissions.beginCreate({
      creation: { sessionKey, admitted: false },
      message: null,
      composer: store as unknown as CreationComposer,
      draft,
      canDisplay: () => true,
    });
    const { pending, injector } = f.create();
    expect(pending.view()).toMatchObject({ submitting: false, close: draft.close });
    await vi.waitFor(() => expect(focusInput).toHaveBeenCalledOnce());
    draft.focus.current?.();
    expect(focusInput).toHaveBeenCalledTimes(2);

    injector.destroy();
    expect(draft.focus.current).toBeUndefined();
    expect(draft.unmounted).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(draft.unmounted).toHaveBeenCalledOnce();
  });

  it("closes the open image when the Gateway or the creation changes", () => {
    const f = setup();
    const { pending, injector } = f.create();
    const open = () => {
      const release = vi.fn();
      pending.openImage({ url: "blob:image", release } as never);
      expect(pending.image()).not.toBeNull();
      return release;
    };
    let release = open();
    f.gateway.publish({ client: gatewayClient() });
    expect(pending.image()).toBeNull();
    expect(release).toHaveBeenCalledOnce();
    release = open();
    f.chatSubmissions.notifyCreate();
    expect(release).toHaveBeenCalledOnce();
    release = open();
    injector.destroy();
    expect(release).toHaveBeenCalledOnce();
  });
});
