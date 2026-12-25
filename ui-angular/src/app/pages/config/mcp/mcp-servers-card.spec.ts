import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { WizardNextResult } from "@ui/api/types.ts";
import { configSnapshot } from "@ui/lib/config/config-snapshot.test-support.ts";
import { createConfigCapabilityHarness } from "@ui/lib/config/config-test-harness.ts";
import { delegateCarbonFocus } from "../../../shared/model/testing/carbon-fields";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import { buttonNamed, buttonsNamed, flip, press, textOf } from "../security/testing/settings-rows";
import {
  alertText,
  announced,
  type CardOptions,
  clientOf,
  configWith,
  fieldNamed,
  isSaving,
  openServer,
  renderCard,
  type Request,
  row,
  serverSwitch,
  statusOf,
  submitServer,
  summary,
} from "./testing/servers-card";

const localServer = { command: "node" };
const docsServer = { url: "https://mcp.example.com/mcp" };
const oauthServer = { ...docsServer, auth: "oauth" };
const loginCommand = "openclaw mcp login docs";
const loginUrl = "https://provider.example/authorize";
const browserStep = {
  done: false,
  status: "running",
  step: { id: "browser", type: "text", externalUrl: loginUrl },
} satisfies WizardNextResult;

const methodsOf = (request: { mock: { calls: unknown[][] } }) =>
  request.mock.calls.map(([method]) => method);

beforeAll(delegateCarbonFocus);
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("changes", () => {
  it.each(["initial", "load", "patch refusal"])(
    "recovers from %s without racing mutations or old reads",
    async (stage) => {
      const initialLoad = createDeferred<void>();
      const { card, harness } = renderCard({
        servers: { local: localServer, other: { ...localServer, enabled: false } },
        initialLoad: initialLoad.promise,
      });
      const failure = new Error("Mutation failed");
      if (stage === "initial") {
        initialLoad.reject(failure);
      } else {
        if (stage === "load") {
          harness.ensureLoaded.mockRejectedValueOnce(failure);
        } else {
          harness.state.lastError = failure.message;
          harness.patch.mockResolvedValueOnce(false);
        }
        flip(serverSwitch(card, "local"));
      }
      await waitForSettled(() => expect(alertText(card)).toBe(failure.message));
      const local = serverSwitch(card, "local");
      expect(local.disabled).toBe(false);
      expect(local.toggled).toBe(true);
      harness.patch.mockClear();
      const completion = createDeferred<boolean>();
      harness.patch.mockReturnValueOnce(completion.promise);
      expect(serverSwitch(card, "other").toggled).toBe(false);
      openServer(card, "local");
      flip(local);
      press(buttonNamed(card, "Remove local"));
      await waitForSettled(() => expect(harness.patch).toHaveBeenCalledOnce());
      expect(harness.patch.mock.calls[0]?.[0].raw).toEqual(
        configWith({ local: { enabled: false } }),
      );
      expect(card.querySelector('[role="alert"]')).toBeNull();
      expect(local.toggled).toBe(false);
      expect(isSaving(card, "local")).toBe(true);
      expect(isSaving(card, "other")).toBe(true);
      expect(buttonNamed(card, "Add server")).toHaveProperty("disabled", true);
      flip(serverSwitch(card, "other"));
      expect(serverSwitch(card, "other").toggled).toBe(false);
      completion.resolve(true);
      await waitForSettled(() => {
        expect(isSaving(card, "local")).toBe(false);
        expect(announced(card)).toBe("Disabled MCP server local.");
      });
      expect(harness.patch).toHaveBeenCalledOnce();
      if (stage !== "initial") {
        initialLoad.reject(new Error("Earlier read failed"));
        await initialLoad.promise.catch(() => {});
        await waitForSettled(() => {
          expect(card.querySelector('[role="alert"]')).toBeNull();
          expect(announced(card)).toBe("Disabled MCP server local.");
        });
      }
      flip(serverSwitch(card, "other"));
      await waitForSettled(() => expect(harness.patch).toHaveBeenCalledTimes(2));
      expect(harness.patch.mock.calls[1]?.[0].raw).toEqual(
        configWith({ other: { enabled: null } }),
      );
    },
  );

  it.each([
    [
      "streamable-http",
      "https://mcp.test/sse",
      { url: "https://mcp.test/sse", transport: "streamable-http" },
    ],
    [
      "sse",
      "https://mcp.test/events?token=test",
      { url: "https://mcp.test/events?token=test", transport: "sse" },
    ],
    ["stdio", 'npx mcp "/My Files"', { command: "npx", args: ["mcp", "/My Files"] }],
    ["stdio", '"\\\\host\\share\\mcp" -s', { command: "\\\\host\\share\\mcp", args: ["-s"] }],
    ["stdio", 'mcp "C:\\My Files\\\\"', { command: "mcp", args: ["C:\\My Files\\"] }],
  ])("adds a %s server from %s", async (transport, target, expected) => {
    const { card, harness } = renderCard();
    expect(textOf(card.querySelector(".settings-empty"))).toContain("No MCP servers yet.");
    const guide = card.querySelector("app-docs-link cds-link");
    expect(guide).toMatchObject({
      href: "https://docs.openclaw.ai/tools/mcp",
      target: "_blank",
      rel: "noopener noreferrer",
    });
    await submitServer(card, "context7", target, transport);
    await waitForSettled(() => expect(announced(card)).toBe("Added MCP server context7."));
    expect(harness.patch.mock.calls[0]?.[0].raw).toEqual(configWith({ context7: expected }));
    expect(harness.patch.mock.calls[0]?.[0]).not.toHaveProperty("replacePaths");
    expect(document.querySelector(".mcp-server-form")).toBeNull();
  });

  const invalidTarget =
    "For Streamable HTTP or SSE, enter an HTTP or HTTPS URL. For Stdio, enter a command line with matching quotes if needed.";
  it.each([
    [
      "bad name!",
      "streamable-http",
      docsServer.url,
      "Start the name with A–Z, a–z, or 0–9. After that, you can also use dots, dashes, and underscores.",
    ],
    ["new", "stdio", docsServer.url, invalidTarget],
    ["new", "streamable-http", "npx mcp", invalidTarget],
    ["new", "streamable-http", "  ", invalidTarget],
    ["new", "stdio", 'npx mcp "unfinished', invalidTarget],
    [
      "docs",
      "streamable-http",
      "https://mcp.test/sse",
      "An MCP server named “docs” already exists. Choose an unused name.",
    ],
  ])("rejects %s / %s / %s before patching", async (name, transport, target, error) => {
    const { card, harness } = renderCard({ servers: { docs: docsServer } });
    await submitServer(card, name, target, transport);
    await waitForSettled(() =>
      expect(alertText(document.querySelector(".mcp-server-form")!)).toBe(error),
    );
    expect(harness.patch).not.toHaveBeenCalled();
    expect(fieldNamed("name").value).toBe(name);
  });

  it("keeps the dialog open with the reason when the save fails, and while it runs", async () => {
    const { card, harness } = renderCard();
    const saving = createDeferred<boolean>();
    harness.patch.mockReturnValueOnce(saving.promise);
    await submitServer(card, "docs", docsServer.url);
    await waitForSettled(() => expect(harness.patch).toHaveBeenCalledOnce());
    const form = document.querySelector<HTMLElement>(".mcp-server-form")!;
    expect(textOf(form.querySelector('[role="status"]'))).toBe("Adding…");
    document
      .querySelector("openclaw-modal-dialog")!
      .dispatchEvent(new CustomEvent("modal-cancel", { bubbles: true, cancelable: true }));
    flush();
    expect(form.isConnected).toBe(true);
    harness.state.lastError = "Configuration could not be saved.";
    saving.resolve(false);
    await waitForSettled(() => expect(alertText(form)).toBe("Configuration could not be saved."));
    expect(card.querySelector(".mcp-server-message")).toBeNull();
    press(buttonNamed(form, "Cancel"));
    expect(document.querySelector(".mcp-server-form")).toBeNull();
  });

  it("keeps the parent server closed when the manually opened server disappears", async () => {
    const request = vi
      .fn()
      .mockResolvedValue(configSnapshot(configWith({ docs: localServer }), "next"));
    request.mockResolvedValueOnce(
      configSnapshot(configWith({ docs: localServer, "docs.v2": localServer }), "first"),
    );
    const { runtimeConfig } = createConfigCapabilityHarness(request);
    try {
      await runtimeConfig.ensureLoaded();
      const { card } = renderCard({ runtimeConfig });
      openServer(card, "docs.v2");
      expect(card.querySelector(".mcp-server-row--open")?.getAttribute("data-mcp-name")).toBe(
        "docs.v2",
      );
      await runtimeConfig.refresh();
      flush();
      expect(summary(card, "docs").getAttribute("aria-expanded")).toBe("false");
    } finally {
      runtimeConfig.dispose();
    }
  });

  it("retries removal confirmation and removes arrays after queued writes settle", async () => {
    const retained = { command: "node", args: ["retained.mjs"], opaque: null };
    const updated = {
      command: "node",
      args: ["updated.mjs"],
      toolFilter: { include: ["search"], exclude: ["admin_*"] },
    };
    const configs = [
      configWith({ docs: { ...localServer, args: ["initial.mjs"] }, retained }),
      configWith({ docs: updated, retained }),
      configWith({ retained }),
    ];
    let revision = 0;
    const gate = createDeferred<void>();
    const patches: unknown[] = [];
    const request = vi.fn(async (method: string, params?: unknown) => {
      if (method === "config.get") return configSnapshot(configs[revision]!, `hash-${revision}`);
      if (method !== "config.patch") throw new Error(`Unexpected request ${method}`);
      patches.push(params);
      if (revision === 0) await gate.promise;
      revision += 1;
      return { ok: true, config: configs[revision], hash: `hash-${revision}` };
    });
    const { runtimeConfig } = createConfigCapabilityHarness(
      request as GatewayBrowserClient["request"],
    );
    try {
      await runtimeConfig.ensureLoaded();
      const { card, confirm } = renderCard({ runtimeConfig });
      openServer(card, "docs");
      confirm.mockRejectedValueOnce(new Error("Confirmation failed"));
      press(buttonNamed(card, "Remove docs"));
      await waitForSettled(() => expect(alertText(card)).toBe("Confirmation failed"));
      confirm.mockResolvedValueOnce(false);
      press(buttonNamed(card, "Remove docs"));
      await waitForSettled(() => expect(card.querySelector('[role="alert"]')).toBeNull());
      expect(patches).toEqual([]);
      expect(confirm).toHaveBeenCalledWith({
        title: "Remove docs?",
        message: expect.stringContaining("saved command"),
        confirmLabel: "Remove",
        danger: true,
      });
      const priorWrite = runtimeConfig.patch({
        raw: configWith({ docs: updated }),
        note: "update server",
        replacePaths: ["mcp.servers.docs.args"],
      });
      const confirmation = createDeferred<boolean>();
      confirm.mockReturnValueOnce(confirmation.promise);
      press(buttonNamed(card, "Remove docs"));
      await waitForSettled(() => expect(patches).toHaveLength(1));
      confirmation.resolve(true);
      await confirmation.promise;
      gate.resolve();
      await expect(priorWrite).resolves.toBe(true);
      await waitForSettled(() => expect(announced(card)).toBe("Removed MCP server docs."));
      expect(patches).toHaveLength(2);
      expect(patches[1]).toMatchObject({
        baseHash: "hash-1",
        raw: JSON.stringify({ mcp: { servers: { docs: null } } }),
        replacePaths: [
          "mcp.servers.docs.args",
          "mcp.servers.docs.toolFilter.include",
          "mcp.servers.docs.toolFilter.exclude",
        ],
      });
      expect(card.querySelector('[data-mcp-name="docs"]')).toBeNull();
      await waitForSettled(() =>
        expect(document.activeElement).toBe(buttonNamed(card, "Add server")),
      );
    } finally {
      gate.resolve();
      runtimeConfig.dispose();
    }
  });
});

type LoginOptions = Pick<CardOptions, "admin" | "methods"> & {
  readonly server?: Record<string, unknown>;
};

function renderLogin(options: LoginOptions = {}) {
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  const request = vi.fn<Request>(async (method) => {
    if (method === "mcp.authStatus") {
      return { servers: [{ serverName: "docs", state: "unauthenticated" }] };
    }
    throw new Error(`Unexpected request: ${method}`);
  });
  const rendered = renderCard({
    request,
    admin: options.admin,
    methods: options.methods ?? ["mcp.authLogin", "mcp.authStatus"],
    servers: { docs: options.server ?? oauthServer },
  });
  return { ...rendered, request, open };
}

const signInButton = (card: Element, name = "docs") => buttonsNamed(card, `Sign in to ${name}`)[0];

describe("sign-in", () => {
  it("starts the selected connector and keeps a usable link when the popup is blocked", async () => {
    const { card, request, open, connection } = renderLogin();
    request.mockImplementation(async (method) => {
      switch (method) {
        case "mcp.authStatus":
          return { servers: [{ serverName: "docs", state: "unauthenticated" }] };
        case "mcp.authLogin":
          return { done: false, status: "running" };
        case "wizard.next":
          return browserStep;
        case "wizard.cancel":
        case "wizard.status":
          return { status: "cancelled" };
        default:
          throw new Error(`Unexpected request: ${method}`);
      }
    });
    expect(methodsOf(request)).toEqual(["mcp.authStatus"]);
    expect(open).not.toHaveBeenCalled();
    expect(signInButton(card)).toBeUndefined();
    openServer(card, "docs");
    await waitForSettled(() => expect(textOf(signInButton(card))).toBe("Sign in"));
    expect(card.textContent).toContain("Anyone allowed to use this Gateway connection");
    signInButton(card)!.focus();
    press(signInButton(card)!);
    await waitForSettled(() =>
      expect(open).toHaveBeenCalledWith(loginUrl, "_blank", "noopener,noreferrer"),
    );
    await vi.dynamicImportSettled();
    flush();
    expect(request).toHaveBeenCalledWith(
      "mcp.authLogin",
      { sessionId: expect.any(String), serverName: "docs" },
      expect.anything(),
    );
    const link = await waitForSettled(() => {
      const recovery = document.querySelector<HTMLElement & { href: string; target: string }>(
        "app-wizard-dialog [href]",
      );
      expect(recovery).toMatchObject({ href: loginUrl, target: "_blank" });
      return recovery;
    });
    connection.publish({ ...connection.gateway.snapshot, lastError: "Unrelated notice" });
    flush();
    expect(link?.isConnected).toBe(true);
    const cancel = buttonNamed(document.querySelector("app-wizard-dialog")!, "Cancel");
    press(cancel);
    await waitForSettled(() =>
      expect(document.querySelector("app-wizard-dialog openclaw-modal-dialog")).toBeNull(),
    );
    await waitForSettled(() => expect(signInButton(card)).toHaveProperty("disabled", false));
    await waitForSettled(() => expect(document.activeElement).toBe(signInButton(card)));
  });

  it("offers sign-in on the open card after a saved grant is cleared elsewhere", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const request = vi.fn<Request>(async () => ({
      servers: [{ serverName: "docs", state: "authorized" }],
    }));
    const { card } = renderCard({
      request,
      methods: ["mcp.authLogin", "mcp.authStatus"],
      servers: { docs: oauthServer },
    });
    openServer(card, "docs");
    await waitForSettled(() => expect(card.textContent).toContain("Signed in"));
    request.mockResolvedValue({ servers: [{ serverName: "docs", state: "unauthenticated" }] });
    await vi.advanceTimersByTimeAsync(15_000);
    await waitForSettled(() => expect(textOf(signInButton(card))).toBe("Sign in"));
    expect(card.textContent).not.toContain("Signed in");
    request.mockClear();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(request).not.toHaveBeenCalled();
  });

  it("reads the sign-in again when the gateway says that its answer runs out", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const request = vi.fn<Request>().mockResolvedValueOnce({
      servers: [{ serverName: "docs", state: "unauthenticated" }],
      recheckAfterMs: 4_000,
    });
    request.mockResolvedValue({ servers: [{ serverName: "docs", state: "authorized" }] });
    const { card } = renderCard({
      request,
      methods: ["mcp.authStatus"],
      servers: { docs: oauthServer },
    });
    await vi.advanceTimersByTimeAsync(10);
    flush();
    await vi.advanceTimersByTimeAsync(3_000);
    expect(request).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1_000);
    flush();
    expect(request).toHaveBeenCalledTimes(2);
    expect(card.textContent).toContain("Signed in");
  });

  it("shows a failed grant read and the saved sign-in on retry", async () => {
    const request = vi
      .fn<Request>()
      .mockRejectedValueOnce(new Error("unknown method: mcp.authStatus"))
      .mockResolvedValue({
        servers: [
          { serverName: "calendar", state: "authorized" },
          { serverName: "docs", state: "requires-authorization" },
        ],
      });
    const { card } = renderCard({
      request,
      methods: ["mcp.authLogin"],
      servers: { calendar: oauthServer, docs: oauthServer },
    });
    openServer(card, "calendar");
    await waitForSettled(() =>
      expect(card.textContent).toContain("unknown method: mcp.authStatus"),
    );
    expect(signInButton(card, "calendar")).toBeUndefined();
    press(buttonNamed(card, "Retry"));
    await waitForSettled(() => {
      expect(row(card, "calendar").textContent).toContain("Signed in");
      expect(signInButton(card, "calendar")).toBeUndefined();
      expect(card.textContent).not.toContain("once you have signed in");
    });
    openServer(card, "docs");
    expect(textOf(signInButton(card))).toBe("Sign in");
  });

  it.each<[LoginOptions, string]>([
    [{ methods: [] }, loginCommand],
    [{ admin: false }, loginCommand],
    [{ server: { ...oauthServer, enabled: false } }, loginCommand],
    [
      { server: { ...oauthServer, oauth: { identity: "per-requester" } } },
      "Each person signs in to this MCP server in Chat.",
    ],
    [
      { server: { ...oauthServer, oauth: { authProfileId: "linked-account" } } },
      "Sign in through the linked account in Models.",
    ],
  ])("withholds native login for %j and shows %s", async (options, alternative) => {
    const reason = "Only admins can change MCP servers. Ask an admin to make the change.";
    const { card, request, open, harness } = renderLogin(options);
    openServer(card, "docs");
    await waitForSettled(() => expect(request).toHaveBeenCalled());
    expect(signInButton(card)).toBeUndefined();
    expect(card.textContent).toContain(alternative);
    if (options.admin === false) {
      const changing = [buttonNamed(card, "Add server"), buttonNamed(card, "Remove docs")];
      for (const button of changing) {
        expect(button).toMatchObject({ disabled: true, title: reason });
      }
      expect(textOf(card.querySelector(".settings-section__desc"))).toBe(reason);
      expect(serverSwitch(card, "docs").disabled).toBe(true);
      flip(serverSwitch(card, "docs"));
      expect(harness.patch).not.toHaveBeenCalled();
    }
    expect(document.querySelector("openclaw-modal-dialog")).toBeNull();
    expect(methodsOf(request)).toEqual(["mcp.authStatus"]);
    expect(open).not.toHaveBeenCalled();
  });

  it.each(["target replacement", "agent selection", "disconnect", "capability drop"])(
    "cancels on the initiating client and hides late success after %s",
    async (change) => {
      const { card, context, connection, request } = renderLogin();
      const lateNext = createDeferred<WizardNextResult>();
      const nextRequested = createDeferred<void>();
      openServer(card, "docs");
      await waitForSettled(() => expect(signInButton(card)).toBeDefined());
      request.mockImplementation(async (method) => {
        switch (method) {
          case "mcp.authLogin":
            return { done: false, status: "running" };
          case "wizard.next":
            nextRequested.resolve();
            return lateNext.promise;
          case "mcp.authStatus":
            return { servers: [] };
          default:
            return { status: "cancelled" };
        }
      });
      const replacement = vi.fn<Request>(async () => ({ servers: [] }));
      press(signInButton(card)!);
      await nextRequested.promise;
      const { snapshot } = connection.gateway;
      const hello = snapshot.hello!;
      if (change === "agent selection") {
        context.agentSelection.set("another-agent");
      } else if (change === "disconnect") {
        connection.publish({ ...snapshot, phase: "reconnecting", client: null, hello: null });
      } else {
        connection.publish({
          ...snapshot,
          client: change === "target replacement" ? clientOf(replacement) : snapshot.client,
          hello: {
            ...hello,
            features: {
              methods: change === "capability drop" ? [] : ["mcp.authLogin", "mcp.authStatus"],
            },
          },
        });
      }
      await waitForSettled(() =>
        expect(request).toHaveBeenCalledWith(
          "wizard.cancel",
          { sessionId: expect.any(String), closeInput: true },
          expect.any(Object),
        ),
      );
      lateNext.resolve({ done: true, status: "done" });
      await lateNext.promise;
      flush();
      expect(document.querySelector("openclaw-modal-dialog")).toBeNull();
      expect(card.textContent).not.toContain("Signed in");
      expect(methodsOf(replacement)).toEqual(
        change === "target replacement" ? ["mcp.authStatus"] : [],
      );
    },
  );
});

describe("a server", () => {
  it("shows the missing target fallback only when there is no URL or command", () => {
    const { card, harness } = renderCard({
      servers: {
        draft: { transport: "streamable-http" },
        http: { url: "https://spruce.example.invalid/catalog" },
        local: { command: "birch-fixture-tool", args: ["sample-leaf-label"] },
        private: { url: "__OPENCLAW_REDACTED__", transport: "streamable-http" },
      },
    });
    const target = (name: string) =>
      textOf(row(card, name).querySelector(".mcp-server-row__target"));
    expect(target("draft")).toBe("No URL or command");
    expect(target("http")).toBe("https://spruce.example.invalid/catalog");
    expect(target("local")).toBe("birch-fixture-tool");
    expect(target("private")).toBe("__OPENCLAW_REDACTED__");
    openServer(card, "draft");
    expect(target("draft")).toBe("No URL or command");
    expect(harness.patch).not.toHaveBeenCalled();
  });

  it.each<[string, Record<string, unknown>, string[], string[]]>([
    [
      "docs",
      {
        url: "https://m.test/?keep=y&token=secret",
        auth: "oauth",
        toolFilter: {},
        sslVerify: false,
      },
      ["https://m.test/?keep=y&token=***", "Tool filter · TLS verification off"],
      ["secret"],
    ],
    [
      "local",
      {
        command: "node",
        args: ["server.js", "secret"],
        enabled: false,
        supportsParallelToolCalls: true,
        clientCert: "client.pem",
      },
      ["node", "Parallel · mTLS"],
      ["server.js", "secret"],
    ],
    [
      "mixed",
      { command: "node", url: "https://m.test/?token=secret", transport: "streamable-http" },
      ["node"],
      ["m.test", "secret"],
    ],
    ["docs; echo unsafe", docsServer, ["openclaw mcp probe 'docs; echo unsafe'"], []],
  ])(
    "renders %s without exposing credentials or unsafe shell commands",
    (name, server, visible, hidden) => {
      const { card } = renderCard({ servers: { [name]: server } });
      openServer(card, name);
      const html = row(card, name).outerHTML;
      for (const text of visible) expect(row(card, name).textContent).toContain(text);
      for (const text of hidden) expect(html).not.toContain(text);
    },
  );
});

const tool = (server: string, name: string) => ({
  id: `${server}__${name}`,
  label: name,
  description: "",
  rawDescription: "",
  source: "mcp",
  mcpServer: server,
  mcpToolName: name,
});
const toolsResult = (tools: object[], notices?: object[]) => ({
  agentId: "main",
  profile: "full",
  groups: tools.length > 0 ? [{ id: "mcp", label: "MCP", source: "mcp", tools }] : [],
  ...(notices ? { notices } : {}),
});

async function renderStatus(result: unknown, servers: Record<string, unknown>) {
  const request = vi.fn<Request>(async (method) => {
    if (method === "mcp.authStatus") return { servers: [] };
    if (result instanceof Error) throw result;
    return result;
  });
  const rendered = renderCard({
    request,
    methods: ["tools.effective", "mcp.authLogin", "mcp.authStatus"],
    servers,
  });
  await waitForSettled(() =>
    expect(request).toHaveBeenCalledWith("tools.effective", { sessionKey: "main" }),
  );
  await Promise.resolve();
  await Promise.resolve();
  flush();
  return { ...rendered, request };
}

describe("tools of the session", () => {
  it("clears them on selection changes and ignores an earlier session's response", async () => {
    const { card, connection, request } = await renderStatus(
      toolsResult([tool("docs", "initial")]),
      { docs: docsServer },
    );
    const tools = () => card.querySelector(".mcp-server-tools")?.textContent;
    openServer(card, "docs");
    await waitForSettled(() => expect(tools()).toContain("initial"));

    const pending = createDeferred<unknown>();
    request.mockReturnValueOnce(pending.promise);
    connection.publish({ ...connection.gateway.snapshot, sessionKey: "second" });
    flush();
    expect(tools()).toBeUndefined();
    expect(statusOf(card, "docs")).toBe("");
    expect(request).toHaveBeenLastCalledWith("tools.effective", { sessionKey: "second" });

    request.mockResolvedValueOnce(toolsResult([tool("docs", "current")]));
    connection.publish({ ...connection.gateway.snapshot, sessionKey: "third" });
    await waitForSettled(() => expect(tools()).toContain("current"));
    pending.resolve(toolsResult([tool("docs", "stale")]));
    await pending.promise;
    flush();
    expect(textOf(card.querySelector(".mcp-server-tools code"))).toBe("current");
    expect(methodsOf(request).filter((method) => method === "tools.effective")).toHaveLength(3);
  });

  it("labels a matching diagnostic without marking other or disabled servers", async () => {
    const detail = "The cached catalog could not list notes for this session.";
    const notices = ["docs", "off"].map((serverName) => ({
      id: `mcp-server-diagnostic:${serverName}`,
      severity: "warning",
      message: `MCP server "${serverName}": ${detail}`,
      servers: [serverName],
    }));
    const { card } = await renderStatus(toolsResult([], notices), {
      docs: docsServer,
      other: docsServer,
      off: { ...docsServer, enabled: false },
    });
    await waitForSettled(() => expect(statusOf(card, "docs")).toBe("Issue reported"));
    expect(statusOf(card, "other")).toBe("No tools");
    expect(statusOf(card, "off")).toBe("");
    openServer(card, "docs");
    expect(textOf(card.querySelector(".mcp-server-row__note"))).toBe(detail);
  });

  it("does not call an unused server failing before a session has connected it", async () => {
    const notice = {
      id: "mcp-not-yet-connected",
      severity: "info",
      message: "not connected",
      servers: ["docs"],
    };
    const { card, request } = await renderStatus(toolsResult([], [notice]), {
      docs: docsServer,
      login: oauthServer,
    });
    await waitForSettled(() => expect(statusOf(card, "docs")).toBe("Not connected yet"));
    expect(statusOf(card, "login")).toBe("No tools");
    expect(card.querySelector('.settings-status[data-kind="danger"]')).toBeNull();
    expect(textOf(card.querySelector(".settings-section__desc"))).toBe("");
    expect(card.querySelector(".settings-section__help-button")).not.toBeNull();
    expect(methodsOf(request).filter((method) => method === "tools.effective")).toHaveLength(1);
  });

  it("states nothing when they cannot be read", async () => {
    const { card } = await renderStatus(new Error('unknown session key "main"'), {
      docs: docsServer,
    });
    expect(statusOf(card, "docs")).toBe("");
    expect(card.querySelector('[role="alert"]')).toBeNull();
  });
});
