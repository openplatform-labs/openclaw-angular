import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  createGatewayFixture,
  gatewayClient,
  gatewayHello,
} from "../../core/adapters/testing/gateway-fixture";
import { createTemplateArtworkView, TemplateArtwork } from "./template-artwork-view";

const PACKAGE = "@openclaw/digest";
const ICON = "https://icons.example/digest.png";
let host: HTMLElement;

beforeEach(() => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(private readonly callback: (entries: object[]) => void) {}
      observe = (target: Element) =>
        queueMicrotask(() => this.callback([{ isIntersecting: true, target }]));
      unobserve = () => undefined;
      disconnect = () => undefined;
    },
  );
  host = document.body.appendChild(document.createElement("span"));
});

afterEach(() => {
  host.remove();
  vi.unstubAllGlobals();
});

it("shows a drawing until the icon is known, and again when it cannot load", async () => {
  const { gateway, publish } = createGatewayFixture({ phase: "connecting", hello: null });
  const create = TestBed.runInInjectionContext(() => createTemplateArtworkView(undefined, gateway));
  const release = create(host, PACKAGE);
  TestBed.tick();
  expect(host.querySelector("svg")).not.toBeNull();
  expect(host.querySelector("img")).toBeNull();

  const entries = [{ packageName: PACKAGE, channel: "official", iconUrl: ICON }];
  publish({
    phase: "connected",
    hello: gatewayHello(["templates.catalog.search"]),
    client: gatewayClient(vi.fn(async () => ({ entries }))),
  });
  await vi.waitFor(() => {
    TestBed.tick();
    expect(host.querySelector("img")?.src).toBe(ICON);
  });
  const image = host.querySelector("img")!;
  expect(image.alt).toBe("");
  expect(image.getAttribute("referrerpolicy")).toBe("no-referrer");
  expect(image.getAttribute("crossorigin")).toBe("anonymous");
  expect(host.querySelector("svg")).toBeNull();

  image.dispatchEvent(new Event("error"));
  TestBed.tick();
  expect(host.querySelector("img")).toBeNull();
  expect(host.querySelector("svg")).not.toBeNull();
  release();
  expect(host.childElementCount).toBe(0);
});

it("colours the drawing of a template by its package name only", () => {
  const artwork = TestBed.createComponent(TemplateArtwork);
  artwork.detectChanges();
  const drawing = () => artwork.nativeElement.querySelector("svg").style.color;
  expect(drawing()).toBe("");
  artwork.componentRef.setInput("packageName", PACKAGE);
  artwork.detectChanges();
  expect(drawing()).not.toBe("");
});
