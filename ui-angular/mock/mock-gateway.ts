import type { IncomingMessage, ServerResponse } from "node:http";
import { BOARD_WIDGET_KINDS } from "./answers/boards.ts";
import { seedConfig } from "./answers/config.ts";
import { createAnswers, ORIGINAL_METHODS } from "./answers/index.ts";
import type { World } from "./answers/kit.ts";
import { LOGBOOK_TAB } from "./answers/logbook.ts";
import { serveAnswerPages } from "./answers/pages.ts";
import { createGatewayRealm } from "./gateway-realm.ts";
import { createInnerClient, installAnswers } from "./install-answers.ts";
import { defaultPort, loadScenarioModule, type Middleware } from "./scenario-bundle.ts";

export const host = "127.0.0.1";
// These need the Solid build, a DOM canvas, or a second sandbox server.
const unsupportedFixtures = new Set(["backgrounds", "session-design", "workboard-states"]);

function createMiddlewares() {
  const handlers: Middleware[] = [];
  const use = (pathOrHandler: string | Middleware, handler?: Middleware): void => {
    if (typeof pathOrHandler === "function") {
      handlers.push(pathOrHandler);
    } else if (handler) {
      handlers.push((req, res, next) => {
        const { pathname } = new URL(req.url ?? "/", "http://mock.invalid");
        if (pathname === pathOrHandler || pathname.startsWith(`${pathOrHandler}/`)) {
          handler(req, res, next);
        } else {
          next();
        }
      });
    }
  };
  const handle = (req: IncomingMessage, res: ServerResponse, index = 0): void => {
    const handler = handlers[index];
    if (handler) {
      handler(req, res, (error) => {
        if (error) {
          console.error("[mock-gateway]", error);
          res.writeHead(500).end();
        } else {
          handle(req, res, index + 1);
        }
      });
      return;
    }
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "The mock gateway has no fixture for this route." }));
  };
  return { use, handle };
}

/** Under this name the prepared answer of a method stays available when an area answers it. */
const originalName = (method: string): string => `original/${method}`;

/** The mock without its server: the scenario of the original script and the answers of this folder. */
export async function createMockGateway(args: string[]) {
  const scenarios = await loadScenarioModule();
  const options = scenarios.parseArgs([`--port=${defaultPort}`, ...args]);
  const { fixture } = options;
  if (fixture && unsupportedFixtures.has(fixture)) {
    throw new Error(`Fixture "${fixture}" works only with "pnpm dev:ui:mock".`);
  }
  const origin = `http://${host}:${options.port}`;
  const scenario = await scenarios.createChatPickerScenario(fixture);
  if (options.operatorScopes) {
    scenario.operatorScopes = options.operatorScopes;
  }
  scenario.openclawIdEnabled ??= true;
  const scopes = scenario.operatorScopes;
  if (!scopes || scopes.some((scope) => /^operator\.(?:admin|write)$/u.test(scope))) {
    scenario.controlUiTabs = [...(scenario.controlUiTabs ?? []), LOGBOOK_TAB];
  }
  scenario.controlUiWidgetKinds ??= BOARD_WIDGET_KINDS;
  const prepared = (scenario.methodResponses ??= {});
  if (!fixture) seedConfig(prepared);
  // Then the original mock answers with the changed session, as the gateway does.
  prepared["sessions.patch"] = {};
  const world: World = {
    now: Date.now(),
    prepared,
    ask: (method, params) => ask(method, params),
    original: (method, params) => ask(originalName(method), params),
    set: (method, answer) => {
      realm.gateway.setMethodResponse(method, answer);
    },
  };
  const answers = createAnswers(world, origin, fixture);
  scenario.featureMethods = [
    ...new Set([...(scenario.featureMethods ?? []), ...ORIGINAL_METHODS, ...Object.keys(answers)]),
  ];
  for (const method of Object.keys(answers)) {
    if (method in prepared) prepared[originalName(method)] = prepared[method];
  }
  // Native plugin pages are Solid bundles, so the mock offers none.
  const plugin = await scenarios.createMockGatewayPlugin(
    { ...scenario, nativePlugins: [] },
    fixture,
  );
  const realm = createGatewayRealm(plugin.transformIndexHtml("<head></head>"), origin);
  const ask = createInnerClient(realm, origin.replace("http:", "ws:"));
  installAnswers(realm.gateway, answers);

  const middlewares = createMiddlewares();
  plugin.configureServer({ middlewares });
  if (fixture === "attachments") {
    scenarios.createChatAttachmentFixturePlugin().configureServer({ middlewares });
  }
  middlewares.use(serveAnswerPages);
  return {
    answers,
    ask,
    connect: realm.connect,
    handle: middlewares.handle,
    origin,
    port: options.port,
    sessionKey: scenario.sessionKey ?? "agent:main:main",
  };
}
