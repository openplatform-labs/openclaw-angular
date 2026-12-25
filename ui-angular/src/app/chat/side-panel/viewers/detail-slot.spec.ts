import { signal } from "@angular/core";
import type { ChatDetailSlotProps } from "@ui/pages/chat/chat-pane-embedded-types.ts";
import { getSessionWorkspace } from "@ui/pages/chat/components/chat-session-workspace-state.ts";
import type { SidebarSelection } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { expect, it, vi } from "vitest";
import { gatewayClient } from "../../../core/adapters/testing/gateway-fixture";
import {
  createDetailSlot,
  detailCloseSlot,
  openSessionWorkspaceFileView,
  revealSessionWorkspaceFile,
} from "./detail-slot";
import { composerProps } from "./testing/detail-page";

type ReadFile = (sessionKey: string, path: string) => Promise<unknown>;

function createHost(getFile: ReadFile = async () => null) {
  const listFiles = vi.fn(async (_sessionKey: string, _query: unknown) => null);
  const fields = {
    sessionKey: "agent:main:files",
    sessionWorkspaceReadDisabledReason: null,
    connectionEpoch: 1,
    connected: true,
    client: gatewayClient(async () => null),
    sessions: { state: { result: null }, listFiles, getFile, subscribe: () => () => {} },
    hello: null,
    sidebarContent: null,
    handleOpenSidebar: vi.fn(),
    handleOpenImage: vi.fn(),
    beginImageOpen: vi.fn(() => 7),
    updateSidebarLayout: vi.fn(),
    sidebarLayout: { columns: [] },
    canvasPluginSurfaceUrl: "https://canvas.example",
    embedSandboxMode: "scripts",
    allowExternalEmbedUrls: false,
    sessionsResult: null,
  };
  // SAFETY: the slot and the session workspace read only these fields of the page state.
  return { host: fields as unknown as ChatDetailSlotProps["host"], fields, listFiles };
}

function mount(content: SidebarSelection, patch: Partial<ChatDetailSlotProps> = {}) {
  const page = createHost();
  const props = signal<ChatDetailSlotProps>({
    host: page.host,
    // SAFETY: the slot reads the composer fields and optional view fields.
    chat: composerProps({
      sessionKey: "agent:main:files",
    }) as unknown as ChatDetailSlotProps["chat"],
    content,
    ...patch,
  });
  const view = createDetailSlot(props);
  const panel = () => {
    const current = view();
    if (current.kind !== "panel") {
      throw new Error(`Expected the panel, got ${current.kind}`);
    }
    return current.props;
  };
  return { ...page, props, view, panel };
}

it("chooses between waiting, a message, tool output and the panel", () => {
  const { props, view } = mount({ kind: "loading" });
  const show = (content: SidebarSelection) => {
    props.update((current) => ({ ...current, content }));
    return view();
  };
  expect(view()).toEqual({ kind: "loading" });
  expect(show({ kind: "unavailable", message: "No access", permission: true })).toEqual({
    kind: "unavailable",
    message: "No access",
    permission: true,
  });
  const card = { id: "tool", name: "exec", completed: true, outputText: "hello" };
  expect(show({ kind: "tool-output", card })).toEqual({
    kind: "tool-output",
    content: { kind: "tool-output", card },
  });
  expect(show({ kind: "markdown", content: "Text" }).kind).toBe("panel");
});

it("keeps one content object for a selection while the chat changes", () => {
  const load = vi.fn();
  const openFile = vi.fn();
  const { props, panel, host } = mount({
    kind: "session-diff",
    // SAFETY: the owner is only compared.
    owner: {} as never,
    load,
    openFile,
  });
  const content = panel().content;
  props.update((current) => ({ ...current, chat: { ...current.chat, draft: "typing" } }));
  expect(panel().content).toBe(content);
  if (content?.kind !== "session-diff") {
    throw new Error("Expected a diff");
  }
  void content.openFile?.("src/a.ts");
  expect(openFile).toHaveBeenCalledWith("src/a.ts");
  expect(host.connected).toBe(true);
});

it("passes the session, connection and file navigation to the panel", () => {
  const navigation = { line: 12 };
  const { panel, fields } = mount({
    kind: "file",
    path: "a.ts",
    name: "a.ts",
    content: "",
    navigation,
  });
  expect(panel()).toMatchObject({
    fileNavigation: navigation,
    embedded: true,
    filePresented: true,
    canvasPluginSurfaceUrl: "https://canvas.example",
    attachmentRuntime: { sessionKey: "agent:main:files", agentId: "main" },
  });
  const image = { src: "data:image/png;base64,cG5n", title: "Chart" };
  panel().onOpenImage?.(image);
  expect(fields.handleOpenImage).toHaveBeenCalledWith(image, 7);
});

it("reveals a file in the file tree and opens the workspace", () => {
  const onWorkspaceIntent = vi.fn();
  const { panel, fields, host, listFiles } = mount(
    { kind: "file", path: "a.ts", name: "a.ts", content: "" },
    { onWorkspaceIntent },
  );
  panel().onRevealInWorkspace?.("src\\app\\main.ts");
  const workspace = getSessionWorkspace(host);
  expect(workspace).toMatchObject({
    browserPath: "src/app",
    browserSearch: "",
    filter: "all",
    activeId: "file:src\\app\\main.ts",
  });
  expect(listFiles).toHaveBeenCalledWith(
    "agent:main:files",
    expect.objectContaining({ path: "src/app" }),
  );
  expect(fields.updateSidebarLayout).toHaveBeenCalledOnce();
  expect(onWorkspaceIntent).toHaveBeenCalledOnce();
});

it("shows the root folder for a file at the top", () => {
  const { host } = createHost();
  revealSessionWorkspaceFile(host, "README.md");
  expect(getSessionWorkspace(host).browserPath).toBe("");
});

it.each(["newer navigation", "connection"])(
  "does not change the view of a file after a %s",
  async (change) => {
    const answer = Promise.withResolvers<object>();
    const getFile = vi.fn(async () => answer.promise);
    const { host, fields } = createHost(getFile);
    const opened = openSessionWorkspaceFileView(host, "src/a.ts", "edit");
    await vi.waitFor(() => expect(getFile).toHaveBeenCalled());
    const workspace = getSessionWorkspace(host);
    if (change === "connection") {
      fields.connectionEpoch = 2;
    } else {
      workspace.navigationOrder = (workspace.navigationOrder ?? 0) + 1;
    }
    answer.resolve({
      sessionKey: "agent:main:files",
      file: { path: "src/a.ts", name: "a.ts", kind: "read", missing: false, content: "text" },
    });
    await opened;
    expect(workspace.previews.every(({ navigation }) => navigation === undefined)).toBe(true);
  },
);

it("opens a file of the workspace for editing", async () => {
  const { host } = createHost(async () => ({
    sessionKey: "agent:main:files",
    file: {
      path: "src/a.ts",
      workspacePath: "src/a.ts",
      name: "a.ts",
      kind: "read",
      missing: false,
      previewKind: "text",
      contentEncoding: "utf8",
      content: "text",
    },
  }));
  await openSessionWorkspaceFileView(host, "src/a.ts", "edit");
  const [preview] = getSessionWorkspace(host).previews;
  expect(preview?.content.kind).toBe("file");
  expect(preview?.navigation).toEqual({ view: { file: preview?.content, view: "edit" } });
});

it("closes an attachment in the workspace and everything else in the detail slot", () => {
  expect(detailCloseSlot({ kind: "attachment", title: "a" })).toBe("workspace");
  expect(detailCloseSlot({ kind: "markdown", content: "" })).toBe("detail");
});
