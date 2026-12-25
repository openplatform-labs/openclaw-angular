import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { expect, it, onTestFinished } from "vitest";
import {
  createGatewayFixture,
  createPageInjector,
  gatewayClient,
  gatewayHello,
} from "../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { createCanvasPreview, type CanvasPreviewSource } from "./canvas-preview";

const content: CanvasPreviewSource["content"] = {
  kind: "canvas",
  docId: "preview-1",
  title: "Preview",
  entryUrl: "/__openclaw__/canvas/documents/preview-1/index.html",
  sandbox: "scripts",
};
const surfaceUrl = (ticket: string) => `https://canvas.example/__openclaw__/cap/${ticket}`;

function mount(patch: Partial<CanvasPreviewSource> = {}) {
  const fixture = createGatewayFixture({ hello: gatewayHello([], ["operator.read"]) });
  const injector = createPageInjector([
    { provide: APPLICATION_GATEWAY, useValue: fixture.gateway },
  ]);
  const source = signal<CanvasPreviewSource>({
    content,
    title: "Preview",
    canvasPluginSurfaceUrl: surfaceUrl("first"),
    embedSandboxMode: "trusted",
    ...patch,
  });
  const surface = document.createElement("div");
  document.body.append(surface);
  onTestFinished(() => surface.remove());
  const view = createCanvasPreview(source, () => surface, { injector });
  TestBed.tick();
  return {
    fixture,
    view,
    surface,
    frame: () => surface.querySelector("iframe"),
    close: () => injector.destroy(),
    update(next: Partial<CanvasPreviewSource>) {
      source.update((current) => ({ ...current, ...next }));
      TestBed.tick();
    },
    publish(next: Parameters<typeof fixture.publish>[0]) {
      fixture.publish(next);
      TestBed.tick();
    },
  };
}

it("never lets a trusted setting exceed the limit of the document", () => {
  const page = mount();
  const frame = page.frame()!;
  expect(page.view()).toEqual({ kind: "frame" });
  expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
  expect(frame.src).toBe(`${surfaceUrl("first")}${content.entryUrl}`);

  page.update({ content: { ...content, title: "Renamed" }, title: "Renamed preview" });
  expect(page.frame()).toBe(frame);
  expect(frame.title).toBe("Renamed preview");

  page.update({ content: { ...content, sandbox: "strict" } });
  expect(page.frame()).not.toBe(frame);
  expect(page.frame()?.getAttribute("sandbox")).toBe("");
  expect(page.surface.children).toHaveLength(1);
});

it("does not load another host unless that is allowed", () => {
  const external = { ...content, entryUrl: "https://elsewhere.example/page" };
  const page = mount({ content: external });
  expect(page.frame()?.getAttribute("src")).toBeNull();
  page.update({ allowExternalEmbedUrls: true });
  expect(page.frame()?.getAttribute("src")).toBe("https://elsewhere.example/page");
});

it("takes a renewed address only until the page is loaded", () => {
  const page = mount();
  const frame = page.frame()!;
  page.update({ canvasPluginSurfaceUrl: surfaceUrl("second") });
  expect(frame.src).toBe(`${surfaceUrl("second")}${content.entryUrl}`);
  frame.dispatchEvent(new Event("load"));
  page.update({ canvasPluginSurfaceUrl: surfaceUrl("third") });
  expect(page.frame()).toBe(frame);
  expect(frame.src).toBe(`${surfaceUrl("second")}${content.entryUrl}`);
});

it("keeps a loaded page through a reconnect, and drops it with the account", () => {
  const page = mount();
  const frame = page.frame()!;
  frame.dispatchEvent(new Event("load"));
  page.publish({ phase: "reconnecting" });
  page.publish({ phase: "connected" });
  expect(page.frame()).toBe(frame);
  page.publish({ client: gatewayClient() });
  expect(page.frame()).not.toBe(frame);
  page.publish({ hello: gatewayHello([], []) });
  expect(page.frame()).toBeNull();
  expect(page.view()).toEqual({ kind: "unavailable" });
});

it("removes the frame with its owner", () => {
  const page = mount();
  page.close();
  expect(page.frame()).toBeNull();
});
