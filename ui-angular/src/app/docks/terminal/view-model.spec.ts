import type { TerminalSessionInfo } from "@ui/components/terminal/terminal-connection.ts";
import type { TerminalPanelView } from "./terminal-panel";
import {
  createGatewayDouble,
  createRendererDouble,
  forgetPanels,
  mountPanel,
} from "./testing/mount-panel";
import {
  terminalActions,
  terminalComposer,
  terminalDockDestinations,
  terminalNotices,
  terminalRail,
  terminalSessionRows,
  terminalUploadCard,
  terminalViewport,
  terminalPanelIds,
} from "./view-model";

beforeEach(forgetPanels);

type Placement = "bottom" | "right" | "main";

const placed = (dock: Placement, state: Partial<TerminalPanelView> = {}) => ({
  dockLayout: { dock } as TerminalPanelView["dockLayout"],
  embedded: false,
  fullscreen: false,
  mobile: false,
  ...state,
});

it.each([
  ["bottom", {}, ["right"]],
  ["bottom", { mobile: true }, ["right", "main"]],
  ["right", {}, ["bottom", "main"]],
  ["main", {}, ["bottom", "right"]],
  ["right", { embedded: true }, []],
  ["right", { fullscreen: true }, []],
] as const)("offers other places to a panel at the %s with %o", (dock, state, expected) => {
  expect(terminalDockDestinations(placed(dock, state)).map((place) => place.dock)).toEqual(
    expected,
  );
});

describe("the card of an upload", () => {
  const progress = {
    state: "uploading",
    fileName: "notes.txt",
    current: 2,
    total: 3,
    completed: 1,
    error: null,
    retryable: true,
    canInsert: true,
  } as const;

  it("counts the files, and offers no recovery while it runs", () => {
    expect(terminalUploadCard(null)).toBeNull();
    expect(terminalUploadCard(progress)).toMatchObject({
      failed: false,
      label: "Uploading 2 of 3",
      canRetry: false,
      canInsert: false,
    });
  });

  it("offers after a failure what is still possible", () => {
    const failed = { ...progress, state: "failed", error: "Too large", retryable: false } as const;
    expect(terminalUploadCard(failed)).toMatchObject({
      failed: true,
      label: "Couldn’t finish adding files to the terminal.",
      error: "Too large",
      canRetry: false,
      canInsert: true,
    });
  });
});

describe("the rows of the session list", () => {
  const session = (sessionId: string, more: Partial<TerminalSessionInfo> = {}) => ({
    sessionId,
    agentId: "main",
    shell: "C:\\Windows\\pwsh.exe",
    cwd: "/work",
    confined: false,
    attached: false,
    createdAtMs: 1,
    ...more,
  });

  it("say what a session is and what choosing it does", () => {
    const rows = terminalSessionRows(
      [
        session("here", { attached: true }),
        session("elsewhere", { attached: true, title: "build" }),
        session("agent", { owner: "agent:main" } as Partial<TerminalSessionInfo>),
      ],
      new Set(["here"]),
      () => "Claw",
    );
    expect(rows.map(({ name, state, title, current }) => [name, state, title, current])).toEqual([
      ["pwsh.exe", "current", "current", true],
      ["build", "attached", "Attach session", false],
      ["pwsh.exe", "agent · detached", "Attach session", false],
    ]);
  });

  it("tell agents with the same name apart", () => {
    const rows = terminalSessionRows(
      ["main", "ops", "research"].map((agentId) => session(agentId, { agentId })),
      new Set(),
      (id) => (id === "research" ? "Research" : "Claw"),
    );
    expect(rows.map((row) => row.agent)).toEqual(["Claw (main)", "Claw (ops)", "Research"]);
  });
});

describe("the parts of a panel", () => {
  async function openPanel(inputs: Parameters<typeof mountPanel>[0]) {
    const { renderer } = createRendererDouble();
    const gateway = createGatewayDouble();
    const mounted = mountPanel(
      { available: true, client: gateway.client, ...inputs },
      { renderer },
    );
    await vi.waitFor(() => expect(mounted.panel.attached()).toBe(true));
    if (!mounted.element.terminalPanelOpen) {
      mounted.element.toggle();
    }
    await vi.waitFor(() => expect(mounted.element.hostedTabs[0]?.className).toBe("is-live"));
    return { ...mounted, gateway, view: () => mounted.panel.view() };
  }

  it("give a dock its buttons, and no rail or input field", async () => {
    const { view } = await openPanel({});
    expect(terminalActions(view())).toMatchObject({
      upload: true,
      uploadDisabled: false,
      hide: true,
      openWindow: false,
      dockBottom: false,
    });
    expect(terminalRail(view())).toBeNull();
    expect(terminalComposer(view())).toBeNull();
  });

  it("give a window only the upload", async () => {
    const { view } = await openPanel({ fullscreen: true });
    expect(terminalActions(view())).toMatchObject({
      upload: true,
      sessions: false,
      destinations: [],
      hide: false,
      openWindow: false,
    });
  });

  it("give a phone a rail with the upload and a way to the dock", async () => {
    const { view } = await openPanel({ embedded: true, mobile: true });
    expect(terminalRail(view())).toMatchObject({
      name: "zsh",
      cwd: "/work",
      upload: true,
      dockBottom: false,
    });
    expect(terminalActions(view())).toMatchObject({ upload: false, dockBottom: true });
    expect(terminalComposer(view())).toMatchObject({ attach: false, sendDisabled: true });
    view().onDraft("ls");
    expect(terminalComposer(view())).toMatchObject({ draft: "ls", sendDisabled: false });
  });

  it("pause the input while the connection is away", async () => {
    const { view, setInputs, gateway } = await openPanel({ embedded: true, mobile: true });
    view().onDraft("ls");
    setInputs({
      available: true,
      embedded: true,
      mobile: true,
      client: gateway.client,
      gatewayConnected: false,
    });
    await vi.waitFor(() => expect(view().connected).toBe(false));
    expect(terminalNotices(view()).inputPaused).toMatch(/paused/u);
    expect(terminalComposer(view())).toMatchObject({ draft: "ls", sendDisabled: true });
    expect(terminalViewport(view(), terminalPanelIds("id"))).toMatchObject({ disabled: true });
  });

  it("name the terminal after its tab, or itself when the chat has the tabs", async () => {
    const ids = terminalPanelIds("id");
    const own = await openPanel({});
    expect(terminalViewport(own.view(), ids)).toMatchObject({
      id: "terminal-id-panel",
      labelledBy: `terminal-id-tab-${own.element.activeHostedTabId}`,
      label: null,
    });
    own.destroy();
    forgetPanels();
    const hosted = await openPanel({ embedded: true, tabsInHeader: true, mobile: true });
    expect(terminalViewport(hosted.view(), ids)).toMatchObject({ labelledBy: null });
    expect(terminalViewport(hosted.view(), ids).label).toBeTruthy();
  });
});
