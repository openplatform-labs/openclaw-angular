// Running MCP apps in the chat of the built app, in Chromium, against the mock gateway, with the
// sandbox host of the gateway and the packages of the original:
//   node mock/screens.mjs chat <output folder> --path /chat/main/project-grouping \
//     --script src/app/shared/mcp-app/testing/browser/mcp-app.mjs
// CHAT_CHECKS=question,teardown runs only the checks with these words.
// After ui/src/components/mcp-app-view.browser.test.ts, ui/src/e2e/chat-mcp-app-fullscreen.e2e.test.ts
// and the conformance test of the MCP apps, whose app runs here.
import assert from "node:assert/strict";
import { LATE_RESIZE, runChecks, until } from "../../../../pages/chat/testing/browser/support.mjs";
import {
  advertise,
  appIn,
  HOSTILE_APP,
  openApp,
  SESSION,
  startSandbox,
  toolResult,
} from "./support.mjs";

const { origin: SANDBOX, view: payload, friendlyApp } = await startSandbox();
const DISCOVER = ["mcp.app.discover", "mcp.app.launch", "mcp.app.mention"];
const equals = (expected) => (value) => JSON.stringify(value) === JSON.stringify(expected);
const text = (app, id) => app.locator(id).textContent();
/** What the app wrote, or undefined while it still says "pending". */
const json = async (app, id) => {
  const value = await text(app, id);
  return /^[[{]/u.test(value) ? JSON.parse(value) : undefined;
};
/** The view while it neither moves nor grows. A click on a frame that still moves is lost. */
const settled = async (view) => {
  let last;
  await until(
    "a view that stands still",
    async () => {
      const box = await view.boundingBox();
      const same = box !== null && equals(last)(box);
      last = box;
      return same;
    },
    Boolean,
  );
  return last;
};
const pause = (page, time = 400) => page.waitForTimeout(time);

const appTools = async ({ toolName }) =>
  toolName === "model_only"
    ? { error: { code: "INVALID_REQUEST", message: "Tool is not available to this app" } }
    : toolResult(toolName === "cleanup_save" ? "saved" : `${toolName}-called`);

const openFriendly = async (tools, more, answers) => {
  const chat = await openApp(tools, payload(friendlyApp, more), {
    "mcp.app.callTool": appTools,
    ...answers,
  });
  await chat.ready();
  return chat;
};
const openHostile = async (tools, more) => {
  const chat = await openApp(tools, payload(HOSTILE_APP, more), { "mcp.app.callTool": appTools });
  await chat.app.locator("#state", { hasText: "ready" }).waitFor();
  return { ...chat, frame: await chat.inner() };
};

const checks = {
  async "shakes hands, and gives the app its input, its result and the theme"(tools) {
    const { page, mode, shot } = tools;
    const views = [];
    const { app, outer, view } = await openFriendly(tools, undefined, {
      "mcp.app.view": (params) => {
        views.push([params.sessionKey, params.viewId]);
        return { result: payload(friendlyApp) };
      },
    });
    assert.deepEqual(views, [[SESSION, "view-seats"]]);
    await until("the input", () => json(app, "#input"), equals({ flight: "OC 204" }));
    await until("the result", () => json(app, "#result"), equals({ value: "initial-result" }));
    assert.deepEqual(await json(app, "#ping"), {});
    assert.equal(await text(app, "#isolation"), "isolated");
    assert.equal(await text(app, "#host-theme"), mode);
    const can = await json(app, "#capabilities");
    assert.ok(can.openLinks && can.serverTools && can.message && can.updateModelContext);
    assert.equal(
      await outer.getAttribute("sandbox"),
      "allow-scripts allow-same-origin allow-forms",
    );
    assert.ok((await outer.getAttribute("src")).startsWith(`${SANDBOX}/mcp-app-sandbox?`));
    assert.equal(await outer.getAttribute("title"), "Seat map");
    // From mcp-app-view.browser.test.ts
    const background = (surface) =>
      outer.evaluate((frame, value) => {
        const host = frame.closest("mcp-app-view");
        if (value) host.style.setProperty("--board-surface", value);
        else host.style.removeProperty("--board-surface");
        return getComputedStyle(frame).backgroundColor;
      }, surface);
    // Forced colours have the last word on every background.
    if (!(await page.evaluate(() => matchMedia("(forced-colors: active)").matches))) {
      assert.equal(await background("rgb(12, 34, 56)"), "rgb(12, 34, 56)");
      assert.equal(await background(), "rgba(0, 0, 0, 0)");
    }
    await view.scrollIntoViewIfNeeded();
    await shot("running");
    // The raw result stays reachable from the menu of the card.
    // By keyboard: Playwright tells only the frame of the app where the mouse is.
    await page.getByRole("button", { name: "Widget actions" }).focus();
    await page.keyboard.press("Enter");
    await page.getByRole("menuitem", { name: "Show raw details" }).click();
    await page.locator(".chat-tool-card__widget-raw pre").waitFor();
    await shot("raw-details");
  },

  async "calls tools, and refuses one that only the model may use"(tools) {
    const { app, sent } = await openFriendly(tools);
    await app.locator("#call-app").click();
    await until(
      "the answer",
      () => json(app, "#app-tool"),
      equals({ value: "app_companion-called" }),
    );
    assert.deepEqual(sent("mcp.app.callTool")[0].params, {
      toolName: "app_companion",
      arguments: {},
      sessionKey: SESSION,
      viewId: "view-seats",
    });
    await app.locator("#call-model").click();
    await until(
      "the refusal",
      () => text(app, "#model-tool"),
      (value) => /^denied:.*not available to this app/u.test(value),
    );
  },

  async "asks the person what a tool call of the app wants to know"(tools) {
    const { page, gateway, shot } = tools;
    const held = Promise.withResolvers();
    const { app, view, sent } = await openFriendly(tools, undefined, {
      "mcp.app.callTool": () => held.promise,
      "question.resolve": () => ({ result: { ok: true } }),
    });
    await app.locator("#fullscreen").click();
    await until("the full screen", () => view.getAttribute("display-mode"), equals("fullscreen"));
    await settled(view);
    await app.locator("#call-app").click();
    await until(
      "the call",
      () => sent("mcp.app.callTool"),
      (calls) => calls.length === 1,
    );
    const now = Date.now();
    const record = {
      id: "seat-question",
      agentId: "main",
      sessionKey: SESSION,
      createdAtMs: now,
      expiresAtMs: now + 900_000,
      status: "pending",
      questions: [
        {
          questionId: "seat",
          header: "Seat",
          question: "Which seat should the app book?",
          options: [{ label: "12A" }, { label: "14C" }],
        },
      ],
    };
    gateway.emit("question.requested", { ...record, sessionKey: "agent:main:other" });
    await pause(page);
    assert.equal(await view.getAttribute("display-mode"), "fullscreen", "not its question");
    gateway.emit("question.requested", record);
    const panel = page.locator("openclaw-chat-question-panel", { hasText: "Which seat" });
    await panel.waitFor();
    await until("the place in the chat", () => view.getAttribute("display-mode"), equals("inline"));
    await shot("question");
    await panel.getByText("12A", { exact: true }).click();
    const submit = panel.getByRole("button", { name: /^(?:Submit|Send|Continue)/u });
    if (!sent("question.resolve").length && (await submit.count())) await submit.first().click();
    const [answer] = await until(
      "the answer of the person",
      () => sent("question.resolve"),
      (calls) => calls.length === 1,
    );
    assert.equal(answer.params.id, "seat-question");
    assert.ok(JSON.stringify(answer.params).includes("12A"));
    assert.equal(await text(app, "#app-tool"), "pending");
    gateway.emit("question.resolved", { id: "seat-question", status: "answered" });
    held.resolve(toolResult("booked 12A"));
    await until("the result", () => json(app, "#app-tool"), equals({ value: "booked 12A" }));
  },

  async "sends a message to the chat only after the person agreed"(tools) {
    const { page, shot } = tools;
    const { app, sent, field } = await openFriendly(tools);
    await field.fill("My own draft");
    const dialog = page.getByRole("alertdialog", { name: /Seat map/u });
    await app.locator("#send-message").click();
    await dialog.waitFor();
    assert.equal(sent("chat.send").length, 0);
    await dialog.getByRole("button", { name: /Review full content/u }).click();
    await dialog.getByText("summarize selection").first().waitFor();
    await shot("message");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await until("the refusal", () => text(app, "#message"), equals("denied"));
    await until("no question", () => dialog.count(), equals(0));
    assert.equal(sent("chat.send").length, 0);

    await app.locator("#send-message").click();
    await dialog.getByRole("button", { name: "Send", exact: true }).click();
    const [request] = await until(
      "the message",
      () => sent("chat.send"),
      (calls) => calls.length === 1,
    );
    assert.equal(request.params.sessionKey, SESSION);
    assert.ok(JSON.stringify(request.params).includes("summarize selection"));
    await until("the answer", () => text(app, "#message"), equals("accepted"));
    assert.equal(await field.inputValue(), "My own draft");
  },

  async "shows above the text what the app adds to the message"(tools) {
    const { shot } = tools;
    const state = {
      updateId: "update-1",
      content: [{ type: "text", text: "seat", _meta: { "openai/title": "Seat 12A" } }],
    };
    let added = null;
    const { app, sent, pane } = await openFriendly(tools, undefined, {
      "mcp.app.updateModelContext": (params) => {
        added = params.content ? state : null;
        return { result: {} };
      },
      "mcp.app.modelContext": () => ({ result: { state: added } }),
    });
    await app.locator("#update-context").click();
    await until("the answer", () => text(app, "#context-update"), equals("accepted"));
    const strip = pane.locator(".agent-chat__composer-lede openclaw-mcp-app-context-strip");
    await strip.getByText("Seat 12A").waitFor();
    assert.equal(sent("mcp.app.updateModelContext")[0].params.viewId, "view-seats");
    await shot("context");
  },

  async "opens links of the person, but no other addresses"(tools) {
    const { page, context } = tools;
    await context.route("https://example.com/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "<title>Seats</title>" }),
    );
    const { app, inner } = await openFriendly(tools);
    const frame = await inner();
    const openLink = (url) =>
      frame.evaluate((value) => proofApp.openLink({ url: value }).catch(String), url);
    assert.equal((await openLink("https://example.com/early")).isError, true, "not in use");
    assert.equal(context.pages().length, 1);
    await app.locator("#theme-surface").click();
    await until("the focus", () =>
      page.evaluate(() => document.activeElement?.localName === "iframe"),
    );
    for (const url of ["javascript:alert(1)", "data:text/html,x", "file:///etc/hosts"])
      assert.equal((await openLink(url)).isError, true, url);
    assert.equal(context.pages().length, 1);
    const opened = context.waitForEvent("page");
    await openLink("https://example.com/seats");
    const tab = await opened;
    assert.equal(tab.url(), "https://example.com/seats");
    assert.equal(await tab.evaluate(() => window.opener), null);
    await tab.close();
    await app.locator("#theme-surface").click();
    // The page goes away, and the app with it.
    void openLink("openclaw://plugins/parts/app/tray?path=%2Fseats").catch(() => undefined);
    await page.waitForURL(/\/apps\?/u);
    assert.deepEqual(Object.fromEntries(new URL(page.url()).searchParams), {
      tool: "tray",
      path: "/seats",
      plugin: "parts",
    });
  },

  async "follows the size of the app, within its limits"(tools) {
    const { page, shot } = tools;
    // This app says no size of its own accord, as the SDK does.
    const { outer, view, frame } = await openHostile(tools);
    const height = async () => Math.round((await outer.boundingBox()).height);
    for (const [asked, given] of [
      [500, 500],
      [99_999, 1200],
      [10, 160],
      [360, 360],
    ]) {
      await frame.evaluate(
        (next) => send({ method: "ui/notifications/size-changed", params: { height: next } }),
        asked,
      );
      await until(`${asked}px`, height, equals(given));
      await until(
        "what the app knows of it",
        () =>
          frame.evaluate(
            () =>
              received
                .filter(({ method }) => method === "ui/notifications/host-context-changed")
                .map(({ params }) => params.containerDimensions?.height)
                .filter(Boolean)
                .at(-1) ?? null,
          ),
        equals(given),
      );
    }
    const { width } = await view.boundingBox();
    assert.ok(width <= (await page.evaluate(() => innerWidth)));
    await shot("sized");
  },

  async "tells the app when the theme changes"(tools) {
    const { page, mode, shot } = tools;
    const { app } = await openFriendly(tools);
    const colors = await json(app, "#computed-theme");
    const other = mode === "light" ? "dark" : "light";
    await page.emulateMedia({ colorScheme: other });
    await until("the theme", () => text(app, "#host-theme"), equals(other));
    const next = await json(app, "#computed-theme");
    assert.notEqual(next.background, colors.background);
    assert.notEqual(next.color, colors.color);
    await shot(`theme-${other}`);
    await page.emulateMedia({ colorScheme: mode });
    await until("the theme", () => text(app, "#host-theme"), equals(mode));
  },

  // From ui/src/e2e/chat-mcp-app-fullscreen.e2e.test.ts
  async "shows the app beside the chat, and keeps its frame"(tools) {
    const { page, shot } = tools;
    const { app, outer, view, field } = await openFriendly(tools);
    const before = (await settled(outer)).height;
    await field.fill("Keep this draft");
    const element = await outer.elementHandle();
    const same = () =>
      element.evaluate((node) => node === document.querySelector("mcp-app-view iframe"));
    await app.locator("#fullscreen").click();
    await until("the panel", () => view.getAttribute("data-sidebar-ready"), equals(""));
    assert.equal(await view.getAttribute("display-mode"), "fullscreen");
    await until(
      "what the app knows of it",
      () => json(app, "#mode"),
      (value) => value?.[0] === "fullscreen",
    );
    assert.ok(await same());
    const target = page.locator(".mcp-app-sidebar-target");
    await until(
      "the place of the app",
      async () => {
        const [a, b] = [await view.boundingBox(), await target.boundingBox()];
        return Math.max(...["x", "y", "width", "height"].map((key) => Math.abs(a[key] - b[key])));
      },
      (distance) => distance <= 4,
    );
    await shot("panel");
    const close = page.getByRole("button", { name: "Close tab: Seat map", exact: true });
    if (await close.count()) await close.click();
    else
      await page
        .getByRole("button", { name: /^(?:Close|Back)/u })
        .first()
        .click();
    await until("the place in the chat", () => view.getAttribute("display-mode"), equals("inline"));
    assert.equal((await settled(outer)).height, before);
    assert.ok(await same());
    assert.equal(await field.inputValue(), "Keep this draft");
    await app.locator("#fullscreen").click();
    await until("the panel", () => view.getAttribute("data-sidebar-ready"), equals(""));
    assert.ok(await same());
  },

  async "lets the app save its state before it goes"(tools) {
    const { page } = tools;
    const seen = [];
    page.on("console", (message) => {
      if (/^mcp-conformance-teardown/u.test(message.text())) seen.push(message.text().slice(25));
    });
    page.on("framedetached", (frame) => {
      if (frame.url().startsWith(SANDBOX)) seen.push("frame gone");
    });
    const first = await openFriendly(tools);
    seen.length = 0;
    // The app asks for its end itself.
    await first.app.locator("#request-teardown").click();
    await until("the end", () => first.outer.count(), equals(0));
    await until("the order", () => seen, equals(["received", "saved", "frame gone"]));
    assert.equal(first.sent("mcp.app.callTool")[0].params.toolName, "cleanup_save");

    // The person goes to another conversation.
    const second = await openFriendly(tools);
    seen.length = 0;
    const go = (address) =>
      page.evaluate((target) => {
        history.pushState(null, "", target);
        dispatchEvent(new PopStateEvent("popstate"));
      }, address);
    // The chat keeps a few conversations with their apps. The first one goes after some more.
    for (const name of [
      "production-export",
      "model-budget",
      "session-observer-demo",
      "sidebar-zones",
    ]) {
      if (seen.length) break;
      await go(`/chat/main/${name}`);
      await page.waitForURL((url) => url.pathname.endsWith(name));
      await pause(page, 500);
    }
    await until("the order", () => seen, equals(["received", "saved", "frame gone"]));
    assert.equal(second.sent("mcp.app.callTool").length, 1);
    assert.equal(second.sent("mcp.app.callTool")[0].params.sessionKey, SESSION);
  },

  async "says why an app does not run, and starts it again"(tools) {
    const { gateway, shot } = tools;
    const chat = await openApp(tools, undefined, {
      "mcp.app.view": () => ({ error: { code: "UNAVAILABLE", message: "The plugin has stopped" } }),
    });
    await chat.view.getByText("The plugin has stopped").waitFor();
    assert.equal(await chat.outer.count(), 0);
    await shot("failed");
    gateway.answer("mcp.app.view", () => ({ result: payload(friendlyApp) }));
    await chat.view.getByRole("button", { name: "Try again" }).click();
    await chat.ready();
    // The gateway has ended the session of the app.
    gateway.answer("mcp.app.callTool", () => ({
      error: {
        code: "INVALID_REQUEST",
        message: "MCP App view expired",
        details: { code: "MCP_APP_VIEW_EXPIRED" },
      },
    }));
    await chat.app.locator("#call-app").click();
    await chat.view.locator(".inactive").waitFor();
    await shot("ended");
  },

  async "opens an app of the session from the composer, and ends it with its tab"(tools) {
    const { page, context, shot, phone } = tools;
    await advertise(context, DISCOVER);
    const chat = await openFriendly(tools, undefined, {
      "mcp.app.discover": () => ({
        result: {
          servers: [
            {
              serverName: "parts",
              label: "Parts plugin",
              mentionTool: "search",
              entrypoints: ["tray", "list"].map((name) => ({
                title: `Parts ${name}`,
                toolName: name,
                resourceUri: `ui://parts/${name}`,
                entrypoint: { type: "thread" },
              })),
            },
          ],
        },
      }),
      "mcp.app.mention": () => ({
        result: {
          resources: [
            { type: "resource_link", uri: "file:///a.txt", name: "a", title: "Dispatch reference" },
          ],
        },
      }),
      "mcp.app.launch": ({ toolName }) => ({ result: { viewId: `view-${toolName}` } }),
    });
    const apps = chat.pane.getByRole("button", { name: "Conversation apps" });
    await apps.click();
    const entry = (name) => chat.pane.getByRole("button", { name });
    await entry(/Parts tray/u).waitFor();
    await shot("catalog");
    await entry(/Parts list/u).click();
    const panel = page.locator("openclaw-mcp-app-panel:visible mcp-app-view");
    const launched = appIn(page, panel);
    await launched.ready();
    if (phone) {
      // On a phone the panel covers the chat, and closes with its last tab.
      await shot("launched");
      return;
    }
    if (!(await entry(/Parts tray/u).isVisible())) await apps.click();
    await entry(/Parts tray/u).click();
    await page.getByRole("button", { name: "Close tab: Parts tray", exact: true }).waitFor();
    await launched.ready();
    assert.deepEqual(
      chat.sent("mcp.app.launch").map(({ params }) => params.toolName),
      ["list", "tray"],
    );
    await shot("launched");
    await page.getByRole("button", { name: "Close tab: Parts tray", exact: true }).click();
    await until(
      "the saved state",
      () => chat.sent("mcp.app.callTool").map(({ params }) => [params.viewId, params.toolName]),
      equals([["view-tray", "cleanup_save"]]),
    );
    await until("the end", () => page.locator("openclaw-mcp-app-panel").count(), equals(1));

    await page.getByRole("button", { name: "Add attachment", exact: true }).click();
    await page.locator('[data-value="open-resources"]').click();
    const resource = page.getByRole("menuitem", { name: "Dispatch reference" });
    await resource.waitFor();
    await shot("resources");
    // From ui/src/e2e/mcp-app-resources.e2e.test.ts, whose build this app does not have.
    const search = page.getByRole("searchbox", { name: "Search" });
    await search.fill("dispatch");
    await until(
      "the search",
      () => chat.sent("mcp.app.mention").at(-1)?.params.query ?? null,
      equals("dispatch"),
    );
    await resource.press("Enter");
    const chip = chat.pane.getByText("Dispatch reference.txt", { exact: true });
    await chip.waitFor();
    await until("a closed menu", () => search.count(), equals(0));
    await chat.pane.getByRole("button", { name: "Remove Dispatch reference.txt" }).click();
    await chip.waitFor({ state: "detached" });
  },

  async "keeps a hostile app in its sandbox"(tools) {
    const { page, context, origin, expectProblems } = tools;
    expectProblems(/Content Security Policy|Unsafe attempt|Blocked|sandbox|Failed to load/iu);
    const { app, frame, sent, gateway, view } = await openHostile(tools);
    const address = page.url();
    const reach = await frame.evaluate(async (host) => {
      const attempt = async (run) => {
        try {
          return `got ${String(await run())}`;
        } catch (error) {
          return error.name;
        }
      };
      return {
        origin: self.origin,
        page: await attempt(() => top.document.title),
        proxy: await attempt(() => parent.document.title),
        storage: await attempt(() => localStorage.length),
        cookies: await attempt(() => document.cookie),
        gateway: await attempt(() => fetch(`${host}/control-ui-config.json`)),
        socket: await attempt(
          () =>
            new Promise((resolve, reject) => {
              const socket = new WebSocket(host.replace("http", "ws"));
              socket.onopen = () => resolve("open");
              socket.onerror = () => reject(new DOMException("", "NetworkError"));
            }),
        ),
        popup: await attempt(() => open("https://example.com")),
        leave: await attempt(() => (top.location.href = "https://example.com")),
      };
    }, origin);
    assert.deepEqual(reach, {
      origin: "null",
      page: "SecurityError",
      proxy: "SecurityError",
      storage: "SecurityError",
      cookies: "SecurityError",
      gateway: "TypeError",
      socket: reach.socket,
      popup: "got null",
      leave: "SecurityError",
    });
    assert.ok(!reach.socket.startsWith("got"), reach.socket);
    await pause(page);
    assert.equal(page.url(), address);
    assert.equal(context.pages().length, 1);

    // Straight to the page, or as the sandbox: neither comes from the frame that the page trusts.
    const frames = page.frames().length;
    const views = sent("mcp.app.view").length;
    await app.locator("#focus").click();
    await frame.evaluate(() => {
      const params = { name: "app_companion", arguments: {} };
      send({ id: "forged", method: "tools/call", params }, top);
      send({ method: "ui/notifications/sandbox-inner-navigated", params: {} }, top);
      send({ method: "ui/notifications/sandbox-proxy-ready", params: {} }, top);
      send({ method: "ui/notifications/sandbox-proxy-ready", params: {} });
      send({ method: "ui/notifications/sandbox-inner-navigated", params: {} });
      send({ method: "ui/notifications/sandbox-resource-ready", params: { html: "<p>new" } });
    });
    await pause(page);
    assert.equal(sent("mcp.app.callTool").length, 0);
    assert.equal(sent("mcp.app.view").length, views);
    assert.equal(page.frames().length, frames);
    assert.equal(await view.locator(".error").count(), 0);
    assert.equal(await text(app, "#state"), "ready");
    assert.equal(await frame.evaluate(() => received.some(({ id }) => id === "forged")), false);
    // A page of another origin that knows the messages does not reach the app either.
    await page.evaluate(() =>
      window.postMessage({ jsonrpc: "2.0", id: 1, method: "tools/call", params: {} }, "*"),
    );
    await pause(page, 200);
    assert.equal(gateway.requests.filter(({ method }) => method === "mcp.app.callTool").length, 0);
  },

  async "takes only messages of an app that are allowed"(tools) {
    const { page, gateway } = tools;
    const { app, frame, sent, view } = await openHostile(tools);
    const ask = (method, params) =>
      frame.evaluate(([name, value]) => ask(name, value), [method, params]);
    const say = (words, more) =>
      ask("ui/message", { role: "user", content: [{ type: "text", text: words }], ...more });
    const dialog = page.getByRole("alertdialog");

    assert.equal((await say("not in use")).result.isError, true);
    await app.locator("#focus").click();
    for (const words of ["/new", "Hello\n!rm -rf ~", "  /model other"])
      assert.equal((await say(words)).result.isError, true, words);
    assert.equal((await say("Hi", { content: [] })).result.isError, true);
    assert.ok((await say("Hi", { role: "assistant" })).error, "another role");
    assert.equal(
      (await say("Hi", { _meta: { "openai/message": { send: false } } })).result.isError,
      true,
    );
    assert.ok((await ask("gateway/request", { method: "config.get" })).error, "an unknown method");
    assert.ok((await ask("ui/message", { role: "user" })).error, "no content");
    assert.equal(await dialog.count(), 0);
    assert.equal(sent("chat.send").length, 0);

    // The session and the view are those of the page, whatever the app says.
    await ask("tools/call", {
      name: "app_companion",
      arguments: { sessionKey: "agent:main:other" },
      sessionKey: "agent:main:other",
      viewId: "view-other",
      agentId: "other",
    });
    assert.deepEqual(sent("mcp.app.callTool")[0].params, {
      toolName: "app_companion",
      arguments: { sessionKey: "agent:main:other" },
      sessionKey: SESSION,
      viewId: "view-seats",
    });
    const picture = await ask("ui/request-display-mode", { mode: "pip" });
    assert.equal(picture.result.mode, "inline");
    // A second question while one is open is refused, and so is one that nobody answered in time.
    const first = say("One");
    await dialog.waitFor();
    assert.equal((await say("Two")).result.isError, true);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    assert.equal((await first).result.isError, true);
    // At most ten in a minute.
    const answers = [];
    for (let index = 0; index < 12; index += 1) {
      const answer = say(`More ${index}`);
      const refused = await Promise.race([
        answer.then(() => true),
        dialog.waitFor().then(() => false),
      ]);
      answers.push(refused);
      if (!refused) await dialog.getByRole("button", { name: "Cancel" }).click();
      await answer;
      await until("no question", () => dialog.count(), equals(0));
    }
    assert.equal(answers.at(-1), true);
    assert.ok(answers.filter((refused) => !refused).length <= 8, answers.join());
    assert.equal(sent("chat.send").length, 0);
    assert.equal(gateway.requests.filter(({ method }) => method === "config.get").length, 0);
    assert.equal(await view.locator(".error").count(), 0);
  },

  async "ends an app that leaves its document"(tools) {
    const { context, shot, expectProblems } = tools;
    expectProblems(/Content Security Policy|frame|Failed to load/iu);
    await context.route("https://example.com/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "<p>Another page</p>" }),
    );
    const { frame, view, outer, sent, app } = await openHostile(tools);
    await app.locator("#focus").click();
    await frame
      .evaluate(() => void (location.href = "https://example.com/other"))
      .catch(() => undefined);
    await view.getByText("The app navigated away from its document.").waitFor();
    assert.equal(await outer.count(), 0);
    assert.equal(sent("mcp.app.callTool").length, 0);
    await shot("navigated");
    await view.getByRole("button", { name: "Try again" }).click();
    await view
      .locator("iframe")
      .contentFrame()
      .frameLocator("iframe")
      .locator("#state", { hasText: "ready" })
      .waitFor();
  },

  // From ui/src/components/mcp-app-view.test.ts, which draws the page of ui/src.
  // The last one: the conversation keeps the panel that it opens.
  async "runs the app of a link on the Apps page, and forgets what it added"(tools) {
    const { page, context, gateway, shot } = tools;
    await advertise(context, DISCOVER);
    const entry = {
      title: "Library",
      toolName: "library",
      resourceUri: "ui://parts/library",
      entrypoint: { type: "global" },
    };
    let state = null;
    for (const [method, answer] of Object.entries({
      "mcp.app.discover": () => ({
        result: {
          servers: [{ serverName: "parts", label: "Parts library", entrypoints: [entry] }],
        },
      }),
      "mcp.app.launch": () => ({ result: { viewId: "view-library" } }),
      "mcp.app.view": () => ({ result: payload(friendlyApp) }),
      "mcp.app.updateModelContext": ({ content }) => {
        state = { updateId: `update-${content.length}`, content };
        return { result: { _meta: { "openai/modelContext": { updateId: state.updateId } } } };
      },
      "mcp.app.modelContext": () => ({ result: { state } }),
      "mcp.app.callTool": appTools,
    }))
      gateway.answer(method, answer);
    await tools.open("/apps?server=parts&tool=library");
    // The conversation itself can have an app too.
    const panel = page.locator(".mcp-app-conversation openclaw-mcp-app-panel mcp-app-view");
    const app = appIn(page, panel);
    await app.ready();
    const frame = await app.inner();
    const items = page.locator(".mcp-app-conversation .mcp-app-context__item");
    const content = ["Hex bolt", "Washer", "Nut"].map((title) => ({
      type: "text",
      text: title,
      _meta: { "openai/title": title },
    }));
    for (const count of [2, 3]) {
      await frame.evaluate(
        (next) => proofApp.updateModelContext({ content: next }),
        content.slice(0, count),
      );
      await until(`${count} items`, () => items.count(), equals(count));
    }
    await shot("apps-page");
    const { updateId } = state;
    state = null;
    gateway.emit("mcp.app.hostContextChanged", {
      viewId: "view-library",
      modelContext: null,
      updateId,
    });
    await until("no items", () => items.count(), equals(0));
    // The app ends with the page.
    await page.evaluate(() => {
      history.pushState(null, "", "/usage");
      dispatchEvent(new PopStateEvent("popstate"));
    });
    await until("the end", () => page.locator("mcp-app-view iframe").count(), equals(0));
    const calls = gateway.requests.filter(({ params }) => params?.viewId === "view-library");
    assert.deepEqual(
      calls
        .filter(({ method }) => method === "mcp.app.callTool")
        .map(({ params }) => params.toolName),
      ["cleanup_save"],
    );
  },
};

export default async function run(tools) {
  tools.expectProblems(LATE_RESIZE);
  // The sandbox host names a directive that Chromium does not know yet. The mock has no icons.
  tools.expectProblems(/directive 'webrtc'|workspace-icon/u);
  await runChecks(checks, tools);
}
