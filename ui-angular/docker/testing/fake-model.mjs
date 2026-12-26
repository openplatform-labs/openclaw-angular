// A small OpenAI-compatible model for the test gateway. gateway.mjs copies it into the container and
// starts it there, on 127.0.0.1 of the container, so nothing outside can reach it.
//
// The last message of the user decides what it does:
//   "count slowly"         a long answer, one number at a time
//   "think first"          eight seconds of silence, then an answer
//   "break the model"      an error of the provider (HTTP 400)
//   "run `command`"        calls the tool exec, then reports what the tool returned
//   "make a dashboard"     calls the tool dashboard with a report
//   "name your tools"      the tools that the gateway offers
//   "show markdown"        a heading, a table, code and a list
//   the title of a new session "About: ..."
//   anything else          "You said: ..."
import http from "node:http";

const PORT = Number(process.env.FAKE_MODEL_PORT ?? 18990);
const MODELS = ["steady", "second"];
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const textOf = (content) =>
  typeof content === "string"
    ? content
    : (content ?? [])
        .map((part) => (part.type === "text" ? part.text : `[${part.type}]`))
        .join("\n");

const MARKDOWN = `## Release notes

| Part | State |
| --- | --- |
| Shell | done |
| Chat | done |

\`\`\`ts
export const answer: number = 42;
\`\`\`

- first point
- second point with \`code\``;

const REPORT = {
  action: "widget_put",
  name: "release",
  title: "Release",
  pluginKind: "session:report",
  size: "lg",
  props: {
    blocks: [
      { type: "metrics", items: [{ label: "Checks passed", value: "41" }] },
      {
        type: "chart",
        title: "Per day",
        points: [3, 7, 5].map((value, i) => ({ label: `D${i}`, value })),
      },
      { type: "table", title: "Parts", columns: ["Part", "State"], rows: [["Shell", "done"]] },
    ],
  },
};

/** What to answer: pieces of text with a pause before each, or a tool call. */
function plan({ messages = [], tools = [] }) {
  const last = messages.at(-1);
  if (last?.role === "tool") {
    return { pieces: [`The command returned: ${textOf(last.content).trim().slice(0, 400)}`] };
  }
  const question = textOf(messages.findLast(({ role }) => role === "user")?.content);
  // The gateway asks for the title of a new session this way.
  const titled = /"conversationLabelSource":"([^"]*)"/u.exec(question)?.[1];
  if (titled !== undefined) return { pieces: [`About: ${titled}`] };
  // The gateway may put notes before the words of the person. Attachments follow them.
  const words = question.split(/\n*(?:<file\b|\[image_url\])/u)[0].trim();
  const said = words.split("\n").at(-1).slice(0, 200);
  const command = /run `([^`]+)`/iu.exec(said)?.[1];
  if (command && tools.some((tool) => tool.function?.name === "exec")) {
    return { tool: { name: "exec", arguments: JSON.stringify({ command }) } };
  }
  if (/make a dashboard/iu.test(said)) {
    // The gateway offers this tool behind another one.
    const call = { id: "dashboard", args: REPORT };
    return { tool: { name: "dispatch_action", arguments: JSON.stringify(call) } };
  }
  if (/name your tools/iu.test(said))
    return { pieces: [tools.map((tool) => tool.function?.name).join(" ")] };
  if (/break the model/iu.test(said)) return { error: "The fake model refuses this message" };
  if (/count slowly/iu.test(said)) {
    return { pause: 250, pieces: Array.from({ length: 240 }, (_, index) => `${index + 1} `) };
  }
  if (/think first/iu.test(said)) {
    return { delay: 8000, pieces: ["That took a moment, but here is the answer."] };
  }
  if (/show markdown/iu.test(said)) return { pause: 15, pieces: MARKDOWN.split(/(?<=\s)/u) };
  return { pause: 30, pieces: `You said: ${said}`.split(/(?<=\s)/u) };
}

/** What the page of the plugin ClawRouter shows. */
const pool = () => ({
  version: "clawrouter.pool.v1",
  observedAt: new Date().toISOString(),
  policyId: "test-policy",
  routing: { strategy: "drain", includedQuotaReservePercent: 10, environmentFallback: false },
  models: ["fake/steady"],
  grants: [
    {
      key: "grant-one",
      label: "Test subscription",
      provider: "fake",
      kind: "subscription",
      enabled: true,
      credentialStatus: "ok",
      plan: "team",
      windows: [{ id: "week", window: "7d", models: null, remainingPercent: 64 }],
      eligibility: { "fake/steady": "eligible" },
      selectedCount: 3,
    },
  ],
  usage: {
    days: 7,
    lanes: [{ provider: "fake", grantLane: "subscription", requests: 12, costMicros: 34000 }],
    grants: [{ provider: "fake", grantKey: "grant-one", requests: 12, costMicros: 34000 }],
  },
});

const DOCUMENTS = {
  "/v1/models": () => ({
    object: "list",
    data: MODELS.map((id) => ({ id, object: "model", owned_by: "test" })),
  }),
  "/v1/pool": pool,
  "/v1/catalog": () => ({ providers: [] }),
  "/v1/usage": () => ({}),
};

async function complete(request, response) {
  let text = "";
  for await (const chunk of request) text += chunk;
  const body = JSON.parse(text);
  const { delay = 0, pause = 0, pieces = [], tool, error } = plan(body);
  if (error) {
    response.writeHead(400, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ error: { message: error, type: "invalid_request_error" } }));
    return;
  }
  const id = `chatcmpl-${Date.now()}`;
  const common = { id, created: Math.floor(Date.now() / 1000), model: body.model };
  const usage = { prompt_tokens: 1200, completion_tokens: 40, total_tokens: 1240 };
  const call = tool && [{ index: 0, id: `call_${Date.now()}`, type: "function", function: tool }];
  const reason = tool ? "tool_calls" : "stop";
  if (!body.stream) {
    await wait(delay);
    const message = { role: "assistant", content: pieces.join("") || null, tool_calls: call };
    response.writeHead(200, { "Content-Type": "application/json" });
    response.end(
      JSON.stringify({
        ...common,
        object: "chat.completion",
        choices: [{ index: 0, message, finish_reason: reason }],
        usage,
      }),
    );
    return;
  }
  let open = true;
  response.on("close", () => (open = false));
  response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
  const write = (delta, finish_reason = null, more = {}) =>
    response.write(
      `data: ${JSON.stringify({
        ...common,
        object: "chat.completion.chunk",
        choices: [{ index: 0, delta, finish_reason }],
        ...more,
      })}\n\n`,
    );
  write({ role: "assistant", content: "" });
  await wait(delay);
  if (call) write({ tool_calls: call });
  for (const content of pieces) {
    if (!open) return;
    write({ content });
    await wait(pause);
  }
  write({}, reason, { usage });
  response.end("data: [DONE]\n\n");
}

http
  .createServer((request, response) => {
    const { pathname } = new URL(request.url, "http://127.0.0.1");
    const document = request.method === "GET" && DOCUMENTS[pathname];
    if (document) {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify(document()));
      return;
    }
    if (request.method === "POST" && request.url === "/v1/chat/completions") {
      complete(request, response).catch((error) => {
        console.error(error);
        if (!response.headersSent) response.writeHead(500);
        response.end();
      });
      return;
    }
    response.writeHead(404).end();
  })
  .listen(PORT, "127.0.0.1", () => console.log(`fake model on 127.0.0.1:${PORT}`));
