import { pathForTemplateCatalogEntry } from "@ui/app-route-paths.ts";
import { toSanitizedMarkdownHtml } from "@ui/components/markdown.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  createGatewayFixture,
  gatewayClient,
  gatewayHello,
} from "../../core/adapters/testing/gateway-fixture";
import "./template-artwork";
import { watchTemplateIcon } from "./template-icon";
import { registerViews } from "./testing/markdown-fixture";

const packageName = "@steipete/peterbot";
const cleanups: Array<() => void> = [];
let observers: { targets: Set<Element>; notify: (isIntersecting: boolean) => void }[];

beforeEach(() => {
  observers = [];
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      readonly targets = new Set<Element>();
      constructor(
        callback: (entries: Pick<IntersectionObserverEntry, "isIntersecting" | "target">[]) => void,
      ) {
        observers.push({
          targets: this.targets,
          notify: (isIntersecting) =>
            callback([...this.targets].map((target) => ({ isIntersecting, target }))),
        });
      }
      observe = (target: Element) => this.targets.add(target);
      unobserve = (target: Element) => this.targets.delete(target);
      disconnect = () => this.targets.clear();
    },
  );
});

afterEach(() => {
  document.body.replaceChildren();
  cleanups
    .splice(0)
    .toReversed()
    .forEach((cleanup) => cleanup());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function insertLink() {
  const container = document.body.appendChild(document.createElement("div"));
  container.innerHTML = toSanitizedMarkdownHtml(
    `[Peterbot](${pathForTemplateCatalogEntry(packageName)})`,
    { sessionLinks: true },
  );
  return container.querySelector<HTMLElement>("openclaw-template-artwork")!;
}

function catalog(iconUrl: string) {
  return { entries: [{ packageName, channel: "official", iconUrl }] };
}

it("hands rendered template links to the registered view until they are removed", async () => {
  const release = vi.fn();
  const mount = vi.fn((_host: HTMLElement, _packageName: string) => release);
  cleanups.push(registerViews({ templateArtwork: async () => mount }));
  const artwork = insertLink();
  await expect.poll(() => mount.mock.calls).toEqual([[artwork, packageName]]);
  artwork.remove();
  await Promise.resolve();
  expect(release).toHaveBeenCalledOnce();
});

it("reports a missing view and keeps the link readable", async () => {
  const report = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const artwork = insertLink();
  await expect.poll(() => report).toHaveBeenCalledOnce();
  expect(artwork.closest("a")?.textContent).toBe("Peterbot");
});

it("asks for the icon near the viewport and follows the gateway connection", async () => {
  const request = vi.fn(async (_method: string, _params: unknown) => catalog("https://a.test/1"));
  const hello = () => gatewayHello(["templates.catalog.search"]);
  const fixture = createGatewayFixture({ client: gatewayClient(request), hello: hello() });
  const icon = watchTemplateIcon(document.createElement("i"), packageName, fixture.gateway);
  observers[0]!.notify(false);
  expect(request).not.toHaveBeenCalled();
  observers[0]!.notify(true);
  expect(observers[0]!.targets.size).toBe(0);
  await expect.poll(icon.url).toBe("https://a.test/1");
  fixture.publish({ sessionKey: "agent:main:main" });
  expect(request).toHaveBeenCalledOnce();

  fixture.publish({ phase: "connecting", hello: null });
  expect(icon.url()).toBeUndefined();

  const old = Promise.withResolvers<ReturnType<typeof catalog>>();
  request.mockReturnValueOnce(old.promise);
  fixture.publish({ phase: "connected", hello: hello() });
  request.mockResolvedValueOnce(catalog("https://a.test/2"));
  fixture.publish({ hello: hello() });
  await expect.poll(icon.url).toBe("https://a.test/2");
  old.resolve(catalog("https://a.test/old"));
  await old.promise;
  await Promise.resolve();
  expect(icon.url()).toBe("https://a.test/2");

  icon.stop();
  expect(fixture.listeners.size).toBe(0);
});

it.each([
  ["the method is not advertised", gatewayHello([])],
  ["the scope is missing", gatewayHello(["templates.catalog.search"], ["operator.approvals"])],
])("does not ask when %s", async (_reason, hello) => {
  const request = vi.fn(async () => catalog("https://a.test/1"));
  const fixture = createGatewayFixture({ client: gatewayClient(request), hello });
  const icon = watchTemplateIcon(document.createElement("i"), packageName, fixture.gateway);
  observers[0]!.notify(true);
  await Promise.resolve();
  expect(request).not.toHaveBeenCalled();
  expect(icon.url()).toBeUndefined();
  icon.stop();
});
