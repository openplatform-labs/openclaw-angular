import { CONTROL_UI_BUILD_INFO } from "@ui/build-info.ts";
import { startServiceWorker } from "./service-worker";

const root = document.documentElement;
const { buildId } = CONTROL_UI_BUILD_INFO;

class Workers extends EventTarget {
  readonly controller = { postMessage: vi.fn() };
  readonly unregister = vi.fn(async () => true);
  readonly registration = {
    installing: null,
    waiting: null,
    active: null,
    update: vi.fn(async () => undefined),
    unregister: this.unregister,
  };
  readonly register = vi.fn(async (_url: URL, _options: unknown) => this.registration);
  readonly getRegistration = vi.fn(async () => this.registration);
  readonly getRegistrations = vi.fn(async () => [this.registration]);

  say(data: unknown, source: unknown = this.controller, ports: unknown[] = []): void {
    this.dispatchEvent(Object.assign(new Event("message"), { data, source, ports }));
  }
}

function browser(): Workers {
  const original = Object.getOwnPropertyDescriptor(navigator, "serviceWorker");
  const workers = new Workers();
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: workers });
  onTestFinished(() => {
    if (original) Object.defineProperty(navigator, "serviceWorker", original);
    else Reflect.deleteProperty(navigator, "serviceWorker");
  });
  return workers;
}

function mark(name: string, value: string): void {
  root.setAttribute(name, value);
  onTestFinished(() => root.removeAttribute(name));
}

it("registers sw.js for this build, past the cache of the browser", async () => {
  const workers = browser();
  startServiceWorker(true);
  const [address, options] = workers.register.mock.calls[0]!;
  expect(address.pathname).toBe("/sw.js");
  expect([...address.searchParams]).toEqual([["v", buildId]]);
  expect(options).toEqual({ updateViaCache: "none" });
  // It then asks at once whether the gateway has a newer one.
  await vi.waitFor(() => expect(workers.registration.update).toHaveBeenCalledOnce());
});

it("finds sw.js below a base path, and marks a session that a proxy began", () => {
  const workers = browser();
  mark("data-openclaw-control-ui-base-path", "/ui");
  mark("data-openclaw-proxy-session-entry", "true");
  startServiceWorker(true);
  const address = workers.register.mock.calls[0]![0];
  expect(address.pathname).toBe("/ui/sw.js");
  expect(address.searchParams.get("session-entry")).toBe("1");
});

it("looks for the new build when another one took over", async () => {
  const workers = browser();
  startServiceWorker(true);
  await vi.waitFor(() => expect(workers.registration.update).toHaveBeenCalledTimes(1));
  workers.say({ type: "sw-updated", version: buildId });
  workers.say({ type: "sw-updated", version: "other" }, {});
  workers.say({ type: "sw-updated", version: "other" });
  await vi.waitFor(() => expect(workers.registration.update).toHaveBeenCalledTimes(2));
  workers.dispatchEvent(new Event("controllerchange"));
  await vi.waitFor(() => expect(workers.registration.update).toHaveBeenCalledTimes(3));
});

it("tells the worker which build this page is", () => {
  const workers = browser();
  startServiceWorker(true);
  const port = { postMessage: vi.fn() };
  workers.say({ type: "sw-version-probe" }, workers.controller, [port]);
  expect(port.postMessage).toHaveBeenCalledExactlyOnceWith({ version: buildId });
});

it("goes on without a worker that cannot be registered", async () => {
  const workers = browser();
  const failure = new Error("blocked");
  workers.register.mockRejectedValue(failure);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  startServiceWorker(true);
  await vi.waitFor(() =>
    expect(warn).toHaveBeenCalledWith("OpenClaw service worker registration failed.", failure),
  );
});

it("removes the worker of a production build in a development build", async () => {
  const workers = browser();
  startServiceWorker(false);
  await vi.waitFor(() => expect(workers.unregister).toHaveBeenCalledOnce());
  expect(workers.register).not.toHaveBeenCalled();
});

it("leaves the storage of a page that embeds the app alone", () => {
  const workers = browser();
  mark("data-openclaw-remote-ingress", "true");
  startServiceWorker(true);
  startServiceWorker(false);
  expect(workers.register).not.toHaveBeenCalled();
  expect(workers.getRegistrations).not.toHaveBeenCalled();
});
