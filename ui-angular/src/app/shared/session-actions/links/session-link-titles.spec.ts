import { TestBed } from "@angular/core/testing";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { registerSessionTitleTarget } from "@ui/components/markdown-link-display.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createSessionsFixture,
  sessionRow,
  sessionsResult,
} from "../../../pages/sessions/state/testing/sessions-fixture";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { SessionLinkTitles } from "./session-link-titles";

const KEY = "agent:main:research";
const PREVIEW = "controlUi.sessionPreview";
const stops: (() => void)[] = [];

function anchor(sessionKey = KEY) {
  const target = document.body.appendChild(document.createElement("a"));
  target.className = "markdown-session-link";
  target.dataset["sessionKey"] = sessionKey;
  const label = target.appendChild(document.createElement("span"));
  label.className = "session-label";
  label.textContent = sessionKey;
  const stop = registerSessionTitleTarget(target, label);
  stops.push(() => {
    stop();
    target.remove();
  });
  return { target, stop };
}

function setup(preview: (key: unknown) => unknown = () => ({ title: "Research plan" })) {
  let rows: GatewaySessionRow[] = [];
  const fixture = createSessionsFixture({
    "sessions.list": () => sessionsResult(rows),
    [PREVIEW]: async ({ sessionKey }) => ({
      status: "ok",
      sessionKey,
      agentId: "main",
      ...(await (preview(sessionKey) as object)),
    }),
  });
  fixture.emit({ hello: gatewayHelloForMethods([PREVIEW, "sessions.list"]) });
  Object.assign(fixture.context.agents.state, {
    agentsList: { defaultId: "main", mainKey: "main", agents: [] },
  });
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_CONTEXT, useValue: fixture.context satisfies ApplicationContext },
    ],
  });
  stops.push(() => fixture.sessions.dispose());
  return {
    ...fixture,
    start: () => {
      const titles = TestBed.inject(SessionLinkTitles);
      TestBed.tick();
      return titles;
    },
    async list(...next: GatewaySessionRow[]) {
      rows = next;
      await fixture.sessions.refresh({ force: true });
      TestBed.tick();
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  stops.splice(0).forEach((stop) => stop());
});

describe("SessionLinkTitles", () => {
  it("shows the title in links that came before it and in later ones, with one request", async () => {
    const page = setup();
    const before = anchor();
    // The registrar arrives in a promise.
    await Promise.resolve();
    page.start();
    await vi.waitFor(() => expect(before.target.textContent).toBe("Research plan"));
    const after = anchor();
    await vi.waitFor(() => expect(after.target.textContent).toBe("Research plan"));
    expect(after.target.getAttribute("href")).toBe("/chat/main/research");
    expect(page.calls(PREVIEW)).toEqual([{ sessionKey: KEY }]);
  });

  it("takes titles from the session list and follows a rename", async () => {
    const page = setup();
    const titles = page.start();
    await page.list(sessionRow("research", { displayName: "From the list" }));
    const link = anchor();
    await vi.waitFor(() => expect(link.target.textContent).toBe("From the list"));
    expect(titles.readTitle(KEY, "")).toBe("From the list");
    await page.list(sessionRow("research", { displayName: "Renamed" }));
    await vi.waitFor(() => expect(link.target.textContent).toBe("Renamed"));
    expect(titles.readTitle(KEY, "")).toBe("Renamed");
    expect(page.calls(PREVIEW)).toEqual([]);
  });

  it("drops an answer of the previous client and asks the new one", async () => {
    const reply = Promise.withResolvers<object>();
    const page = setup(() => reply.promise);
    page.start();
    const link = anchor();
    await vi.waitFor(() => expect(page.calls(PREVIEW)).toHaveLength(1));
    const request = async (method: string) =>
      method === PREVIEW
        ? { status: "ok", sessionKey: KEY, agentId: "main", title: "Current gateway" }
        : sessionsResult([]);
    page.emit({ client: { request } as never });
    await vi.waitFor(() => expect(link.target.textContent).toBe("Current gateway"));
    reply.resolve({ title: "Previous gateway" });
    await reply.promise;
    await Promise.resolve();
    expect(link.target.textContent).toBe("Current gateway");
  });

  it("does not write a title into a link that is gone or after it was destroyed", async () => {
    const reply = Promise.withResolvers<object>();
    const page = setup(() => reply.promise);
    page.start();
    const removed = anchor("agent:main:removed");
    const kept = anchor("agent:main:kept");
    await vi.waitFor(() => expect(page.calls(PREVIEW)).toHaveLength(2));
    removed.stop();
    TestBed.resetTestingModule();
    reply.resolve({ title: "Too late" });
    await reply.promise;
    await new Promise((resolve) => setTimeout(resolve));
    expect(removed.target.textContent).toBe("agent:main:removed");
    expect(kept.target.textContent).toBe("agent:main:kept");
  });

  it("asks again for a failed title when somebody points at the link", async () => {
    let answer: () => Promise<object> = () => Promise.reject(new Error("Unavailable"));
    const page = setup(() => answer());
    page.start();
    const link = anchor();
    await vi.waitFor(() => expect(page.calls(PREVIEW)).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve));
    answer = async () => ({ title: "Research" });
    // A failure counts for half a minute.
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 31_000);
    await TestBed.inject(SessionLinkTitles).decorate(link.target);
    expect(link.target.textContent).toBe("Research");
  });
});
