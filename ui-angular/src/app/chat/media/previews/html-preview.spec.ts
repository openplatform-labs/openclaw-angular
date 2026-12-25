import type {
  SessionsFilesAssetsResult,
  SessionsFilesPreviewResult,
} from "@openclaw/gateway-protocol";
import { bumpCanvasWidgetFrameConnectionGeneration } from "@ui/lib/chat/canvas-widget-frame-generation.ts";
import { WIDGET_LOAD_TIMEOUT_MS } from "@ui/lib/widget-sandbox-host.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  documentTransfer,
  mountHtmlPreview,
  postToPage,
  previewClient,
  previewDocument,
  previewHtml,
  proxyReady,
} from "./testing/html-preview-fixture";

const previewSandboxPath = "/__openclaw__/file-preview/connection/grant-1/report/preview.html";
const cspHtml =
  '<meta http-equiv="Content-Security-Policy" content="script-src \'self\'"><script defer src="app.js"></script>';

const frameOf = (page: ReturnType<typeof mountHtmlPreview>) => {
  const view = page.preview.view();
  if (view.kind !== "frame") {
    throw new Error(`Expected a frame, got ${view.kind}`);
  }
  return view.frame;
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("html preview transport", () => {
  it.each([
    {
      name: "ordinary, Unicode, percent-encoded and empty fragments",
      body: '<a href="#section">One</a><a href="#雪">Snow</a><a href="#%E9%9B%AA">Encoded</a><a href="#">Top</a>',
      expected:
        '<a href="about:srcdoc#section">One</a><a href="about:srcdoc#雪">Snow</a><a href="about:srcdoc#%E9%9B%AA">Encoded</a><a href="about:srcdoc#">Top</a>',
    },
    {
      name: "documents with no links",
      body: "<p>雪 &amp; café</p>\r\n",
      expected: "<p>雪 &amp; café</p>\r\n",
    },
  ])("prepares $name only in sandbox display bytes", async ({ body, expected }) => {
    const prefix = "<!DOCTYPE html>\r\n<html><head><title>Report</title></head><body>";
    const suffix = "</body></html>\r\n";
    const html = prefix + body + suffix;
    const request = vi.fn(async () => ({ ...previewDocument, html }));
    const page = mountHtmlPreview(request, { html });
    const transfer = await documentTransfer(await page.frameReady());
    expect(transfer.params["html"]).toBe(prefix + expected + suffix);
    expect(request).toHaveBeenCalledExactlyOnceWith(
      "canvas.document.preview",
      { html },
      { timeoutMs: 30_000 },
    );
  });

  it("prepares noscript with the mode of the replacement frame without reading again", async () => {
    const html = '<!doctype html><body><noscript><a href="#section">Jump</a></noscript></body>';
    const request = vi.fn(async () => ({ ...previewDocument, html }));
    const page = mountHtmlPreview(request, { html });
    let previous: HTMLIFrameElement | undefined;
    for (const embedSandboxMode of ["scripts", "strict", "trusted"] as const) {
      page.update({ embedSandboxMode });
      const frame = await page.frameReady(previous);
      previous = frame;
      const transfer = await documentTransfer(frame);
      expect(transfer.params).toEqual({
        html:
          embedSandboxMode === "strict"
            ? html.replace('href="#section"', 'href="about:srcdoc#section"')
            : html,
        renderId: expect.any(String),
        ...(embedSandboxMode === "strict" ? { allowScripts: false } : {}),
      });
    }
    expect(request).toHaveBeenCalledOnce();
  });

  it("transfers the exact source only after an exact handshake with the sandbox origin", async () => {
    const request = vi.fn(async () => previewDocument);
    const page = mountHtmlPreview(request);
    expect(page.preview.view().kind).toBe("loading");
    const frame = await page.frameReady();
    expect(frame.src).toBe("http://gateway.example:8444/mcp-app-sandbox?frames=none");
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts allow-same-origin allow-forms");
    expect(frame.getAttribute("referrerpolicy")).toBe("origin");
    expect(frame.hasAttribute("srcdoc")).toBe(false);
    expect(frame.title).toBe("example.html");
    expect(page.surface.querySelector("h1, script, style")).toBeNull();
    const post = vi.spyOn(frame.contentWindow!, "postMessage");
    postToPage(frame, proxyReady(frame), { origin: "https://wrong.example" });
    postToPage(frame, proxyReady(frame), { source: window });
    postToPage(frame, { ...proxyReady(frame), params: { sandboxUrl: frame.src + "&old=1" } });
    expect(post).not.toHaveBeenCalled();
    const transfer = await documentTransfer(frame, post);
    expect(transfer).toEqual({
      jsonrpc: "2.0",
      method: "ui/notifications/sandbox-resource-ready",
      params: { html: previewHtml, renderId: expect.any(String) },
    });
    expect(post.mock.calls[0]![1]).toBe("http://gateway.example:8444");
    expect(frameOf(page).rendered()).toBe(false);
    expect(frame.style.visibility).toBe("hidden");
    postToPage(frame, {
      method: "ui/notifications/sandbox-resource-loaded",
      params: { renderId: transfer.params["renderId"] },
    });
    expect(frameOf(page).rendered()).toBe(true);
    expect(frame.style.visibility).toBe("");
    page.update({ title: "Changed title" });
    page.flush();
    expect(page.frame()).toBe(frame);
    expect(frame.title).toBe("Changed title");
    expect(request).toHaveBeenCalledOnce();
  });

  it("loads assets from the owning session and counts omissions", async () => {
    const html = '<img src="a.png"><img src="missing.png"><a href="#section">Jump</a>';
    const assets: SessionsFilesAssetsResult = {
      assets: [
        { ref: "a.png", mimeType: "image/png", content: "YQ==" },
        { ref: "missing.png", error: "outside_session_boundary" },
      ],
    };
    const request = vi.fn(async (method: string) =>
      method === "canvas.document.preview" ? { ...previewDocument, html } : assets,
    );
    const page = mountHtmlPreview(request, {
      html,
      sessionFileSource: {
        sessionKey: "agent:sender:main",
        agentId: "sender",
        path: "/sender/report/index.html",
      },
    });
    const transfer = await documentTransfer(await page.frameReady());
    expect(transfer.params["html"]).toBe(
      '<img src="data:image/png;base64,YQ=="><img src="missing.png"><a href="about:srcdoc#section">Jump</a>',
    );
    expect(request.mock.calls[1]).toEqual([
      "sessions.files.assets",
      {
        sessionKey: "agent:sender:main",
        agentId: "sender",
        path: "/sender/report/index.html",
        refs: ["a.png", "missing.png"],
      },
    ]);
    expect(frameOf(page).omittedAssets()).toBe(1);
  });

  it("inlines the resources of a Gateway document", async () => {
    const html = '<img src="chart.svg">';
    const request = vi.fn(async () => ({ ...previewDocument, html }));
    const fetchAsset = vi.fn(
      async (_url: URL) => new Response("<svg/>", { headers: { "content-type": "image/svg+xml" } }),
    );
    vi.stubGlobal("fetch", fetchAsset);
    const page = mountHtmlPreview(request, {
      html,
      assetBaseUrl: "/__openclaw__/canvas/documents/cv/index.html",
    });
    const transfer = await documentTransfer(await page.frameReady());
    expect(transfer.params["html"]).toBe(`<img src="data:image/svg+xml;base64,${btoa("<svg/>")}">`);
    expect(request).toHaveBeenCalledOnce();
    expect(fetchAsset.mock.calls[0]?.[0]).toMatchObject({
      pathname: "/__openclaw__/canvas/documents/cv/chart.svg",
    });
  });

  it("retires an asset response when the same document moves to another owner", async () => {
    const html = '<img src="a.png">';
    const oldAssets = Promise.withResolvers<SessionsFilesAssetsResult>();
    const oldRequested = Promise.withResolvers<void>();
    const request = vi.fn(async (method: string, params: unknown) => {
      if (method === "canvas.document.preview") {
        return { ...previewDocument, html };
      }
      if ((params as { sessionKey?: string }).sessionKey === "agent:old:main") {
        oldRequested.resolve();
        return oldAssets.promise;
      }
      return { assets: [{ ref: "a.png", mimeType: "image/png", content: "Yg==" }] };
    });
    const path = "/report/index.html";
    const page = mountHtmlPreview(request, {
      html,
      sessionFileSource: { sessionKey: "agent:old:main", path },
    });
    const oldFrame = await page.frameReady();
    await oldRequested.promise;
    const oldPost = vi.spyOn(oldFrame.contentWindow!, "postMessage");
    postToPage(oldFrame, proxyReady(oldFrame));
    page.update({ sessionFileSource: { sessionKey: "agent:new:main", path } });
    const newFrame = await page.frameReady(oldFrame);
    oldAssets.resolve({ assets: [{ ref: "a.png", error: "not_found" }] });
    const transfer = await documentTransfer(newFrame);
    expect(transfer.params["html"]).toBe('<img src="data:image/png;base64,Yg==">');
    expect(oldPost).not.toHaveBeenCalled();
    expect(frameOf(page).omittedAssets()).toBe(0);
  });

  it("closes offered ports and lends no widget capability", async () => {
    const request = vi.fn(async () => previewDocument);
    const page = mountHtmlPreview(request);
    const frame = await page.frameReady();
    const post = vi.spyOn(frame.contentWindow!, "postMessage");
    const close = vi.fn();
    const port = { close, postMessage: vi.fn(), start: vi.fn() } as unknown as MessagePort;
    postToPage(frame, { type: "openclaw:widget-prompt-offer" }, { ports: [port] });
    postToPage(frame, { type: "openclaw:widget-bridge-port-offer" }, { ports: [port] });
    postToPage(frame, { type: "openclaw:widget-runtime-error", message: "Script failed" });
    postToPage(frame, { type: "openclaw:widget-bridge-ready" });
    postToPage(frame, { type: "openclaw:widget-prompt", prompt: "Run tools" });
    expect(close).toHaveBeenCalledTimes(2);
    expect(post).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledOnce();
    const sibling = document.createElement("iframe");
    document.body.append(sibling);
    postToPage(
      frame,
      { type: "openclaw:widget-prompt-offer" },
      { source: sibling.contentWindow!, ports: [port] },
    );
    sibling.remove();
    expect(close).toHaveBeenCalledTimes(2);
  });

  it("revokes the transport before a strict replacement and never trusts the app origin", async () => {
    const request = vi.fn(async () => previewDocument);
    const page = mountHtmlPreview(request);
    const frame = await page.frameReady();
    const post = vi.spyOn(frame.contentWindow!, "postMessage");
    page.update({ embedSandboxMode: "strict" });
    postToPage(frame, proxyReady(frame));
    expect(post).not.toHaveBeenCalled();
    const strict = await page.frameReady(frame);
    expect(strict.getAttribute("sandbox")).toBe("allow-scripts allow-same-origin allow-forms");
    expect(strict.hasAttribute("srcdoc")).toBe(false);
    expect(strict.src).toBe(frame.src);
    const transfer = await documentTransfer(strict);
    expect(transfer.params).toEqual({
      html: previewHtml,
      renderId: expect.any(String),
      allowScripts: false,
    });
    frame.dispatchEvent(new Event("error"));
    page.flush();
    expect(page.frame()).toBe(strict);
    expect(page.error()).toBeNull();
    page.update({ embedSandboxMode: "trusted" });
    const trusted = await page.frameReady(strict);
    expect(trusted.src).toBe(frame.src);
    expect(trusted.getAttribute("sandbox")).toBe("allow-scripts allow-same-origin allow-forms");
    expect(request).toHaveBeenCalledOnce();
  });

  it.each([8443, Number.NaN])(
    "rejects invalid or Gateway-origin sandbox metadata (%s)",
    async (sandboxPort) => {
      const page = mountHtmlPreview(vi.fn(async () => ({ ...previewDocument, sandboxPort })));
      await vi.waitFor(() =>
        expect(page.error()?.message).toContain("Sandbox host URL is invalid"),
      );
      expect(page.frame()).toBeNull();
    },
  );

  it.each(["html", "identity", "client", "generation", "disconnect"])(
    "rejects an old answer after the %s changes",
    async (change) => {
      const pending = Promise.withResolvers<unknown>();
      const request = vi
        .fn<() => Promise<unknown>>(async () => previewDocument)
        .mockReturnValueOnce(pending.promise);
      const page = mountHtmlPreview(request);
      await vi.waitFor(() => {
        page.flush();
        expect(request).toHaveBeenCalledOnce();
      });
      if (change === "html") {
        page.update({ html: "<p>new</p>" });
      } else if (change === "identity") {
        page.update({ sourceIdentity: "next.html" });
      } else if (change === "client") {
        page.fixture.mutate({ client: previewClient(vi.fn(async () => previewDocument)) });
      } else if (change === "generation") {
        bumpCanvasWidgetFrameConnectionGeneration();
        page.fixture.mutate({});
      } else {
        page.fixture.mutate({ phase: "offline" });
      }
      pending.resolve({ ...previewDocument, html: "<p>STALE</p>" });
      await page.settle();
      if (change === "disconnect") {
        expect(page.frame()).toBeNull();
        expect(page.error()).not.toBeNull();
      } else {
        const transfer = await documentTransfer(await page.frameReady());
        expect(transfer.params["html"]).toBe(previewHtml);
      }
    },
  );

  it("ignores the mounted frame of a retired connection before its replacement renders", async () => {
    const page = mountHtmlPreview();
    const frame = await page.frameReady();
    const post = vi.spyOn(frame.contentWindow!, "postMessage");
    bumpCanvasWidgetFrameConnectionGeneration();
    postToPage(frame, proxyReady(frame));
    expect(post).not.toHaveBeenCalled();
    page.fixture.mutate({});
    expect(await page.frameReady(frame)).not.toBe(frame);
  });

  it("keeps failures terminal until retry or a replacement frame mode", async () => {
    const request = vi
      .fn<() => Promise<unknown>>(async () => previewDocument)
      .mockRejectedValueOnce(new Error("Preview denied"));
    const page = mountHtmlPreview(request);
    await vi.waitFor(() => expect(page.error()?.message).toContain("Preview denied"));
    page.update({ title: "Again" });
    await page.settle();
    expect(request).toHaveBeenCalledOnce();
    page.preview.retry();
    const frame = await page.frameReady();
    frame.dispatchEvent(new Event("error"));
    expect(page.error()).not.toBeNull();
    expect(page.frame()).toBeNull();
    page.update({ title: "Again and again" });
    await page.settle();
    expect(request).toHaveBeenCalledTimes(2);
    page.update({ embedSandboxMode: "strict" });
    const replacement = await page.frameReady(frame);
    expect(page.error()).toBeNull();
    expect(request).toHaveBeenCalledTimes(2);
    replacement.dispatchEvent(new Event("error"));
    expect(page.error()).not.toBeNull();
    page.preview.retry();
    await page.frameReady(replacement);
    expect(request).toHaveBeenCalledTimes(3);
  });

  it.each([
    ["an inferred remote origin", undefined, true],
    ["an explicit origin", "https://sbx.example", false],
  ])("offers routing help only for %s", async (_name, sandboxOrigin, unreachable) => {
    const readyTimers: (() => void)[] = [];
    const realSetTimeout = window.setTimeout.bind(window);
    vi.spyOn(window, "setTimeout").mockImplementation(((fn: () => void, delay?: number) => {
      if (delay === WIDGET_LOAD_TIMEOUT_MS) {
        readyTimers.push(fn);
        return 0;
      }
      return realSetTimeout(fn, delay);
    }) as typeof window.setTimeout);
    const page = mountHtmlPreview(vi.fn(async () => ({ ...previewDocument, sandboxOrigin })));
    await page.frameReady();
    await vi.waitFor(() => expect(readyTimers.length).toBeGreaterThan(0));
    readyTimers.forEach((fire) => fire());
    await vi.waitFor(() => expect(page.error()?.unreachable).toBe(unreachable));
  });
});

describe("html previews with their own policy", () => {
  const fileSource = {
    sessionKey: "agent:old:main",
    path: "/report/index.html",
    messageEntryId: "entry",
  };

  it.each(["close", "mode", "source", "client", "retry"])(
    "releases a preview grant through its original owner on %s",
    async (change) => {
      let issued = 0;
      const request = vi.fn(async (method: string, _params: unknown) => {
        if (method === "canvas.document.preview") {
          return { ...previewDocument, html: cspHtml };
        }
        if (method === "sessions.files.preview") {
          const previewId = `grant-${++issued}`;
          return {
            status: "ready",
            html: cspHtml,
            omitted: 0,
            previewId,
            sandboxPath: previewSandboxPath.replace("grant-1", previewId),
          };
        }
        return { released: true };
      });
      const page = mountHtmlPreview(request, { html: cspHtml, sessionFileSource: fileSource });
      const frame = await page.frameReady();
      expect(frame.src).toBe(`http://gateway.example:8444${previewSandboxPath}`);
      const transfer = await documentTransfer(frame);
      expect(transfer.params["html"]).toBe(cspHtml);
      expect(request.mock.calls[1]?.slice(0, 2)).toEqual([
        "sessions.files.preview",
        { ...fileSource, html: cspHtml, allowScripts: true },
      ]);
      if (change === "close") {
        page.close();
        expect(page.frame()).toBeNull();
      } else if (change === "mode") {
        page.update({ embedSandboxMode: "strict" });
      } else if (change === "source") {
        page.update({ sessionFileSource: { ...fileSource, sessionKey: "agent:new:main" } });
      } else if (change === "client") {
        page.fixture.mutate({
          client: previewClient((method) =>
            method === "canvas.document.preview"
              ? { ...previewDocument, html: cspHtml }
              : { status: "unsupported", html: cspHtml, omitted: 0 },
          ),
        });
      } else {
        frame.dispatchEvent(new Event("error"));
        expect(page.error()).not.toBeNull();
        page.preview.retry();
      }
      const releases = () =>
        request.mock.calls.filter(([method]) => method === "sessions.files.preview.release");
      await vi.waitFor(() => {
        if (change !== "close") {
          page.flush();
        }
        expect(releases()).toHaveLength(1);
      });
      expect(releases()[0]?.[1]).toEqual({ ...fileSource, previewId: "grant-1" });
      if (change === "mode") {
        const strict = await page.frameReady(frame);
        expect(strict.src).toContain("grant-2");
        const strictTransfer = await documentTransfer(strict);
        expect(strictTransfer.params).toMatchObject({ html: cspHtml, allowScripts: false });
      }
    },
  );

  it.each(["client", "mode", "close"])(
    "releases a late grant after a %s replacement before creating its frame",
    async (change) => {
      const pending = Promise.withResolvers<SessionsFilesPreviewResult>();
      let requested = false;
      const request = vi.fn(async (method: string, _params: unknown) => {
        if (method === "canvas.document.preview") {
          return { ...previewDocument, html: cspHtml };
        }
        if (method === "sessions.files.preview") {
          if (requested) {
            return { status: "unsupported", html: cspHtml, omitted: 0 };
          }
          requested = true;
          return pending.promise;
        }
        return { released: true };
      });
      const page = mountHtmlPreview(request, { html: cspHtml, sessionFileSource: fileSource });
      await vi.waitFor(() => {
        page.flush();
        expect(requested).toBe(true);
      });
      expect(page.frame()).toBeNull();
      const replacementRequest = vi.fn((method: string) =>
        method === "canvas.document.preview"
          ? { ...previewDocument, html: cspHtml }
          : { status: "unsupported", html: cspHtml, omitted: 0 },
      );
      if (change === "client") {
        page.fixture.mutate({ client: previewClient(replacementRequest) });
      } else if (change === "mode") {
        page.update({ embedSandboxMode: "strict" });
      } else {
        page.close();
      }
      pending.resolve({
        status: "ready",
        html: "<p>Retired</p>",
        omitted: 0,
        previewId: "late",
        sandboxPath: previewSandboxPath,
      });
      await vi.waitFor(() =>
        expect(
          request.mock.calls.filter(([method]) => method === "sessions.files.preview.release"),
        ).toEqual([["sessions.files.preview.release", { ...fileSource, previewId: "late" }]]),
      );
      if (change === "close") {
        expect(page.frame()).toBeNull();
      } else {
        const frame = await page.frameReady();
        expect(frame.src).toBe("http://gateway.example:8444/mcp-app-sandbox?frames=none");
        const transfer = await documentTransfer(frame);
        expect(transfer.params["html"]).toBe(cspHtml);
      }
      expect(replacementRequest.mock.calls.flat()).not.toContain("sessions.files.preview.release");
    },
  );

  it("releases the grant when its sandbox URL fails isolation validation", async () => {
    const request = vi.fn(async (method: string, _params: unknown) =>
      method === "canvas.document.preview"
        ? { ...previewDocument, html: cspHtml }
        : method === "sessions.files.preview"
          ? {
              status: "ready",
              html: cspHtml,
              omitted: 0,
              previewId: "invalid",
              sandboxPath: "https://other.example/preview.html",
            }
          : { released: true },
    );
    const page = mountHtmlPreview(request, { html: cspHtml, sessionFileSource: fileSource });
    await vi.waitFor(() => expect(page.error()?.message).toContain("Sandbox host URL is invalid"));
    expect(request.mock.calls.at(-1)?.slice(0, 2)).toEqual([
      "sessions.files.preview.release",
      { ...fileSource, previewId: "invalid" },
    ]);
    expect(page.frame()).toBeNull();
  });

  it("prepares in-page links for an unsupported policy and says so", async () => {
    const html =
      '<meta http-equiv="Content-Security-Policy" content="script-src https://example.test"><script src="app.js"></script><a href="#details">Details</a><a target="_blank" href="#details">Other</a><a download href="#details">Download</a>';
    const request = vi.fn(async (method: string) =>
      method === "canvas.document.preview"
        ? { ...previewDocument, html }
        : { status: "unsupported", html, omitted: 0 },
    );
    const page = mountHtmlPreview(request, { html, sessionFileSource: fileSource });
    const transfer = await documentTransfer(await page.frameReady());
    expect(transfer.params["html"]).toBe(
      html.replace('<a href="#details">', '<a href="about:srcdoc#details">'),
    );
    expect(frameOf(page).cspUnsupported).toBe(true);
    expect(request.mock.calls.map(([method]) => method)).toEqual([
      "canvas.document.preview",
      "sessions.files.preview",
    ]);
  });

  it.each([false, true])(
    "limits attachments only when they need relative assets (%s)",
    async (relative) => {
      const html =
        '<meta http-equiv="Content-Security-Policy" content="default-src none">' +
        (relative ? '<img src="image.png">' : "<p>Self-contained</p>");
      const request = vi.fn(async () => ({ ...previewDocument, html }));
      const page = mountHtmlPreview(request, { html });
      const transfer = await documentTransfer(await page.frameReady());
      expect(transfer.params["html"]).toBe(html);
      expect(frameOf(page).cspUnsupported).toBe(relative);
      expect(request).toHaveBeenCalledOnce();
    },
  );

  it("bootstraps ordinary previews but keeps file grants on their own origin", async () => {
    const shell = "<p>Trusted shell</p>";
    const origin = "https://sbx--5hc3teeyegqctvmnit76geymerpsvbtq.crabd.xyz";
    const document = { ...previewDocument, sandboxOrigin: origin, sandboxShellHtml: shell };
    const bootstrap = {
      method: "ui/notifications/sandbox-bootstrap-ready",
      params: { version: 1 },
    };
    const page = mountHtmlPreview(vi.fn(async () => document));
    const frame = await page.frameReady();
    const post = vi.spyOn(frame.contentWindow!, "postMessage");
    postToPage(frame, bootstrap);
    expect(post).toHaveBeenCalledWith(
      {
        jsonrpc: "2.0",
        method: "ui/notifications/sandbox-bootstrap-shell",
        params: { html: shell },
      },
      origin,
    );
    page.close();

    const file = mountHtmlPreview(
      vi.fn(async (method: string) =>
        method === "canvas.document.preview"
          ? { ...document, html: cspHtml }
          : {
              status: "ready",
              html: cspHtml,
              omitted: 0,
              sandboxPath: previewSandboxPath,
              sandboxOrigin: "https://files.example",
            },
      ),
      { html: cspHtml, sessionFileSource: fileSource },
    );
    const fileFrame = await file.frameReady();
    expect(fileFrame.src).toBe("https://files.example" + previewSandboxPath);
    const filePost = vi.spyOn(fileFrame.contentWindow!, "postMessage");
    postToPage(fileFrame, bootstrap);
    expect(filePost).not.toHaveBeenCalled();
  });
});
