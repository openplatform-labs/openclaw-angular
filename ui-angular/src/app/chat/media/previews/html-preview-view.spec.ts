import { TestBed } from "@angular/core/testing";
import { afterEach, expect, it, vi } from "vitest";
import {
  createGatewayFixture,
  gatewayClient,
  type RequestHandler,
} from "../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { mountView } from "../players/testing/player-page";
import type { HtmlPreviewSource } from "./html-preview";
import { HtmlPreview, HtmlPreviewError, HtmlPreviewSourceFallback } from "./html-preview-view";
import { previewDocument } from "./testing/html-preview-fixture";
import { eventually } from "./testing/preview-page";

afterEach(() => TestBed.resetTestingModule());

const first: HtmlPreviewSource = {
  html: "<h1>First</h1>",
  sourceIdentity: "first.html",
  title: "first.html",
  embedSandboxMode: "scripts",
};

function open(request: RequestHandler, source: Partial<HtmlPreviewSource> = {}) {
  const { gateway } = createGatewayFixture({ client: gatewayClient(request) });
  Object.assign(gateway, { connection: { gatewayUrl: "ws://gateway.example:8443" } });
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_GATEWAY, useValue: gateway }],
  });
  const view = mountView(HtmlPreview, { source: { ...first, ...source } });
  return {
    ...view,
    frame: () => view.element.querySelector("iframe"),
    update: (next: Partial<HtmlPreviewSource>) =>
      view.set({ source: { ...first, ...source, ...next } }),
  };
}

it("shows the frame of the preview, and another one with fewer rights", async () => {
  const request = vi.fn<RequestHandler>(async () => previewDocument);
  const page = open(request);
  expect(page.element.querySelector('[role="status"]')?.getAttribute("aria-label")).toMatch(
    /^Loading/u,
  );
  await eventually(() => expect(page.frame()).not.toBeNull());
  const frame = page.frame()!;
  expect(frame.closest(".chat-html-preview__viewport > .chat-html-preview__surface")).not.toBe(
    null,
  );
  expect(frame.getAttribute("sandbox")).toBe("allow-scripts allow-same-origin allow-forms");
  expect(frame.title).toBe("first.html");
  expect(new URL(frame.src).origin).toBe("http://gateway.example:8444");
  page.update({});
  await page.settle();
  expect(page.frame()).toBe(frame);
  page.update({ embedSandboxMode: "strict" });
  await eventually(() => {
    expect(page.frame()).not.toBeNull();
    expect(page.frame()).not.toBe(frame);
  });
  expect(request).toHaveBeenCalledOnce();
  expect(request.mock.calls[0]?.slice(0, 2)).toEqual([
    "canvas.document.preview",
    { html: first.html },
  ]);
  page.remove();
  expect(document.querySelector("iframe")).toBeNull();
});

it("covers the frame until the page is there", async () => {
  const page = open(async () => previewDocument);
  await eventually(() => expect(page.frame()).not.toBeNull());
  expect(
    page.element.querySelector(".chat-html-preview__viewport app-html-preview-loading"),
  ).not.toBeNull();
});

it("shows why there is no preview, and asks again on request", async () => {
  const request = vi
    .fn<RequestHandler>()
    .mockRejectedValueOnce(new Error("The gateway refused the file"))
    .mockResolvedValue(previewDocument);
  const page = open(request);
  await eventually(() =>
    expect(page.element.querySelector('[role="alert"]')?.textContent).toContain(
      "The gateway refused the file",
    ),
  );
  expect(page.element.querySelector("details")).toBeNull();
  page.element.querySelector("button")!.click();
  await eventually(() => expect(page.frame()).not.toBeNull());
  expect(request).toHaveBeenCalledTimes(2);
});

it("explains an unreachable sandbox host", () => {
  const retry = vi.fn();
  const { element, fixture } = mountView(HtmlPreviewError, {
    message: "Could not load the preview",
    unreachable: true,
  });
  fixture.componentInstance.retry.subscribe(retry);
  expect(element.querySelector("details p")?.textContent).not.toBe("");
  element.querySelector("button")!.click();
  expect(retry).toHaveBeenCalledOnce();
});

it("says what the preview leaves out", async () => {
  const html =
    '<meta http-equiv="Content-Security-Policy" content="script-src https://x.test"><script src="app.js"></script>';
  const page = open(
    async (method) =>
      method === "canvas.document.preview"
        ? { ...previewDocument, html }
        : { status: "unsupported", html, omitted: 2 },
    {
      html,
      sessionFileSource: { sessionKey: "agent:main:main", path: "report/preview.html" },
    },
  );
  await eventually(() => expect(page.frame()).not.toBeNull());
  const notices = [...page.element.querySelectorAll('.file-view__save-notice[role="status"]')].map(
    (notice) => notice.textContent.trim(),
  );
  expect(notices).toHaveLength(2);
  expect(notices[1]).toContain("2");
});

it("shows the text when a viewer cannot be loaded", () => {
  const retry = vi.fn();
  const { element, fixture } = mountView(HtmlPreviewSourceFallback, {
    error: new Error("Synthetic import failed"),
    text: "# Notes\n<b>literal</b>",
  });
  fixture.componentInstance.retry.subscribe(retry);
  expect(element.querySelector('[role="alert"]')?.textContent).toContain("Synthetic import failed");
  expect(element.querySelector("pre")?.textContent).toBe("# Notes\n<b>literal</b>");
  element.querySelector<HTMLButtonElement>(".lazy-view-error__action, button")!.click();
  expect(retry).toHaveBeenCalledOnce();
});
