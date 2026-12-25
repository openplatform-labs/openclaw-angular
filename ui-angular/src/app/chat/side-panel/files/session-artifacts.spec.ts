/**
 * Ported from ui/src/pages/chat/components/chat-session-workspace-artifacts.test.ts, which needs
 * `node:buffer` and a replaced module.
 */
import { createSessionWorkspaceProps } from "@ui/pages/chat/components/chat-session-workspace-panel.ts";
import {
  clearSessionWorkspacePreviews,
  selectSessionWorkspacePreview,
} from "@ui/pages/chat/components/chat-session-workspace-state.ts";
import { sessionWorkspaceFileLinkProps } from "@ui/pages/chat/components/chat-session-workspace.ts";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { RequestHandler } from "../../../core/adapters/testing/gateway-fixture";
import { toastRecorder } from "../../../pages/chat/composer-state/testing/composer-page";
import { createWorkspaceHost, loadedContent, originClient } from "./testing/workspace-page";

const SESSION = "agent:main:current";
const TICKET = "/api/artifacts/download/connection/ticket";
const MANAGED_ID = "artifact_managed_media_12345678-1234-4234-8234-123456789abc";
const MANAGED_HREF =
  "/api/chat/media/outgoing/agent%3Amain%3Acurrent/12345678-1234-4234-8234-123456789abc/full";
const HTTP_OPTIONS = {
  credentials: "same-origin",
  redirect: "error",
  signal: expect.any(AbortSignal),
};

const fetchMock = vi.fn<typeof fetch>();
beforeEach(async () => {
  // The Blob of jsdom cannot be the body of a native Response.
  const native = await new Response("").blob();
  vi.stubGlobal("Blob", native.constructor);
  fetchMock.mockReset().mockRejectedValue(new TypeError("Unexpected request"));
  vi.stubGlobal("fetch", fetchMock);
  onTestFinished(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
});

const encode = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));
const bytesOf = (data: string) => Uint8Array.from(atob(data), (char) => char.charCodeAt(0));

type ArtifactOptions = { id?: string; title?: string; http?: boolean };
function artifactHost(mimeType: string, data: string, options: ArtifactOptions = {}) {
  const { id = "artifact-1", title = "Unicode artifact", http = false } = options;
  if (http) {
    // Tickets are only used on a secure page.
    vi.stubGlobal("location", new URL("https://control.test"));
  }
  const artifact = {
    id,
    type: mimeType.startsWith("image/") ? "image" : "file",
    mimeType,
    title,
    sizeBytes: atob(data).length,
    download: { mode: http ? ("url" as const) : ("bytes" as const) },
  };
  const request = vi.fn<RequestHandler>(async (method, params) => {
    if (method === "artifacts.list") {
      return { artifacts: [artifact] };
    }
    const overHttp = (params as { transport?: string }).transport === "http";
    return { artifact, ...(http && overHttp ? { url: TICKET } : { data, encoding: "base64" }) };
  });
  const host = createWorkspaceHost({
    sessionKey: SESSION,
    client: originClient(request),
    resourceBasePath: "/mount",
  });
  const downloads = () => request.mock.calls.filter(([method]) => method === "artifacts.download");
  const openLink = (href: string) =>
    sessionWorkspaceFileLinkProps(host, null, undefined).onOpenManagedArtifact(href);
  return { artifact, request, host, downloads, openLink };
}

async function savedBytes(download: (signal: AbortSignal) => Promise<unknown>) {
  const result = await download(new AbortController().signal);
  if (!result || typeof result !== "object" || !("blob" in result)) {
    throw new Error("Expected the bytes of the file");
  }
  // SAFETY: the download answers with a file name beside its bytes.
  const { blob, filename } = result as { blob: Blob; filename: string };
  return { bytes: new Uint8Array(await blob.arrayBuffer()), filename };
}

describe("a link to a saved attachment", () => {
  it("asks an offline reader to reconnect, without a request", async () => {
    const toasts = toastRecorder();
    const { host, request, openLink } = artifactHost("application/json", "", { id: MANAGED_ID });
    host.connected = false;
    openLink(MANAGED_HREF);
    await vi.waitFor(() =>
      expect(toasts()).toEqual([
        expect.objectContaining({
          message:
            "OpenClaw isn’t connected to the Gateway. Open the attachment again once you’re connected.",
          severity: "error",
        }),
      ]),
    );
    expect(request).not.toHaveBeenCalled();
  });

  it("uses the tab that already shows the same saved file", async () => {
    const { host, openLink } = artifactHost("application/json", btoa('{"original":true}'), {
      id: MANAGED_ID,
    });
    createSessionWorkspaceProps(host).onOpenArtifact(MANAGED_ID);
    await loadedContent(host);
    const original = host.sessionWorkspaceState!.previews[0]!;
    openLink(MANAGED_HREF);
    await host.sessionWorkspaceState!.previews.at(-1)!.readResult;
    expect(host.sessionWorkspaceState!.previews).toEqual([original]);
    expect(original.content).toMatchObject({ kind: "file", content: '{"original":true}' });
  });

  it.each(["missing", "foreign", "malformed", "denied"])(
    "stays unavailable when it is %s, without selecting other bytes",
    async (condition) => {
      const { host, request, downloads, openLink } = artifactHost(
        "application/json",
        btoa('{"original":true}'),
        { id: condition === "missing" ? "artifact-1" : MANAGED_ID },
      );
      if (condition === "denied") {
        request.mockRejectedValueOnce(new Error("Access denied"));
      }
      const href =
        condition === "foreign"
          ? MANAGED_HREF.replace("current", "other")
          : condition === "malformed"
            ? MANAGED_HREF.replace("/full", "/invalid")
            : MANAGED_HREF;
      expect(openLink(href)).toBe(true);
      const preview = host.sessionWorkspaceState!.previews[0]!;
      await preview.readResult;
      expect(preview.content).toMatchObject({
        kind: "unavailable",
        message:
          condition === "denied"
            ? "Access denied"
            : "This attachment isn’t available in this session. If you can reply, ask for a new copy here.",
      });
      expect(downloads()).toEqual([]);
      expect(openLink(`https://other.test${MANAGED_HREF}`)).toBe(false);
    },
  );

  it.each(["close", "connection"])("does not open after a change (%s)", async (retirement) => {
    const { host, artifact, request, downloads, openLink } = artifactHost(
      "application/json",
      btoa('{"original":true}'),
      { id: MANAGED_ID },
    );
    const metadata = Promise.withResolvers<unknown>();
    request.mockReturnValueOnce(metadata.promise);
    openLink(MANAGED_HREF);
    const preview = host.sessionWorkspaceState!.previews[0]!;
    await vi.waitFor(() => expect(request).toHaveBeenCalled());
    if (retirement === "close") {
      clearSessionWorkspacePreviews(host);
    } else {
      host.connectionEpoch += 1;
      createSessionWorkspaceProps(host);
    }
    metadata.resolve({ artifacts: [artifact] });
    await preview.readResult;
    expect(host.sessionWorkspaceState!.previews).toEqual([]);
    expect(downloads()).toEqual([]);
  });
});

describe("a file that the agent made", () => {
  it.each([false, true])(
    "gets a new ticket for its download after the first expired (HTTP fails: %s)",
    async (httpFails) => {
      const { host, artifact, request } = artifactHost("application/zip", "UEsAAQ==", {
        title: "archive.zip",
        http: true,
      });
      let ticket = 0;
      request.mockImplementation(async (_method, params) => ({
        artifact,
        ...((params as { transport?: string }).transport === "http"
          ? {
              url: `${TICKET}-${++ticket}`,
              expiresAt: new Date(Date.now() + 300_000).toISOString(),
            }
          : { encoding: "base64", data: "UEsAAQ==" }),
      }));
      const props = createSessionWorkspaceProps(host);
      props.onOpenArtifact("artifact-1");
      const content = await loadedContent(host);
      if (content.kind !== "attachment" || !content.file) {
        throw new Error("Expected a download");
      }
      expect(fetchMock).not.toHaveBeenCalled();
      const bytes = new Uint8Array([80, 75, 0, 1]);
      if (!httpFails) {
        fetchMock.mockResolvedValue(
          new Response(bytes, {
            headers: {
              "Content-Type": "application/zip",
              "Content-Disposition": 'attachment; filename="archive.zip"',
            },
          }),
        );
      }
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(Date.now() + 360_000);
      props.onOpenArtifact("artifact-1");
      const saved = await savedBytes(content.file.download);
      expect(saved).toEqual({ bytes, filename: "archive.zip" });
      expect(fetchMock).toHaveBeenCalledExactlyOnceWith(`/mount${TICKET}-2`, HTTP_OPTIONS);
    },
  );

  it.each([
    ["close", "image/png", "image"],
    ["background", "image/png", "image"],
    ["close", "text/csv", "file"],
    ["background", "text/csv", "file"],
  ] as const)(
    "ends its transfer only when its tab is closed (%s, %s)",
    async (retirement, mimeType, kind) => {
      const { host, artifact, request } = artifactHost(mimeType, "", { http: true });
      request.mockResolvedValue({
        artifact: { ...artifact, id: `managed-${retirement}-${kind}`, sizeBytes: 11 },
        url: "/api/chat/media/outgoing/agent%3Amain%3Acurrent/lifecycle/full?mediaTicket=fixture",
      });
      const urls = { createObjectURL: vi.fn(() => "blob:managed"), revokeObjectURL: vi.fn() };
      vi.stubGlobal("URL", Object.assign(class extends URL {}, urls));
      const transfer = Promise.withResolvers<Response>();
      fetchMock.mockReturnValue(transfer.promise);
      createSessionWorkspaceProps(host).onOpenArtifact("artifact-1");
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
      const signal = fetchMock.mock.calls[0]![1]!.signal!;
      const workspace = host.sessionWorkspaceState!;
      const preview = workspace.previews[0]!;
      if (retirement === "close") {
        clearSessionWorkspacePreviews(host);
      } else {
        selectSessionWorkspacePreview(host, null);
      }
      expect(signal.aborted).toBe(retirement === "close");
      transfer.resolve(new Response("file,bytes\n", { headers: { "Content-Type": mimeType } }));
      await preview.readResult;
      expect(workspace.activePreviewId).toBeNull();
      if (retirement === "close") {
        expect(workspace.previews).toEqual([]);
      } else {
        expect(workspace.previews).toEqual([preview]);
        expect(preview.content.kind).toBe(kind);
      }
    },
  );

  it("can be saved when its image format has no preview, and is not fetched before", async () => {
    const { host, artifact, request } = artifactHost("image/heic", "", {
      title: "photo.heic",
      http: true,
    });
    request.mockResolvedValue({
      artifact,
      url: "/api/chat/media/outgoing/agent%3Amain%3Acurrent/heic/full?mediaTicket=fixture",
    });
    createSessionWorkspaceProps(host).onOpenArtifact("artifact-1");
    const content = await loadedContent(host);
    expect(fetchMock).not.toHaveBeenCalled();
    if (content.kind !== "attachment" || !content.file) {
      throw new Error("Expected a download");
    }
    const bytes = new Uint8Array([0, 1, 2, 3]);
    fetchMock.mockResolvedValue(new Response(bytes));
    expect((await savedBytes(content.file.download)).bytes).toEqual(bytes);
  });

  it("takes the title of the listing and then of the file, in the same tab", async () => {
    const { host, artifact, request } = artifactHost("image/png", "iVBORw0KGgo=", {
      title: "resolved-image.png",
    });
    const props = createSessionWorkspaceProps(host);
    const workspace = host.sessionWorkspaceState!;
    workspace.list = {
      sessionKey: SESSION,
      files: [],
      artifacts: [{ ...artifact, title: "listed-image.png" }],
    };
    props.onOpenArtifact("artifact-1");
    const preview = workspace.previews[0]!;
    expect(preview.label).toBe("listed-image.png");
    await loadedContent(host);
    props.onOpenArtifact("artifact-1");
    expect(workspace.previews).toEqual([preview]);
    expect(preview).toMatchObject({ label: "resolved-image.png", id: "artifact:artifact-1" });
    expect(request).toHaveBeenCalledOnce();
  });

  it.each([
    ["text/plain; charset=utf-8", "Résumé 東京 🦀", true, undefined, ""],
    ["application/json", JSON.stringify("Résumé 東京 🦀"), false, "Report", "json"],
    ["image/svg+xml", '<svg xmlns="http://www.w3.org/2000/svg"/>', false, "preview.svg", ""],
  ] as const)("shows %s as text", async (mimeType, source, http, title, language) => {
    const data = encode(source);
    fetchMock.mockResolvedValue(
      new Response(bytesOf(data), {
        headers: {
          "Content-Type": mimeType,
          "Content-Disposition": 'attachment; filename="artifact"',
        },
      }),
    );
    const { host } = artifactHost(mimeType, data, { http, ...(title ? { title } : {}) });
    createSessionWorkspaceProps(host).onOpenArtifact("artifact-1");
    expect(await loadedContent(host)).toMatchObject({
      kind: "file",
      name: title ?? "Unicode artifact",
      content: source,
      rawText: source,
      mimeType,
      language,
    });
    expect(fetchMock.mock.calls).toEqual(http ? [[`/mount${TICKET}`, HTTP_OPTIONS]] : []);
  });

  it("shows an image from its bytes", async () => {
    const data = "iVBORw0KGgo=";
    const { host } = artifactHost("image/png", data, { title: "preview.png" });
    createSessionWorkspaceProps(host).onOpenArtifact("artifact-1");
    expect(await loadedContent(host)).toMatchObject({
      kind: "image",
      mimeType: "image/png",
      src: `data:image/png;base64,${data}`,
      title: "preview.png",
      file: { artifactId: "artifact-1", download: expect.any(Function) },
    });
  });

  it("is not replaced by a page that a proxy sends for it", async () => {
    const source = "<h1>Actual artifact</h1>";
    fetchMock.mockResolvedValue(
      new Response("<html><body>Control UI application</body></html>", {
        headers: {
          "Content-Type": "text/html",
          "Content-Disposition": 'inline; filename="index.html"',
        },
      }),
    );
    const { host } = artifactHost("text/html", encode(source), {
      http: true,
      title: "report.html",
    });
    createSessionWorkspaceProps(host).onOpenArtifact("artifact-1");
    expect(await loadedContent(host)).toMatchObject({
      kind: "file",
      name: "report.html",
      rawText: source,
    });
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(`/mount${TICKET}`, HTTP_OPTIONS);
  });
});
