import { ApplicationRef, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { CanvasDocumentViewResult } from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { onTestFinished, vi } from "vitest";
import {
  createGatewayFixture,
  createPageInjector,
} from "../../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../../../core/gateway/gateway.service";
import { createHtmlPreview, type HtmlPreviewSource } from "../html-preview";

/** Test support only. */
export const previewHtml =
  "<!doctype html>\r\n<style>h1{color:red}</style><h1>HTML</h1><script>window.ready=true</script>\n";

export const previewDocument: CanvasDocumentViewResult = {
  html: previewHtml,
  sandboxUrl: "/mcp-app-sandbox?frames=none",
  sandboxPort: 8444,
};

export type PreviewRequest = (method: string, params: unknown, options?: unknown) => unknown;

export const previewClient = (request: PreviewRequest) =>
  // SAFETY: the preview only calls request().
  ({
    request: async (...args: Parameters<PreviewRequest>) => request(...args),
  }) as unknown as GatewayBrowserClient;

export function mountHtmlPreview(
  request: PreviewRequest = vi.fn(async () => previewDocument),
  patch: Partial<HtmlPreviewSource> = {},
) {
  const fixture = createGatewayFixture({ client: previewClient(request) });
  Object.assign(fixture.gateway, { connection: { gatewayUrl: "ws://gateway.example:8443" } });
  const injector = createPageInjector([
    { provide: APPLICATION_GATEWAY, useValue: fixture.gateway },
  ]);
  const source = signal<HtmlPreviewSource>({
    html: previewHtml,
    sourceIdentity: "file:example.html",
    title: "example.html",
    embedSandboxMode: "scripts",
    ...patch,
  });
  const surface = document.createElement("div");
  document.body.append(surface);
  onTestFinished(() => surface.remove());
  const preview = createHtmlPreview(source, () => surface, { injector });
  const settle = () => TestBed.inject(ApplicationRef).whenStable();
  return {
    preview,
    source,
    surface,
    request,
    fixture,
    update: (next: Partial<HtmlPreviewSource>) =>
      source.update((current) => ({ ...current, ...next })),
    close: () => injector.destroy(),
    settle,
    flush: () => TestBed.tick(),
    frame: () => surface.querySelector("iframe"),
    async frameReady(previous?: HTMLIFrameElement) {
      await vi.waitFor(() => {
        TestBed.tick();
        const frame = surface.querySelector("iframe");
        if (!frame || frame === previous) {
          throw new Error("The preview has no new frame yet.");
        }
      });
      return surface.querySelector("iframe")!;
    },
    error() {
      TestBed.tick();
      const view = preview.view();
      return view.kind === "error" ? view : null;
    },
  };
}

export function postToPage(
  frame: HTMLIFrameElement,
  data: unknown,
  options: { source?: Window; origin?: string; ports?: MessagePort[] } = {},
): void {
  window.dispatchEvent(
    new MessageEvent("message", {
      source: options.source ?? frame.contentWindow,
      origin: options.origin ?? new URL(frame.src).origin,
      data,
      ports: options.ports ?? [],
    }),
  );
}

export const proxyReady = (frame: HTMLIFrameElement) => ({
  method: "ui/notifications/sandbox-proxy-ready",
  params: { sandboxUrl: frame.src },
});

/** The message that hands the document to the sandbox. */
export async function documentTransfer(
  frame: HTMLIFrameElement,
  post = vi.spyOn(frame.contentWindow!, "postMessage"),
): Promise<{ params: Record<string, unknown>; [key: string]: unknown }> {
  postToPage(frame, proxyReady(frame));
  await vi.waitFor(() => {
    if (post.mock.calls.length === 0) {
      throw new Error("The document was not handed over yet.");
    }
  });
  return post.mock.calls[0]![0];
}
