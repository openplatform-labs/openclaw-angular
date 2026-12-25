import { DestroyRef } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import * as staleChunk from "@ui/app/stale-chunk-reload.ts";
import { createPageInjector } from "../../core/adapters/testing/gateway-fixture";
import { selectFloatingNotices } from "./floating-notices";
import { LazyPart, type LazyPartOptions } from "./lazy-part";

const staleError = () => new TypeError("Failed to fetch dynamically imported module: /a.js");

function setup(options: Partial<LazyPartOptions<string>> & { errors?: unknown[] } = {}) {
  const { errors = [], ...rest } = options;
  const load = vi.fn(async () => {
    if (errors.length > 0) {
      throw errors.shift();
    }
    return "part";
  });
  const injector = createPageInjector();
  const part = new LazyPart({ load, destroyRef: injector.get(DestroyRef), ...rest });
  return { part, load, injector };
}

beforeEach(() => {
  sessionStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Promise(() => undefined)),
  );
  TestBed.configureTestingModule({});
});
afterEach(() => {
  staleChunk.cancelStaleChunkRecovery();
  vi.unstubAllGlobals();
});

describe("LazyPart", () => {
  it("loads once when it is opened", async () => {
    const { part, load } = setup();
    expect(part.state()).toEqual({ status: "idle" });
    part.open();
    part.open();
    expect(part.state()).toEqual({ status: "loading" });
    await vi.waitFor(() => expect(part.state()).toEqual({ status: "ready", value: "part" }));
    part.open();
    expect(load).toHaveBeenCalledOnce();
  });

  it("keeps an error until it is retried", async () => {
    const error = new Error("broken");
    const { part, load } = setup({ errors: [error] });
    part.open();
    await vi.waitFor(() =>
      expect(part.state()).toEqual({ status: "error", error, stale: false, retrying: false }),
    );
    part.open();
    expect(load).toHaveBeenCalledOnce();
    await part.retry();
    expect(part.state()).toEqual({ status: "ready", value: "part" });
  });

  it("forgets a result that arrives after it was closed, and loads again when asked", async () => {
    const onClose = vi.fn();
    const { part, load } = setup({ onClose });
    part.open();
    part.close();
    await Promise.resolve();
    await Promise.resolve();
    expect(part.state()).toEqual({ status: "idle" });
    expect(onClose).toHaveBeenCalledOnce();
    part.open();
    await vi.waitFor(() => expect(part.state().status).toBe("ready"));
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("asks for a reload when the build is gone, and loads again if that is refused", async () => {
    const asked = Promise.withResolvers<boolean>();
    const retryStale = vi.fn((_canReload: () => boolean) => asked.promise);
    const { part, load } = setup({ errors: [staleError()], retryStale });
    part.open();
    await vi.waitFor(() => expect(part.state()).toMatchObject({ status: "error", stale: true }));
    const retried = part.retry();
    void part.retry();
    expect(part.state()).toMatchObject({ retrying: true });
    expect(retryStale).toHaveBeenCalledOnce();
    expect(retryStale.mock.calls[0]?.[0]()).toBe(true);
    asked.resolve(false);
    await retried;
    expect(load).toHaveBeenCalledTimes(2);
    expect(part.state().status).toBe("ready");
  });

  it("does not reload for a part that was closed meanwhile", async () => {
    const asked = Promise.withResolvers<boolean>();
    const retryStale = vi.fn((_canReload: () => boolean) => asked.promise);
    const { part, load } = setup({ errors: [staleError()], retryStale });
    part.open();
    await vi.waitFor(() => expect(part.state().status).toBe("error"));
    const retried = part.retry();
    part.close();
    expect(retryStale.mock.calls[0]?.[0]()).toBe(false);
    asked.resolve(false);
    await retried;
    expect(load).toHaveBeenCalledOnce();
    expect(part.state()).toEqual({ status: "idle" });
  });

  it("looks for the new build by itself only where the page needs the part", async () => {
    const optional = setup({ errors: [staleError()] });
    optional.part.open();
    await vi.waitFor(() => expect(optional.part.state().status).toBe("error"));
    expect(fetch).not.toHaveBeenCalled();
    const needed = setup({ errors: [staleError()], reloadsWhenStale: true });
    needed.part.open();
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    needed.injector.destroy();
  });
});

it("floats notices only where the sidebar cannot show them", () => {
  const hidden = {
    navigationSurfaceHidden: true,
    mobileNavLayout: false,
    onboarding: false,
    refreshRequired: true,
  };
  expect(selectFloatingNotices(hidden)).toEqual({ attention: true, update: true });
  expect(selectFloatingNotices({ ...hidden, compact: true })).toEqual({
    attention: false,
    update: false,
  });
  expect(
    selectFloatingNotices({ ...hidden, navigationSurfaceHidden: false, refreshRequired: false }),
  ).toEqual({ attention: false, update: false });
  expect(selectFloatingNotices({ ...hidden, mobileNavLayout: true }).attention).toBe(false);
});
