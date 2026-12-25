import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { SessionWorkspaceGetResult } from "@ui/api/types.ts";
import type { SessionCapability } from "@ui/lib/sessions/index.ts";
import {
  clearWorkspaceTimer,
  getSessionWorkspace,
  sessionWorkspaceForHost,
} from "@ui/pages/chat/components/chat-session-workspace-state.ts";
import type { SessionWorkspaceHost } from "@ui/pages/chat/components/chat-session-workspace-types.ts";
import type { SidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import type { SessionWorkspaceProps } from "@ui/pages/chat/components/chat-sidebar-view-types.ts";
import { onTestFinished, vi } from "vitest";
import {
  createPageInjector,
  gatewayClient,
  type RequestHandler,
} from "../../../../core/adapters/testing/gateway-fixture";
import { createSessionWorkspaceView, type SessionWorkspaceSource } from "../session-workspace";
import { createWorkspaceCatalog } from "../workspace-catalog";

/** Test support only. */
type List = NonNullable<SessionWorkspaceProps["list"]>;
export type WorkspaceFixture = Omit<Partial<SessionWorkspaceProps>, "list"> & {
  list?: Omit<List, "sessionKey">;
};

export function createWorkspace(overrides: WorkspaceFixture = {}): SessionWorkspaceProps {
  return {
    sessionKey: "agent:main:workspace",
    loading: false,
    readResult: overrides.loading ? new Promise<void>(() => {}) : undefined,
    error: null,
    activeId: null,
    filter: "all",
    browserPath: "",
    browserSearch: "",
    onBrowsePath: vi.fn(),
    onRetry: vi.fn(),
    onOpenFile: vi.fn(),
    onSearch: vi.fn(),
    onSetFilter: vi.fn(),
    onOpenArtifact: vi.fn(),
    ...overrides,
    list: overrides.list ? { sessionKey: "agent:main:workspace", ...overrides.list } : null,
  };
}

type WorkspaceFile = List["files"][number];
export function file(path: string, kind: WorkspaceFile["kind"] = "modified"): WorkspaceFile {
  return { path, name: path.split(/[\\/]/).at(-1)!, kind, missing: false };
}

/** Only the parts of the session capability that the files of a session use. */
export function sessionCapability(
  overrides: Partial<Pick<SessionCapability, "listFiles" | "getFile" | "setFile">> = {},
): SessionCapability {
  // SAFETY: the workspace store reads files and the listing of the sessions, nothing else.
  return {
    state: { result: null },
    listFiles: vi.fn(async () => null),
    getFile: vi.fn(async () => null),
    ...overrides,
  } as unknown as SessionCapability;
}

export function createWorkspaceHost(
  overrides: Partial<SessionWorkspaceHost> & { request?: RequestHandler } = {},
): SessionWorkspaceHost {
  const { request = async () => ({ artifacts: [] }), ...fields } = overrides;
  const host: SessionWorkspaceHost = {
    sessionKey: "agent:main:files",
    sessionWorkspaceReadDisabledReason: null,
    connectionEpoch: 1,
    connected: true,
    client: gatewayClient(request),
    sessions: sessionCapability(),
    hello: null,
    sidebarContent: null,
    handleOpenSidebar: vi.fn(),
    agentsList: { defaultId: "main", mainKey: "main", scope: "global", agents: [] },
    ...fields,
  };
  onTestFinished(() => clearWorkspaceTimer(host.sessionWorkspaceState));
  return host;
}

export function textResponse(
  host: SessionWorkspaceHost,
  path: string,
  content: string,
  fields: Partial<SessionWorkspaceGetResult["file"]> = {},
): SessionWorkspaceGetResult {
  return {
    sessionKey: host.sessionKey,
    file: {
      name: path,
      path,
      kind: "read",
      missing: false,
      previewKind: "text",
      contentEncoding: "utf8",
      content,
      ...fields,
    },
  };
}

/** A session with one text file that the Gateway serves. */
export function fileFixture(path: string, content = "OLD", canonical = false) {
  const host = createWorkspaceHost();
  const response = textResponse(host, path, content, canonical ? { workspacePath: path } : {});
  if (canonical) {
    response.root = "/workspace";
  }
  const getFile = vi.fn().mockResolvedValue(response);
  host.sessions.getFile = getFile;
  return { host, response, getFile, workspace: getSessionWorkspace(host) };
}

/** A Gateway on the origin of the page, which may serve downloads. */
export const originClient = (request: RequestHandler) =>
  Object.assign(gatewayClient(request), { gatewayUrl: location.origin.replace(/^http/, "ws") });

/** What the active tab shows, once it is loaded. */
export function loadedContent(host: SessionWorkspaceHost): Promise<SidebarContent> {
  return vi.waitFor(() => {
    const workspace = host.sessionWorkspaceState;
    const content = workspace?.previews.find(
      (entry) => entry.id === workspace.activePreviewId,
    )?.content;
    if (!content || content.kind === "loading" || content.kind === "unavailable") {
      throw new Error("The content is not loaded");
    }
    return content;
  });
}

export function nextWorkspaceUpdate(host: SessionWorkspaceHost): Promise<void> {
  const updated = Promise.withResolvers<void>();
  const stop = sessionWorkspaceForHost(host).subscribe(() => updated.resolve());
  onTestFinished(() => stop());
  return updated.promise.finally(() => stop());
}

/** Elements as a view of the catalog has them. */
export function catalogElements() {
  const root = document.createElement("div");
  const searchField = document.createElement("input");
  const searchButton = document.createElement("button");
  const tree = document.createElement("div");
  const session = document.createElement("div");
  root.append(searchButton, searchField, tree, session);
  document.body.append(root);
  onTestFinished(() => root.remove());
  return { root, searchField, searchButton, tree, session };
}

/** The catalog over fixed or replaceable properties. */
export function mountCatalog(initial: SessionWorkspaceProps, presented = () => true) {
  const injector = createPageInjector();
  const workspace = signal(initial);
  const elements = catalogElements();
  const catalog = createWorkspaceCatalog(
    workspace,
    {
      searchField: () => elements.searchField,
      searchButton: () => elements.searchButton,
      tree: () => elements.tree,
      session: () => elements.session,
    },
    { injector, presented },
  );
  TestBed.tick();
  return {
    catalog,
    workspace,
    elements,
    injector,
    update(patch: Partial<SessionWorkspaceProps>) {
      workspace.update((current) => ({ ...current, ...patch }));
      TestBed.tick();
    },
    close: () => injector.destroy(),
  };
}

/** The catalog of a session, connected to the workspace store. */
export function mountSessionCatalog(
  host: SessionWorkspaceHost,
  options: SessionWorkspaceSource["workspace"] = { expanded: true },
) {
  const injector = createPageInjector();
  const source = signal<SessionWorkspaceSource | null>({ host, workspace: options });
  const view = createSessionWorkspaceView(source, { injector });
  TestBed.tick();
  const elements = catalogElements();
  const catalog = createWorkspaceCatalog(
    () => view()!,
    {
      searchField: () => elements.searchField,
      searchButton: () => elements.searchButton,
      tree: () => elements.tree,
      session: () => elements.session,
    },
    { injector },
  );
  TestBed.tick();
  return { catalog, view, source, elements, injector, close: () => injector.destroy() };
}
