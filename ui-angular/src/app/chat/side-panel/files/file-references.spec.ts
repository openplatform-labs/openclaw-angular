/** Ported from ui/src/pages/chat/components/chat-session-workspace-reference.test.ts. */
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import type { SessionWorkspaceGetResult, SessionWorkspaceListResult } from "@ui/api/types.ts";
import type { SessionCapability } from "@ui/lib/sessions/index.ts";
import { readFileDraft, setFileDraft } from "@ui/pages/chat/components/chat-file-drafts.ts";
import { createSessionWorkspaceProps } from "@ui/pages/chat/components/chat-session-workspace-panel.ts";
import type { SessionWorkspaceHost } from "@ui/pages/chat/components/chat-session-workspace-types.ts";
import { openSessionWorkspaceFile } from "@ui/pages/chat/components/chat-session-workspace.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { gatewayHello, type RequestHandler } from "../../../core/adapters/testing/gateway-fixture";
import {
  createWorkspaceHost,
  loadedContent,
  originClient,
  sessionCapability,
} from "./testing/workspace-page";

type GetFile = SessionCapability["getFile"];
type FileFields = SessionWorkspaceGetResult["file"];
type SearchEntries = Pick<
  NonNullable<SessionWorkspaceListResult["browser"]>,
  "entries" | "truncated"
>;
const SESSION = "agent:main:current";

const workspaceFile = (path: string, fields: Partial<FileFields> = {}): FileFields => ({
  path,
  name: path.split(/[\\/]/).at(-1)!,
  kind: "read",
  missing: false,
  ...fields,
});
const textFile = (path: string, content: string, fields: Partial<FileFields> = {}): FileFields =>
  workspaceFile(path, { previewKind: "text", contentEncoding: "utf8", content, ...fields });

function referenceHost(sessions: Parameters<typeof sessionCapability>[0]) {
  const request = vi.fn<RequestHandler>(async (method) =>
    method === "sessions.files.download"
      ? { url: "/api/artifacts/download/connection/ticket", filename: "REPORT.md" }
      : { artifacts: [] },
  );
  const host = createWorkspaceHost({
    sessionKey: SESSION,
    client: originClient(request),
    hello: gatewayHello(["sessions.files.list", "sessions.files.set"]),
    sessions: sessionCapability(sessions),
  });
  const downloads = () =>
    request.mock.calls
      .filter(([method]) => method === "sessions.files.download")
      .map(([, params]) => params);
  return { host, downloads };
}

const missingFile = () =>
  new GatewayRequestError({
    code: "INVALID_REQUEST",
    message: "session file not found",
    details: { type: "session_file_not_found" },
  });
const tooLarge = (details: Record<string, unknown>) =>
  new GatewayRequestError({
    code: "INVALID_REQUEST",
    message: "session file is too large to preview",
    details: { type: "session_file_too_large", ...details },
  });

const searchListing = (search: string, browser: SearchEntries, root?: string) => ({
  sessionKey: SESSION,
  root,
  files: [],
  browser: { path: "", search, ...browser },
});
const lastContent = (host: SessionWorkspaceHost) =>
  host.sessionWorkspaceState?.previews.at(-1)?.content;

async function loadedFile(host: SessionWorkspaceHost) {
  const content = await loadedContent(host);
  if (content.kind !== "file") {
    throw new Error("Expected a file");
  }
  return content;
}

describe("a file named in the conversation", () => {
  it.each(["application/pdf", "application/octet-stream"])(
    "is previewed only as a PDF and keeps the message for its download (%s)",
    async (mimeType) => {
      const getFile = vi.fn<GetFile>(async (sessionKey) => ({
        sessionKey,
        root: "/original-workspace",
        file: workspaceFile("report.pdf", {
          workspacePath: "reports/report.pdf",
          previewKind: "unsupported",
          mimeType,
          size: 300_000,
        }),
      }));
      const { host, downloads } = referenceHost({ getFile });
      await openSessionWorkspaceFile(host, {
        path: "report.pdf",
        sessionKey: "agent:other:original",
        messageEntryId: "original-message",
      });
      const content = await loadedContent(host);
      expect(content.kind).toBe(mimeType === "application/pdf" ? "attachment" : "markdown");
      if (content.kind !== "attachment" && content.kind !== "markdown") {
        throw new Error("Expected a PDF preview or its fallback");
      }
      expect(content.file).toMatchObject({
        path: "reports/report.pdf",
        absolutePath: "/original-workspace/reports/report.pdf",
        root: "/original-workspace",
      });
      await content.file!.download(new AbortController().signal);
      expect(downloads()).toEqual([
        {
          sessionKey: "agent:other:original",
          agentId: "other",
          path: "/original-workspace/reports/report.pdf",
          messageEntryId: "original-message",
        },
      ]);
    },
  );

  it("is unavailable without an answer of the file service", async () => {
    const getFile = vi.fn<GetFile>(async () => null);
    const listFiles = vi.fn();
    const { host } = referenceHost({ getFile, listFiles });
    void openSessionWorkspaceFile(host, { path: "REPORT.md" });
    await vi.waitFor(() =>
      expect(lastContent(host)).toEqual({
        kind: "unavailable",
        message: "Couldn’t load REPORT.md. Check that the file still exists.",
      }),
    );
    expect(getFile).toHaveBeenCalledExactlyOnceWith(SESSION, "REPORT.md", { agentId: "main" });
    expect(listFiles).not.toHaveBeenCalled();
  });

  it.each([
    { inputPath: "REPORT.md", returnedPath: "labs/output/REPORT.md", search: true },
    { inputPath: "/workspace/src/readme.md", returnedPath: "src/readme.md", search: false },
    { inputPath: "/sandbox/src/readme.md", returnedPath: "src/readme.md", search: false },
  ])(
    "uses the resolved file of $inputPath for every action",
    async ({ inputPath, returnedPath, search }) => {
      const requestPath = `/workspace/${returnedPath}`;
      const name = returnedPath.split("/").at(-1)!;
      const getFile = vi.fn<GetFile>(async (sessionKey, path) => {
        if (path !== requestPath && (search || path !== inputPath)) {
          throw missingFile();
        }
        return {
          sessionKey,
          root: "/workspace",
          file: textFile(returnedPath, "# Text", { workspacePath: returnedPath, hash: "hash" }),
        };
      });
      const listFiles = vi
        .fn()
        .mockResolvedValue(
          searchListing(
            name,
            { entries: [{ path: returnedPath, name, kind: "file" }] },
            "/workspace",
          ),
        );
      const setFile = vi.fn<SessionCapability["setFile"]>(async (sessionKey, path) => ({
        sessionKey,
        file: workspaceFile(path, { workspacePath: path, kind: "modified", hash: "saved-hash" }),
      }));
      const { host, downloads } = referenceHost({ getFile, listFiles, setFile });
      void openSessionWorkspaceFile(host, { path: inputPath });
      const content = await loadedFile(host);
      expect(listFiles.mock.calls).toEqual(
        search ? [[SESSION, { agentId: "main", path: "", search: name }]] : [],
      );
      expect(getFile).toHaveBeenLastCalledWith(SESSION, search ? requestPath : inputPath, {
        agentId: "main",
      });
      expect(content.path).toBe(returnedPath);
      await content.edit!.save({ content: "# Updated", expectedHash: "hash" });
      expect(setFile).toHaveBeenLastCalledWith(SESSION, requestPath, "# Updated", {
        agentId: "main",
        expectedHash: "hash",
      });
      const source = { sessionKey: SESSION, agentId: "main", path: requestPath };
      expect(content.sessionFileSource).toEqual(source);
      await content.download?.(new AbortController().signal);
      expect(downloads()).toEqual([source]);
      await content.edit!.fetchLatest();
      expect(getFile).toHaveBeenLastCalledWith(SESSION, requestPath, { agentId: "main" });
    },
  );

  it("keeps the resolved path of a file that is too large", async () => {
    const nestedPath = "labs/output/REPORT.md";
    const getFile = vi.fn<GetFile>(async (_key, path) => {
      throw path === `/workspace/${nestedPath}` ? tooLarge({ size: 4096 }) : missingFile();
    });
    const listFiles = vi
      .fn()
      .mockResolvedValue(
        searchListing(
          "REPORT.md",
          { entries: [{ path: nestedPath, name: "REPORT.md", kind: "file" }] },
          "/workspace",
        ),
      );
    const { host } = referenceHost({ getFile, listFiles });
    void openSessionWorkspaceFile(host, { path: "REPORT.md" });
    const content = await loadedContent(host);
    if (content.kind !== "markdown") {
      throw new Error("Expected a description of REPORT.md");
    }
    expect(content.fileDownload?.path).toBe(`/workspace/${nestedPath}`);
    expect(content.rawText).toContain(`/workspace/${nestedPath}`);
  });

  it.each<{ label: string; browser: SearchEntries }>([
    {
      label: "several files share the name",
      browser: {
        entries: [
          { path: "a/REPORT.md", name: "REPORT.md", kind: "file" },
          { path: "b/REPORT.md", name: "REPORT.md", kind: "file" },
        ],
      },
    },
    {
      label: "the search was truncated",
      browser: {
        truncated: true,
        entries: [{ path: "a/REPORT.md", name: "REPORT.md", kind: "file" }],
      },
    },
    {
      label: "the match is a directory",
      browser: { entries: [{ path: "a/REPORT.md", name: "REPORT.md", kind: "directory" }] },
    },
  ])("is not guessed when $label", async ({ browser }) => {
    const getFile = vi.fn().mockRejectedValue(missingFile());
    const listFiles = vi.fn().mockResolvedValue(searchListing("REPORT.md", browser, "/workspace"));
    const { host } = referenceHost({ getFile, listFiles });
    void openSessionWorkspaceFile(host, { path: "REPORT.md" });
    await vi.waitFor(() => expect(lastContent(host)?.kind).toBe("unavailable"));
    expect(listFiles).toHaveBeenCalledOnce();
    expect(getFile).toHaveBeenCalledExactlyOnceWith(SESSION, "REPORT.md", { agentId: "main" });
  });

  it("is not searched when it carries a path", async () => {
    const getFile = vi.fn().mockRejectedValue(missingFile());
    const listFiles = vi.fn();
    const { host } = referenceHost({ getFile, listFiles });
    void openSessionWorkspaceFile(host, { path: "labs/output/REPORT.md" });
    await vi.waitFor(() => expect(lastContent(host)?.kind).toBe("unavailable"));
    expect(listFiles).not.toHaveBeenCalled();
  });
});

describe("a link in a document", () => {
  it.each([
    { label: "managed", root: "/workspace", replaced: false },
    { label: "rootless repository", root: undefined, replaced: false },
    { label: "replaced managed", root: "/workspace", replaced: true },
    { label: "replaced rootless repository", root: undefined, replaced: true },
  ])("to a file that is too large stays in its $label source", async ({ root, replaced }) => {
    const source = { workspaceId: "workspace-a", root: root ?? null, fileRoot: root ?? null };
    const requestPath = root ? "/workspace/docs/run.log" : "./docs/run.log";
    const getFile = vi.fn<GetFile>(async (sessionKey, path) => {
      if (path === "docs/README.md") {
        const file = textFile(path, "[Log](run.log)", { workspacePath: path });
        return { sessionKey, root, source, file };
      }
      throw path === requestPath
        ? tooLarge({
            path: "docs/run.log",
            size: 300 * 1024,
            maxPreviewBytes: 256 * 1024,
            ...(root ? { root } : {}),
            source: { ...source, workspaceId: replaced ? "workspace-b" : "workspace-a" },
          })
        : missingFile();
    });
    const { host, downloads } = referenceHost({ getFile });
    await openSessionWorkspaceFile(host, { path: "docs/README.md" });
    const document = await loadedFile(host);
    const documentId = host.sessionWorkspaceState?.activePreviewId;
    await openSessionWorkspaceFile(host, { path: "run.log", relativeTo: document });
    if (replaced) {
      expect(host.sessionWorkspaceState?.error).toContain("The document’s workspace changed");
      expect(host.sessionWorkspaceState?.activePreviewId).toBe(documentId);
      expect(await loadedContent(host)).toBe(document);
      expect(host.sessionWorkspaceState?.previews).toHaveLength(1);
      return;
    }
    expect(host.sessionWorkspaceState?.error).toBeNull();
    const content = await loadedContent(host);
    if (content.kind !== "markdown" || !content.fileDownload) {
      throw new Error("Expected a description with a download");
    }
    expect(content.rawText).toContain("307,200 bytes");
    expect(content.fileDownload).toMatchObject({ path: requestPath, name: "run.log" });
    await content.fileDownload.download(new AbortController().signal);
    expect(downloads()).toEqual([{ sessionKey: SESSION, agentId: "main", path: requestPath }]);
  });

  it.each([
    {
      root: undefined,
      document: "./docs\\archive/index.md",
      expected: "./docs\\archive/report.md",
      sibling: "./docs/archive/report.md",
    },
    {
      root: undefined,
      document: "\\\\archive/index.md",
      expected: "./\\\\archive/report.md",
      sibling: "./archive/report.md",
    },
    {
      root: "/work",
      document: "/work/\\\\archive/index.md",
      expected: "/work/\\\\archive/report.md",
      sibling: "/work/archive/report.md",
    },
    {
      root: "/work",
      document: "/work/docs\\archive/index.md",
      expected: "/work/docs\\archive/report.md",
      sibling: "/work/docs/archive/report.md",
    },
  ])(
    "from $document follows a folder with a literal backslash",
    async ({ root, document: documentPath, expected, sibling }) => {
      const source = { workspaceId: "device-folder", root: root ?? null, fileRoot: root ?? null };
      const files: Record<string, string> = {
        [documentPath]: "[Report](report.md)",
        [expected]: "# Literal folder report",
        [sibling]: "# Nested folder report",
      };
      const getFile = vi.fn<GetFile>(async (sessionKey, path) => {
        const content = files[path];
        if (content === undefined) {
          throw missingFile();
        }
        const relative = root ? path.slice(root.length + 1) : path;
        return {
          sessionKey,
          root,
          source,
          file: textFile(relative.replace(/^\.\//, ""), content, { workspacePath: relative }),
        };
      });
      const { host } = referenceHost({ getFile });
      await openSessionWorkspaceFile(host, { path: documentPath });
      const document = await loadedFile(host);
      await openSessionWorkspaceFile(host, { path: "report.md", relativeTo: document });
      expect(getFile).toHaveBeenLastCalledWith(SESSION, expected, expect.anything());
      expect(await loadedContent(host)).toMatchObject({ rawText: "# Literal folder report" });
    },
  );
});

describe("a file chosen in the catalog", () => {
  function rootlessReport(root: { current: boolean }) {
    const getFile = vi.fn<GetFile>(async (sessionKey, path) => {
      const content =
        path === "report.md" && root.current
          ? "# Root"
          : path === "archive/report.md"
            ? "# Archive"
            : undefined;
      if (content === undefined) {
        throw missingFile();
      }
      return { sessionKey, file: textFile(path, content, { workspacePath: path, hash: content }) };
    });
    const listFiles = vi.fn().mockResolvedValue(
      searchListing("report.md", {
        entries: [{ path: "archive/report.md", name: "report.md", kind: "file" }],
      }),
    );
    return { getFile, listFiles };
  }
  const texts = (host: SessionWorkspaceHost) =>
    host.sessionWorkspaceState?.previews.map(({ content }) =>
      content.kind === "file" ? content.rawText : content.kind,
    );
  const shows = (host: SessionWorkspaceHost, text: string) =>
    vi.waitFor(async () => expect((await loadedFile(host)).rawText).toBe(text));

  it.each(["workspace", "session"] as const)(
    "is reported when it is gone, instead of a file of the same name (%s)",
    async (origin) => {
      const { getFile, listFiles } = rootlessReport({ current: false });
      const { host } = referenceHost({ getFile, listFiles });
      createSessionWorkspaceProps(host).onOpenFile("report.md", origin);
      await vi.waitFor(() =>
        expect(lastContent(host)).toEqual({
          kind: "unavailable",
          message: "session file not found",
        }),
      );
      expect(getFile.mock.calls.map(([, path]) => path)).toEqual(["report.md"]);
      expect(listFiles).not.toHaveBeenCalledWith(
        SESSION,
        expect.objectContaining({ search: "report.md" }),
      );
    },
  );

  it("does not replace the draft of another file of the same name", async () => {
    const root = { current: false };
    const { getFile, listFiles } = rootlessReport(root);
    const { host } = referenceHost({ getFile, listFiles });
    await openSessionWorkspaceFile(host, { path: "report.md" });
    const nested = await loadedFile(host);
    expect(nested.rawText).toBe("# Archive");
    const draft = { content: "# Archive draft", expectedHash: "# Archive" };
    setFileDraft(nested, draft);
    onTestFinished(() => setFileDraft(nested, null));
    root.current = true;
    createSessionWorkspaceProps(host).onOpenFile("report.md", "workspace");
    await shows(host, "# Root");
    expect(getFile.mock.lastCall?.[1]).toBe("report.md");
    expect(readFileDraft(nested)).toEqual(draft);
    expect(texts(host)).toEqual(expect.arrayContaining(["# Archive", "# Root"]));
  });

  it("is a request of its own while the conversation searches for the name", async () => {
    const root = { current: false };
    const { getFile, listFiles } = rootlessReport(root);
    const gate = Promise.withResolvers<unknown>();
    listFiles.mockReturnValueOnce(gate.promise);
    const { host } = referenceHost({ getFile, listFiles });
    void openSessionWorkspaceFile(host, { path: "report.md" });
    await vi.waitFor(() => expect(listFiles).toHaveBeenCalledOnce());
    root.current = true;
    createSessionWorkspaceProps(host).onOpenFile("report.md", "workspace");
    await shows(host, "# Root");
    gate.resolve(await rootlessReport(root).listFiles());
    await vi.waitFor(() => expect(texts(host)).toEqual(expect.arrayContaining(["# Root"])));
    expect(getFile.mock.calls.filter(([, path]) => path === "report.md")).toHaveLength(2);
  });

  it("shares the tab of a reference to the same file", async () => {
    const { getFile, listFiles } = rootlessReport({ current: true });
    const { host } = referenceHost({ getFile, listFiles });
    await openSessionWorkspaceFile(host, { path: "report.md" });
    createSessionWorkspaceProps(host).onOpenFile("report.md", "workspace");
    await vi.waitFor(() => expect(getFile).toHaveBeenCalledTimes(2));
    await shows(host, "# Root");
    expect(texts(host)).toEqual(["# Root"]);
    expect(listFiles).not.toHaveBeenCalled();
  });
});
