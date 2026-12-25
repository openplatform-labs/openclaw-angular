import { runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { GatewayProtocolRequestError } from "@openclaw/gateway-client/browser";
import type { GatewayEventFrame } from "@ui/api/gateway.ts";
import { BROWSER_PANEL_TOGGLE_EVENT } from "@ui/components/panel-toggle-contract.ts";
import { onTestFinished } from "vitest";
import {
  createGatewayFixture,
  createPageInjector,
  gatewayClient,
  gatewayHello,
  type RequestHandler,
} from "../../../core/adapters/testing/gateway-fixture";
import { createBrowserSignIn, type BrowserSignInProps } from "./browser-sign-in";

const SESSION = "agent:main:chat";
const HISTORY = [
  {
    role: "toolResult",
    toolCallId: "browser-sign-in",
    toolName: "browser",
    content: "ok",
    details: { browserTab: { target: "host", profile: "managed", targetId: "tab-1" } },
  },
];
const FORM = { pendingLoginId: "pending", site: "example.test", canSubmit: true };

function mount(overrides: Partial<BrowserSignInProps> = {}) {
  const send = vi.fn<RequestHandler>(async () => ({ login: null }));
  const fixture = createGatewayFixture({ client: gatewayClient(send) });
  const listeners = new Set<(event: GatewayEventFrame) => void>();
  Object.assign(fixture.gateway, {
    subscribeEvents(listener: (event: GatewayEventFrame) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  });
  const props = signal<BrowserSignInProps>({
    sessionKey: SESSION,
    messages: HISTORY,
    toolMessages: [],
    ...overrides,
  });
  const page = createPageInjector();
  return {
    ...fixture,
    send,
    props,
    page,
    listeners,
    start() {
      const signIn = runInInjectionContext(page, () =>
        createBrowserSignIn({ props, gateway: fixture.gateway }),
      );
      TestBed.tick();
      return signIn;
    },
    event(event: string, payload: unknown = SESSION) {
      for (const listener of [...listeners]) {
        listener({ type: "event", event: `plugin.browser.${event}`, payload });
      }
    },
  };
}

function form(username: string, password: string): HTMLFormElement {
  const element = document.createElement("form");
  for (const value of [username, password]) {
    const input = document.createElement("input");
    input.value = value;
    element.append(input);
  }
  return element;
}
const texts = (element: HTMLFormElement) =>
  [...element.querySelectorAll("input")].map((input) => input.value);

/** Port of ui/src/pages/chat/components/chat-browser-sign-in.test.tsx, and its other guards. */
describe("browser sign-in", () => {
  it("shows the request when the first read after the notification fails", async () => {
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    const page = mount();
    page.send
      .mockResolvedValueOnce({ login: null })
      .mockRejectedValueOnce(new Error("Connection interrupted"))
      .mockResolvedValue({ pendingLoginId: "pending" });
    const signIn = page.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(page.send).toHaveBeenCalledOnce();
    page.event("login_requested");
    await vi.advanceTimersByTimeAsync(1_000);
    expect(signIn.view()).toMatchObject({
      title: "Sign in",
      fields: undefined,
      submitLabel: "Open in browser",
    });
  });

  it("does not ask again after an answer that will not change", async () => {
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    const page = mount();
    page.send.mockRejectedValue(
      new GatewayProtocolRequestError({ code: "INVALID_REQUEST", message: "unknown method" }),
    );
    const signIn = page.start();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(page.send).toHaveBeenCalledOnce();
    expect(signIn.view()).toBeNull();
  });

  it("sends the credentials once, empties the form at once, and leaves", async () => {
    const page = mount();
    const sent = Promise.withResolvers<unknown>();
    page.send.mockResolvedValueOnce(FORM).mockReturnValueOnce(sent.promise);
    const signIn = page.start();
    await vi.waitFor(() => expect(signIn.view()?.title).toBe("Sign in to example.test"));
    expect(signIn.view()?.fields).toEqual({ username: "Username or email", password: "Password" });
    const element = form("member", "test-only");
    const submitting = signIn.submit(element);
    expect(texts(element)).toEqual(["", ""]);
    expect(signIn.view()?.busy).toBe(true);
    expect(JSON.stringify(signIn.view())).not.toContain("test-only");
    void signIn.submit(form("member", "again"));
    sent.resolve({ ok: true });
    await submitting;
    expect(signIn.view()).toBeNull();
    expect(page.send.mock.calls.slice(1)).toEqual([
      [
        "browser.request",
        {
          method: "POST",
          path: "/login/form",
          tabScope: { sessionKey: SESSION },
          body: { id: "pending", username: "member", password: "test-only" },
        },
      ],
    ]);
  });

  it("sends nothing without both fields, and takes the page after a refused password", async () => {
    const page = mount();
    page.send.mockResolvedValueOnce(FORM);
    const signIn = page.start();
    await vi.waitFor(() => expect(signIn.view()).not.toBeNull());
    await signIn.submit(form("member", ""));
    expect(page.send).toHaveBeenCalledOnce();
    page.send.mockRejectedValueOnce(new Error("Form changed: test-only"));
    await signIn.submit(form("member", "test-only"));
    expect(signIn.view()).toMatchObject({
      fields: undefined,
      busy: false,
      submitLabel: "Open in browser",
    });
    expect(JSON.stringify(signIn.view())).not.toContain("test-only");
  });

  it("takes no password once another page is open", async () => {
    const page = mount();
    page.send.mockResolvedValueOnce(FORM);
    const signIn = page.start();
    await vi.waitFor(() => expect(signIn.view()?.fields).toBeDefined());
    page.event("login_view_changed", "agent:main:other");
    expect(signIn.view()?.fields).toBeDefined();
    page.event("login_view_changed");
    expect(signIn.view()?.fields).toBeUndefined();
    page.send.mockResolvedValueOnce({ ok: true });
    await signIn.submit(form("member", "test-only"));
    expect(page.send).toHaveBeenLastCalledWith(
      "browser.request",
      expect.objectContaining({ path: "/login/view", body: { id: "pending" } }),
    );
  });

  it("skips the request without what was typed", async () => {
    const page = mount();
    page.send.mockResolvedValueOnce(FORM).mockResolvedValue({ ok: true });
    const signIn = page.start();
    await vi.waitFor(() => expect(signIn.view()).not.toBeNull());
    await signIn.skip();
    expect(signIn.view()).toBeNull();
    expect(page.send.mock.calls[1]).toEqual([
      "browser.request",
      {
        method: "DELETE",
        path: "/login",
        tabScope: { sessionKey: SESSION },
        body: { id: "pending" },
      },
    ]);
  });

  it("opens the page beside the chat, or says that it cannot", async () => {
    const page = mount();
    page.send.mockResolvedValueOnce(FORM).mockRejectedValueOnce(new Error("Gone"));
    const opened = vi.fn();
    const listener = (event: Event) => opened(event instanceof CustomEvent && event.detail);
    window.addEventListener(BROWSER_PANEL_TOGGLE_EVENT, listener);
    onTestFinished(() => window.removeEventListener(BROWSER_PANEL_TOGGLE_EVENT, listener));
    const signIn = page.start();
    await vi.waitFor(() => expect(signIn.view()).not.toBeNull());
    await signIn.open();
    expect(opened).not.toHaveBeenCalled();
    expect(signIn.view()?.error).toBeTruthy();
    page.send.mockResolvedValueOnce({ ok: true });
    await signIn.open();
    expect(opened).toHaveBeenCalledExactlyOnceWith({ open: true, sessionKey: SESSION });
    expect(signIn.view()).toMatchObject({ id: "pending", error: undefined, busy: false });
  });

  it("finds a waiting request when the history arrives later", async () => {
    const page = mount({ messages: [] });
    page.send.mockResolvedValue({ pendingLoginId: "pending" });
    const signIn = page.start();
    expect(page.send).not.toHaveBeenCalled();
    page.props.update((props) => ({ ...props, messages: HISTORY }));
    TestBed.tick();
    await vi.waitFor(() => expect(signIn.view()?.id).toBe("pending"));
    expect(page.send).toHaveBeenCalledOnce();
  });

  it("drops a request that ended while it was read", async () => {
    const page = mount({ messages: [] });
    const read = Promise.withResolvers<unknown>();
    page.send.mockReturnValueOnce(read.promise);
    const signIn = page.start();
    page.event("login_requested");
    page.event("login_ended", "pending");
    read.resolve(FORM);
    await read.promise;
    await Promise.resolve();
    expect(signIn.view()).toBeNull();
    page.send.mockResolvedValueOnce(FORM);
    page.event("login_requested");
    await vi.waitFor(() => expect(signIn.view()).not.toBeNull());
    page.event("login_ended", "pending");
    expect(signIn.view()).toBeNull();
  });

  it("reads again after a reconnect, and forgets the request of another session", async () => {
    const page = mount();
    page.send.mockResolvedValue(FORM);
    const signIn = page.start();
    await vi.waitFor(() => expect(signIn.view()).not.toBeNull());
    page.publish({ client: null, phase: "reconnecting", hello: null });
    TestBed.tick();
    expect(signIn.view()).toBeNull();
    page.publish({ client: gatewayClient(page.send), phase: "connected", hello: gatewayHello() });
    TestBed.tick();
    await vi.waitFor(() => expect(signIn.view()?.id).toBe("pending"));
    expect(page.send).toHaveBeenCalledTimes(2);

    page.send.mockResolvedValue({ login: null });
    page.props.update((props) => ({ ...props, sessionKey: "agent:main:other" }));
    TestBed.tick();
    expect(signIn.view()).toBeNull();
    page.props.update((props) => ({ ...props, sessionKey: undefined }));
    TestBed.tick();
    expect(page.listeners.size).toBe(0);
    page.page.destroy();
  });
});
