import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import type {
  BoardOp,
  BoardSnapshot,
  BoardWidget,
  BoardWidgetPutParams,
} from "../../generated/repo/packages/gateway-protocol/src/schema/board.d.ts";
import type { BoardReport } from "../../generated/repo/src/boards/board-report.d.ts";
import { bundleSource } from "../source-bundle.ts";
import {
  type Answers,
  digest,
  type Emit,
  isRecord,
  MINUTE,
  optionalText,
  type Params,
  Refusal,
  strings,
  text,
  type World,
} from "./kit.ts";

/** The session that has a board. All others have none, until somebody adds a widget. */
export const BOARD_SESSION = "agent:main:main";

/** The kinds of widgets that the app draws itself. The gateway names them when a client connects. */
export const BOARD_WIDGET_KINDS = [
  { pluginId: "session", kind: "session:progress", label: "Session progress" },
  { pluginId: "session", kind: "session:report", label: "Report" },
  { pluginId: "session", kind: "session:website", label: "Website" },
  { pluginId: "browser", kind: "browser:dashboard", label: "Browser" },
];

/** The app asks for a new ticket before the old one ends. */
const TICKET_TTL = 20 * MINUTE;

type Content =
  | { kind: "html"; html: string }
  | { kind: "plugin"; pluginKind: string; props?: Record<string, unknown> }
  | { kind: "mcp-app"; descriptor: Record<string, string>; interactive: boolean };
type Put = Omit<BoardWidgetPutParams, "content"> & { content: Content };

/** The parts of the gateway that decide what a board looks like, and in what a widget runs. */
type Parts = {
  applyBoardOps: typeof import("../../generated/repo/src/boards/board-layout.d.ts").applyBoardOps;
  createBoardWidgetPutSnapshot(
    prior: BoardSnapshot,
    params: Put,
    context: { grantScopeMatches: boolean; instanceId: string },
  ): BoardSnapshot;
  createBoardGrantSnapshot(
    current: BoardSnapshot,
    name: string,
    decision: "granted" | "rejected",
    revision: number,
    instanceId?: string,
  ): BoardSnapshot;
  buildWidgetDocument: typeof import("../../generated/repo/src/canvas/wrap.d.ts").buildWidgetDocument;
  buildBoardWidgetSandboxPath(document: Pick<BoardWidget, "declared" | "grantState">): string;
  decodeSandboxHostCsp: typeof import("../../generated/repo/src/agents/sandbox-host.d.ts").decodeSandboxHostCsp;
  buildSandboxHostDocument: typeof import("../../generated/repo/src/agents/sandbox-host.d.ts").buildSandboxHostDocument;
};

let parts: Promise<Parts> | undefined;
const loadParts = (): Promise<Parts> =>
  (parts ??= Promise.all(
    [
      ["src/boards/board-layout.ts", "board-layout.mjs"] as const,
      ["src/boards/board-store.ts", "board-store.mjs"] as const,
      ["src/canvas/wrap.ts", "widget-document.mjs"] as const,
      ["src/gateway/board-sandbox.ts", "board-sandbox.mjs"] as const,
      ["src/agents/sandbox-host.ts", "sandbox-host.mjs"] as const,
    ].map(async ([entry, name]) => import(await bundleSource(entry, name))),
  ).then((modules) => Object.assign({}, ...modules)));

let sandboxPort: Promise<number> | undefined;
/** Widgets run in a page of another origin, so the mock needs a second port, as the gateway does. */
const startSandbox = (): Promise<number> =>
  (sandboxPort ??= loadParts().then(
    ({ buildSandboxHostDocument, decodeSandboxHostCsp }) =>
      new Promise((resolve) => {
        const server = createServer((req, res) => {
          const { pathname, searchParams } = new URL(req.url ?? "/", "http://mock.invalid");
          if (pathname !== "/mcp-app-sandbox") {
            res.writeHead(404).end();
            return;
          }
          const { html, headers } = buildSandboxHostDocument(
            decodeSandboxHostCsp(searchParams.get("csp")),
          );
          res.writeHead(200, { ...headers, "cache-control": "no-store" }).end(html);
        });
        server.unref();
        server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port));
      }),
  ));

const STATUS_HTML = `
<div class="card">
  <strong>Release 2026.12.4</strong>
  <p>12 of 14 checks passed. The last build took 6 minutes.</p>
  <progress max="14" value="12" style="width:100%"></progress>
  <p><button id="count" type="button">Checked <span>0</span> times</button></p>
</div>
<script>
  let count = 0;
  const button = document.getElementById("count");
  button.addEventListener("click", () => {
    button.querySelector("span").textContent = String(++count);
  });
</script>`;

const FORECAST_HTML = `
<p>The forecast appears as soon as this widget may reach the weather service.</p>`;

const REPORT = {
  blocks: [
    {
      type: "metrics",
      items: [
        { label: "Resolved", value: "24", detail: "6 more than last week" },
        { label: "Open", value: "9" },
        { label: "Median time to answer", value: "3 h 12 min" },
      ],
    },
    { type: "text", title: "Summary", text: "Most questions were about the new sign-in page." },
    {
      type: "chart",
      title: "Resolved each day",
      style: "bar",
      points: [
        { label: "Monday", value: 4 },
        { label: "Tuesday", value: 7 },
        { label: "Wednesday", value: 3 },
        { label: "Thursday", value: 6 },
        { label: "Friday", value: 4 },
      ],
    },
    {
      type: "table",
      title: "By area",
      columns: ["Area", "Resolved", "Open"],
      rows: [
        ["Sign-in", "11", "2"],
        ["International catalogue and its translations", "8", "6"],
        ["Billing", "5", "1"],
      ],
    },
    {
      type: "links",
      title: "Sources",
      items: [
        {
          label: "Weekly overview",
          url: "https://reports.team-one.example/weekly",
          detail: "Every question with its answer",
        },
      ],
    },
  ],
} satisfies BoardReport;

const WIDGETS: readonly Omit<Put, "sessionKey">[] = [
  {
    name: "release-status",
    title: "Release status",
    content: { kind: "html", html: STATUS_HTML },
    placement: { tabId: "main", size: "md" },
  },
  {
    name: "forecast",
    title: "Weather for the team event",
    content: { kind: "html", html: FORECAST_HTML },
    declared: { netOrigins: ["https://weather.team-one.example"], tools: ["health"] },
    placement: { tabId: "main", size: "md" },
  },
  {
    name: "questions",
    title: "Questions of the week",
    content: { kind: "plugin", pluginKind: "session:report", props: REPORT },
    placement: { tabId: "main", size: "lg" },
  },
  {
    name: "progress",
    content: { kind: "plugin", pluginKind: "session:progress" },
    placement: { tabId: "main", size: "sm" },
  },
  {
    name: "handbook",
    title: "Handbook",
    content: {
      kind: "plugin",
      pluginKind: "session:website",
      props: { url: "https://handbook.team-one.example/" },
    },
    placement: { tabId: "sources", size: "md" },
  },
  {
    name: "seating-plan",
    title: "Seating plan of the international book conservation workshop",
    content: {
      kind: "mcp-app",
      descriptor: {
        serverName: "events",
        toolName: "show_seating_plan",
        uiResourceUri: "ui://events/seating-plan",
        toolCallId: "call-seating-plan",
      },
      interactive: false,
    },
    placement: { tabId: "sources", size: "md" },
  },
];

const DOCUMENTS: Readonly<Record<string, readonly [title: string, html: string]>> = {
  "release-status": ["Release status", STATUS_HTML],
};

const hasTool = ({ declared, grantState }: BoardWidget, tool: string): boolean =>
  grantState === "granted" && strings(declared?.tools).includes(tool);

function requireTool(widget: BoardWidget, tool: string): void {
  if (!hasTool(widget, tool)) throw new Refusal(`board widget tool is not granted: ${tool}`);
}

type Board = { snapshot: BoardSnapshot; readonly documents: Map<string, string> };
/** What the pages of the widgets need. The answers and the pages share the server. */
const pages = new Map<string, { board: Board; name: string }>();

/** A widget as its frame gets it, or nothing when the address is not one of a widget. */
export function serveBoardPage(req: IncomingMessage, res: ServerResponse): boolean {
  const { pathname, searchParams } = new URL(req.url ?? "/", "http://mock.invalid");
  const name = /^\/__openclaw__\/board\/[^/]+\/([^/]+)\/index\.html$/u.exec(pathname)?.[1];
  if (!name) return false;
  const page = pages.get(searchParams.get("bt") ?? "");
  const html = page?.name === name ? page.board.documents.get(name) : undefined;
  res.writeHead(html === undefined ? 401 : 200, {
    "access-control-allow-origin": "*",
    "cache-control": "no-store",
    "content-type": html === undefined ? "text/plain" : "text/html; charset=utf-8",
  });
  res.end(html ?? "Unauthorized");
  return true;
}

/** Boards of sessions, and the documents of the canvas that a chat or a board shows. */
export function boardAnswers(world: World): Answers {
  const boards = new Map<string, Board>();

  const keyOf = (params: Params): string => {
    const key = text(params, "sessionKey");
    return key.startsWith("agent:")
      ? key
      : `agent:${optionalText(params, "agentId") ?? "main"}:${key}`;
  };
  const put = async (board: Board, params: Put): Promise<void> => {
    const { buildWidgetDocument, createBoardWidgetPutSnapshot } = await loadParts();
    const { content, name, title = name, declared } = params;
    board.snapshot = createBoardWidgetPutSnapshot(board.snapshot, params, {
      grantScopeMatches: true,
      instanceId: randomUUID(),
    });
    if (content.kind === "html") {
      const options = declared?.netOrigins ? { connectOrigins: declared.netOrigins } : {};
      board.documents.set(name, buildWidgetDocument(title, content.html, options));
    }
  };
  const seed = async (): Promise<Board> => {
    const tabs: BoardSnapshot["tabs"] = [
      { tabId: "main", title: "Overview", position: 0, chatDock: "right" },
      { tabId: "sources", title: "Sources and plans", position: 1, chatDock: "right" },
      { tabId: "ideas", title: "Ideas", position: 2, chatDock: "right" },
    ];
    const board: Board = {
      snapshot: { sessionKey: BOARD_SESSION, revision: 0, tabs, widgets: [] },
      documents: new Map(),
    };
    for (const widget of WIDGETS) await put(board, { ...widget, sessionKey: BOARD_SESSION });
    return board;
  };
  let seeded: Promise<Board> | undefined;
  const boardOf = async (params: Params): Promise<Board> => {
    const sessionKey = keyOf(params);
    if (sessionKey === BOARD_SESSION) return (seeded ??= seed());
    let board = boards.get(sessionKey);
    if (!board) {
      board = {
        snapshot: { sessionKey, revision: 0, tabs: [], widgets: [] },
        documents: new Map(),
      };
      boards.set(sessionKey, board);
    }
    return board;
  };
  const byTicket = (params: Params): BoardWidget => {
    const page = pages.get(text(params, "ticket"));
    const widget = page?.board.snapshot.widgets.find(({ name }) => name === page.name);
    if (!widget) throw new Refusal("board view ticket is invalid or expired");
    return widget;
  };
  /** The gateway refuses with the same words, because its own code checks the change. */
  const change = async (board: Board, emit: Emit, work: () => unknown): Promise<BoardSnapshot> => {
    try {
      await work();
    } catch (error) {
      if (error instanceof Error && error.name === "BoardValidationError") {
        throw new Refusal(error.message);
      }
      throw error;
    }
    const { revision, sessionKey } = board.snapshot;
    emit("board.changed", { sessionKey, revision });
    return board.snapshot;
  };
  const readable = async (board: Board): Promise<BoardSnapshot> => {
    const { buildBoardWidgetSandboxPath } = await loadParts();
    const port = await startSandbox();
    const { sessionKey, widgets } = board.snapshot;
    return {
      ...board.snapshot,
      widgets: widgets.map((widget) => {
        const { grantState, name, revision } = widget;
        const waits = grantState === "pending" || grantState === "rejected";
        if (waits || !board.documents.has(name)) return widget;
        const viewTicket = randomUUID();
        pages.set(viewTicket, { board, name });
        return {
          ...widget,
          frameUrl: `/__openclaw__/board/${encodeURIComponent(sessionKey)}/${name}/index.html?bt=${viewTicket}`,
          viewTicket,
          viewTicketTtlMs: TICKET_TTL,
          viewGeneration: digest(`${sessionKey}/${name}/${revision}`).slice(0, 32),
          sandboxUrl: buildBoardWidgetSandboxPath(widget),
          sandboxPort: port,
        };
      }),
    };
  };
  const unavailable = () =>
    new Refusal(
      "Canvas widget unavailable; reload the chat or ask the agent to recreate it.",
      "UNAVAILABLE",
    );
  const documentOf = async (docId: string): Promise<string> => {
    const document = DOCUMENTS[docId];
    if (!document) throw unavailable();
    return (await loadParts()).buildWidgetDocument(...document);
  };

  return {
    "board.get": async (params) => readable(await boardOf(params)),
    "board.update": async (params, emit) => {
      const board = await boardOf(params);
      const { applyBoardOps } = await loadParts();
      // SAFETY: the code of the gateway checks each change and refuses what it does not know.
      const ops = (Array.isArray(params.ops) ? params.ops : []) as BoardOp[];
      return change(board, emit, () => {
        const layout = applyBoardOps(board.snapshot, ops);
        const revision = board.snapshot.revision + 1;
        board.snapshot = { ...board.snapshot, ...layout, revision };
      });
    },
    "board.widget.put": async (params, emit) => {
      const board = await boardOf(params);
      const { sessionKey } = board.snapshot;
      const name = text(params, "name");
      const { content } = params;
      if (!isRecord(content) || content.kind === "mcp-app") {
        throw new Refusal("MCP App view is missing its originating tool call");
      }
      const given =
        content.kind === "canvas-doc"
          ? { kind: "html", html: await documentOf(text(content, "docId")) }
          : content;
      // SAFETY: the code of the gateway checks the widget, its content and its place.
      const widget = { ...params, name, sessionKey, content: given } as Put;
      return { ...(await change(board, emit, () => put(board, widget))), resolvedWidgetName: name };
    },
    "board.widget.grant": async (params, emit) => {
      const board = await boardOf(params);
      const { createBoardGrantSnapshot } = await loadParts();
      const name = text(params, "name");
      const decision = params.decision === "granted" ? "granted" : "rejected";
      return change(board, emit, () => {
        board.snapshot = createBoardGrantSnapshot(
          board.snapshot,
          name,
          decision,
          Number(params.revision),
          optionalText(params, "instanceId"),
        );
      });
    },
    "board.widget.appView": async (params) => {
      const board = await boardOf(params);
      const name = text(params, "name");
      const widget = board.snapshot.widgets.find((entry) => entry.name === name);
      if (widget?.contentKind !== "mcp-app") {
        throw new Refusal(`board widget is not an MCP App: ${name}`);
      }
      return { viewId: `mock-view-${name}`, expiresAtMs: Date.now() + 10 * MINUTE };
    },
    "board.event": async (params) => {
      if (params.ticket !== undefined) byTicket(params);
      return { ok: true, appended: true };
    },
    "board.prompt.authorize": async (params) => {
      return { confirmationRequired: !hasTool(byTicket(params), "prompt") };
    },
    "board.data.read": async (params) => {
      const query = optionalText(params, "queryName");
      if (query) throw new Refusal(`board widget query is not declared: ${query}`);
      const binding = text(params, "bindingId");
      requireTool(byTicket(params), binding);
      return world.ask(binding);
    },
    "board.action": async (params) => {
      const action = text(params, "action");
      const job = optionalText(params, "jobId");
      requireTool(byTicket(params), job ? `${action}:${job}` : action);
      return { ok: true };
    },
    "canvas.document.view": async (params) => {
      const html = await documentOf(text(params, "docId"));
      const { buildBoardWidgetSandboxPath } = await loadParts();
      return {
        html,
        sandboxUrl: buildBoardWidgetSandboxPath({ grantState: "none" }),
        sandboxPort: await startSandbox(),
        embedSandbox: "scripts",
      };
    },
  };
}
