import { afterEach, expect, it, vi } from "vitest";
import { prepareJsdomForComposer } from "../../chat/composer/shell/testing/composer-page";
import { ONE_AGENT, openNewSessionPage } from "./view/testing/new-session-page";

prepareJsdomForComposer();
afterEach(() => vi.restoreAllMocks());

const RECENT = {
  key: "agent:main:dashboard:recent",
  sessionId: "recent-session",
  kind: "direct",
  label: "Recent research",
  updatedAt: 100,
  status: "done",
};

it("has the focus in the composer and keeps it while the address is read again", async () => {
  const page = await openNewSessionPage({}, "?agent=research");
  const input = page.textarea();
  await page.eventually(() => expect(document.activeElement).toBe(input));
  await page.type("Keep this unsent draft");
  await page.source()!.reload!();
  await page.settle();
  expect(page.textarea()).toBe(input);
  expect(input.value).toBe("Keep this unsent draft");
  expect(document.activeElement).toBe(input);
});

it("chooses the agent in the welcome, but not for a program of the address", async () => {
  const page = await openNewSessionPage();
  const selector = () => page.find(".agent-chat__welcome-name .agent-select");
  await page.eventually(() => expect(selector()).not.toBeNull());
  const initial = selector();
  await page.type("Keep this unsent draft");
  expect(selector()).toBe(initial);
  await page.go("?catalog=catalog-agent");
  await page.eventually(() => expect(selector()).toBeNull());
  expect(page.get(".agent-chat__welcome-identity-copy h2").classList).not.toContain("sr-only");
  expect(page.find(".new-session-page__incognito-rail")).toBeNull();
  await page.go("");
  await page.eventually(() => expect(selector()).not.toBeNull());
});

it("shows the only agent by its name", async () => {
  const page = await openNewSessionPage({ agents: ONE_AGENT });
  await page.eventually(() =>
    expect(page.get(".agent-chat__welcome").textContent).toContain("Assistant"),
  );
  expect(page.find(".agent-chat__welcome-name .agent-select")).toBeNull();
});

it("offers recent sessions until something is written, and opens one", async () => {
  const page = await openNewSessionPage({
    agents: ONE_AGENT,
    request: (method) =>
      method === "sessions.list"
        ? {
            sessions: [RECENT],
            count: 1,
            defaults: { modelProvider: "openai", model: "fixture" },
          }
        : undefined,
  });
  await page.context.sessions.refresh({ agentId: "main", force: true });
  await page.eventually(() =>
    expect(page.find(".agent-chat__recent-name")?.textContent.trim()).toBe("Recent research"),
  );
  const navigate = vi.spyOn(page.context, "navigate");
  page.get(".agent-chat__recent").click();
  await page.settle();
  expect(navigate).toHaveBeenCalledOnce();
  expect(JSON.stringify(navigate.mock.calls[0])).toContain("recent");
});

it("asks for a model first where there is none", async () => {
  const page = await openNewSessionPage({ agents: [{ id: "main", name: "Assistant" }] });
  await page.eventually(() =>
    expect(page.get("[role=alert]").textContent).toContain("No model set up"),
  );
  expect(page.find(".new-session-page__message")).toBeNull();
  const navigate = vi.spyOn(page.context, "navigate");
  page.get<HTMLButtonElement>("[role=alert] button").click();
  expect(navigate).toHaveBeenCalledOnce();
});

it("turns incognito on and off and says what that means", async () => {
  const page = await openNewSessionPage();
  const toggle = page.get<HTMLButtonElement>(".new-session-page__incognito-toggle");
  const notice = page.get("app-new-session-incognito-notice");
  expect(toggle.getAttribute("role")).toBe("switch");
  expect(toggle.getAttribute("aria-checked")).toBe("false");
  expect(notice.getAttribute("aria-hidden")).toBe("true");
  expect(toggle.disabled).toBe(false);
  toggle.click();
  await page.settle();
  expect(toggle.getAttribute("aria-checked")).toBe("true");
  expect(page.get(".new-session-page").classList).toContain("new-session-page--incognito");
  expect(notice.getAttribute("aria-hidden")).toBe("false");
  toggle.click();
  await page.settle();
  expect(page.get(".new-session-page").classList).not.toContain("new-session-page--incognito");
});

it("cannot start anything without the right to write, and says so", async () => {
  const page = await openNewSessionPage({ scopes: ["operator.read"] });
  await page.type("Not allowed");
  const toggle = page.get<HTMLButtonElement>(".new-session-page__incognito-toggle");
  expect(toggle.disabled).toBe(true);
  expect(toggle.getAttribute("aria-description")).toBeTruthy();
  const start = page.get<HTMLButtonElement>(".new-session-page__start-submit");
  expect(start.disabled).toBe(true);
  expect(start.getAttribute("aria-description")).toBeTruthy();
});

it("shows the message at once, and gives the draft back when the session was not created", async () => {
  const creation = Promise.withResolvers<unknown>();
  const page = await openNewSessionPage({
    agents: ONE_AGENT,
    request: (method) => (method === "sessions.create" ? creation.promise : undefined),
  });
  await page.type("Write a haiku");
  await page.eventually(() =>
    expect(page.get<HTMLButtonElement>(".new-session-page__start-submit").disabled).toBe(false),
  );
  page.get<HTMLButtonElement>(".new-session-page__start-submit").click();
  await page.eventually(() => {
    expect(page.request.mock.calls.map(([method]) => method)).toContain("sessions.create");
    expect(page.get(".chat-group.user").textContent).toContain("Write a haiku");
    expect(page.find(".new-session-page__message")).toBeNull();
    expect(page.get(".new-session-page__scroll").getAttribute("aria-busy")).toBe("true");
  });
  creation.reject(new Error("The model is not there"));
  await page.eventually(() => {
    expect(page.get("[role=alert]").textContent).toContain("The model is not there");
    expect(page.textarea().value).toBe("Write a haiku");
    expect(page.get(".new-session-page__scroll").getAttribute("aria-busy")).toBe("false");
  });
});

it("says why it cannot start without the Gateway, and keeps the text", async () => {
  const page = await openNewSessionPage({ agents: ONE_AGENT });
  await page.type("Later");
  page.context.publishGatewaySnapshot({
    ...page.context.gateway.snapshot,
    phase: "reconnecting",
  });
  await page.eventually(() =>
    expect(page.get<HTMLButtonElement>(".new-session-page__start-submit").disabled).toBe(true),
  );
  expect(page.get(".new-session-page__start-submit").getAttribute("aria-description")).toBeTruthy();
  expect(page.textarea().value).toBe("Later");
});

it("leaves nothing behind when it is left", async () => {
  const page = await openNewSessionPage();
  page.destroy();
  expect(
    document.querySelector("[popover]:not([hidden]) .new-session-page__picker-panel"),
  ).toBeNull();
  await page.settle();
});
