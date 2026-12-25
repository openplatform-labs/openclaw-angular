import { TestBed } from "@angular/core/testing";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { publishMcpAppContext, readMcpAppContexts } from "@ui/lib/mcp-app-context.ts";
import {
  createTestGatewayClient,
  type GatewayRequestHandler,
} from "@ui/test-helpers/gateway-client.ts";
import { beforeEach, expect, it, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { createMcpAppContext } from "../testing/mcp-app-context";
import { McpAppContextStrip } from "./mcp-app-context-strip";

const binding = { sessionKey: "agent:main:one", agentId: "main", viewId: "view-one" };
const contextState = (updateId: string, title: string) => ({
  updateId,
  content: [{ type: "text" as const, text: "bolt", _meta: { "openai/title": title } }],
});
const state = contextState("revision-one", "Hex bolt");

beforeEach(() => document.body.replaceChildren());

async function setup(request: GatewayRequestHandler = vi.fn(async () => ({ state }))) {
  const application = createMcpAppContext(request);
  const { client } = application;
  publishMcpAppContext(client, { ...binding, title: "Library", state });
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: application.context }],
  });
  const fixture = TestBed.createComponent(McpAppContextStrip);
  document.body.append(fixture.nativeElement);
  fixture.componentRef.setInput("sessionKey", binding.sessionKey);
  fixture.componentRef.setInput("agentId", binding.agentId);
  const strip = fixture.nativeElement as HTMLElement;
  await vi.waitFor(() => expect(strip.textContent).toContain("Hex bolt"));
  return {
    ...application,
    fixture,
    strip,
    remove: () => strip.querySelector("button")!,
    alert: () => strip.querySelector('[role="alert"]'),
    contexts: () => readMcpAppContexts(client, binding.sessionKey, binding.agentId),
    async emit(payload: Record<string, unknown>) {
      application.event("mcp.app.hostContextChanged", payload);
      await fixture.whenStable();
    },
    async session(sessionKey: string) {
      fixture.componentRef.setInput("sessionKey", sessionKey);
      await fixture.whenStable();
    },
  };
}

it("names what the apps add, with a picture, and what each button removes", async () => {
  const { client, strip, fixture } = await setup();
  publishMcpAppContext(client, {
    ...binding,
    title: "Library",
    state: {
      updateId: "revision-two",
      content: [
        { type: "text", text: "bolt" },
        { type: "image", mimeType: "image/png", data: "AAAA" },
      ],
      structuredContent: { selected: 1 },
    },
  });
  await fixture.whenStable();
  expect(strip.querySelector("section")!.getAttribute("aria-label")).toBe("App context");
  expect([...strip.querySelectorAll("button")].map((item) => item.ariaLabel)).toEqual([
    "Remove Library · Text",
    "Remove Library · Image",
    "Remove Library",
  ]);
  const image = strip.querySelector("img")!;
  expect(image.src).toBe("data:image/png;base64,AAAA");
  expect(image.alt).toBe("Library · Image");
  expect(image.getAttribute("referrerpolicy")).toBe("no-referrer");
});

it("clears context that was used, at once and only for its revision", async () => {
  const { strip, emit } = await setup();
  await emit({ viewId: "another-view", modelContext: null, updateId: "revision-one" });
  await emit({ viewId: "view-one", modelContext: null, updateId: "earlier-revision" });
  await emit({ viewId: "view-one", modelContext: null });
  expect(strip.textContent).toContain("Hex bolt");
  await emit({ viewId: "view-one", modelContext: null, updateId: "revision-one" });
  expect(strip.textContent!.trim()).toBe("");
});

it("keeps the context after a failed refresh and takes the next one", async () => {
  const request = vi
    .fn()
    .mockRejectedValueOnce(new Error("Context temporarily unavailable"))
    .mockResolvedValueOnce({ state: contextState("revision-two", "Socket") });
  const { strip, emit, alert } = await setup(request);
  await emit({ viewId: binding.viewId });
  expect(strip.textContent).toContain("Hex bolt");
  expect(alert()).toBeNull();
  await emit({ viewId: binding.viewId });
  await vi.waitFor(() => expect(strip.textContent).toContain("Socket"));
});

it("takes the answer to the last refresh only", async () => {
  const first = createDeferred<{ state: typeof state }>();
  const second = createDeferred<{ state: typeof state }>();
  const { strip, emit, fixture } = await setup(
    vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise),
  );
  await emit({ viewId: binding.viewId });
  await emit({ viewId: binding.viewId });
  first.resolve({ state: contextState("superseded", "Stale answer") });
  await first.promise;
  await fixture.whenStable();
  expect(strip.textContent).toContain("Hex bolt");
  second.resolve({ state: contextState("latest", "Socket") });
  await vi.waitFor(() => expect(strip.textContent).toContain("Socket"));
});

it.each(["clear", "newer context", "client", "session", "unmount"] as const)(
  "drops a refresh after %s",
  async (retirement) => {
    const pending = createDeferred<{ state: typeof state }>();
    const { client, strip, emit, session, patch, fixture, contexts } = await setup(
      vi.fn(() => pending.promise),
    );
    await emit({ viewId: binding.viewId });
    if (retirement === "clear") {
      await emit({ viewId: binding.viewId, modelContext: null, updateId: state.updateId });
    } else if (retirement === "newer context") {
      publishMcpAppContext(client, {
        ...binding,
        title: "Library",
        state: { ...state, updateId: "revision-two" },
      });
    } else if (retirement === "client") {
      patch({ client: createTestGatewayClient(async () => ({})) });
    } else if (retirement === "session") {
      await session("agent:main:two");
    } else {
      fixture.destroy();
    }
    const accepted = contexts();
    pending.resolve({ state: contextState("late-refresh", "Stale answer") });
    await pending.promise;
    await new Promise((resolve) => setTimeout(resolve));
    expect(contexts()).toEqual(accepted);
    expect(strip.textContent).not.toContain("Stale answer");
  },
);

it("lets the person try a failed removal again", async () => {
  const removal = createDeferred<{ state: null }>();
  const retry = createDeferred<{ state: null }>();
  const request = vi.fn().mockReturnValueOnce(removal.promise).mockReturnValueOnce(retry.promise);
  const { strip, remove, alert, contexts } = await setup(request);
  const button = remove();
  button.click();
  await vi.waitFor(() => expect(button.disabled).toBe(true));
  removal.reject(new Error("Removal unavailable"));
  await vi.waitFor(() => expect(alert()?.textContent).toBe("Removal unavailable"));
  expect(button.disabled).toBe(false);
  expect(strip.textContent).toContain("Hex bolt");
  button.click();
  await vi.waitFor(() => {
    expect(button.disabled).toBe(true);
    expect(alert()).toBeNull();
  });
  expect(remove()).toBe(button);
  retry.resolve({ state: null });
  await vi.waitFor(() => expect(strip.textContent!.trim()).toBe(""));
  expect(request).toHaveBeenCalledWith("mcp.app.removeModelContext", {
    ...binding,
    updateId: "revision-one",
    index: 0,
  });
  expect(contexts()).toEqual([]);
});

it.each(["client", "session"] as const)(
  "keeps removals apart when the %s changes and the view has the same name",
  async (replacement) => {
    const first = createDeferred<{ state: null }>();
    const second = createDeferred<{ state: null }>();
    const request = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { client, strip, remove, alert, patch, session, fixture } = await setup(request);
    remove().click();
    await vi.waitFor(() => expect(remove().disabled).toBe(true));
    const nextClient = replacement === "client" ? createTestGatewayClient(request) : client;
    const sessionKey = replacement === "session" ? "agent:main:two" : binding.sessionKey;
    const nextState = contextState("replacement-revision", "Socket");
    publishMcpAppContext(nextClient, { ...binding, sessionKey, title: "Next", state: nextState });
    if (replacement === "client") {
      patch({ client: nextClient });
    } else {
      await session(sessionKey);
    }
    await vi.waitFor(() => expect(strip.textContent).toContain("Socket"));
    expect(remove().disabled).toBe(false);
    remove().click();
    await vi.waitFor(() => expect(remove().disabled).toBe(true));
    first.resolve({ state: null });
    await first.promise;
    await fixture.whenStable();
    expect(remove().disabled).toBe(true);
    expect(readMcpAppContexts(nextClient, sessionKey, "main")[0]?.state).toEqual(nextState);
    second.reject(new Error("Next removal unavailable"));
    await vi.waitFor(() => {
      expect(alert()?.textContent).toBe("Next removal unavailable");
      expect(remove().disabled).toBe(false);
    });
  },
);

it("leaves an error behind when the session changes", async () => {
  const { client, strip, remove, alert, session } = await setup(
    vi.fn(async () => Promise.reject(new Error("Removal unavailable"))),
  );
  remove().click();
  await vi.waitFor(() => expect(alert()).not.toBeNull());
  publishMcpAppContext(client, {
    ...binding,
    sessionKey: "agent:main:two",
    title: "Next",
    state: contextState(state.updateId, "Socket"),
  });
  await session("agent:main:two");
  await vi.waitFor(() => expect(strip.textContent).toContain("Socket"));
  expect(alert()).toBeNull();
});

it("stops listening when it is gone, also to a removal that still runs", async () => {
  const removal = createDeferred<{ state: null }>();
  const { remove, event, contexts, fixture } = await setup(vi.fn(() => removal.promise));
  remove().click();
  await vi.waitFor(() => expect(remove().disabled).toBe(true));
  fixture.destroy();
  event("mcp.app.hostContextChanged", {
    viewId: binding.viewId,
    modelContext: null,
    updateId: state.updateId,
  });
  removal.resolve({ state: null });
  await removal.promise;
  await new Promise((resolve) => setTimeout(resolve));
  expect(contexts()[0]?.state).toEqual(state);
});
