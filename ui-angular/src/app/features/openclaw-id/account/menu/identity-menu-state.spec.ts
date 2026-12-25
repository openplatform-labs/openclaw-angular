import { TestBed } from "@angular/core/testing";
import { createGatewayHarness } from "@ui/app/overlays-access.test-support.ts";
import type { OpenClawIdPublication, OpenClawIdStatusResult } from "@ui/lib/openclaw-id/types.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { signOutOfOpenClawId } from "../substitutes/account";
import { clientOf, linked, signIn, status } from "../testing/account-fixture";
import { watchClipboard } from "../testing/dialog-fixture";
import { OpenClawIdMenuState } from "./identity-menu-state";

function start(client: ReturnType<typeof clientOf>["client"]) {
  const h = createGatewayHarness(client);
  const listeners = new Set<unknown>();
  const subscribeEvents = h.gateway.subscribeEvents.bind(h.gateway);
  vi.spyOn(h.gateway, "subscribeEvents").mockImplementation((listener) => {
    const stop = subscribeEvents(listener);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      return stop();
    };
  });
  const refreshOpenClawId = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      {
        provide: APPLICATION_CONTEXT,
        useValue: { gateway: h.gateway, basePath: "", sidebarAttention: { refreshOpenClawId } },
      },
    ],
  });
  const state = TestBed.runInInjectionContext(() => new OpenClawIdMenuState());
  const settled = (assertion: () => void) =>
    vi.waitFor(() => {
      TestBed.tick();
      assertion();
    });
  TestBed.tick();
  const ids = () => (state.extension()?.entries ?? []).map((entry) => entry.id);
  return { h, state, settled, listeners, refreshOpenClawId, ids };
}

const callsOf = (request: ReturnType<typeof clientOf>["request"], method: string) =>
  request.mock.calls.filter(([name]) => name === method).length;

// Port of the cases with the menu in ui/src/components/openclaw-id/account-menu.test.tsx.
describe("OpenClawIdMenuState", () => {
  beforeEach(() => void vi.stubGlobal("localStorage", createStorageMock()));

  afterEach(() => {
    TestBed.resetTestingModule();
    signOutOfOpenClawId();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([
    [2, 2],
    [undefined, 1],
  ] as const)(
    "rereads link status on People changes only for a v2 link (version %s)",
    async (version, reads) => {
      const current = status({ link: { ...linked, ...(version ? { version } : {}) } });
      const { client, request } = clientOf((method) =>
        method === "openclawId.status" ? current : { link: current.link },
      );
      const { h, state, settled } = start(client);
      await settled(() => expect(state.extension()).toBeDefined());
      expect(callsOf(request, "openclawId.status")).toBe(1);
      h.emitEvent("openclawId.people.changed", {});
      await settled(() => expect(callsOf(request, "openclawId.status")).toBe(reads));
    },
  );

  it.each([
    { retirement: "client", code: "needs_link_code", warning: "openclaw-id-needs-link-code" },
    {
      retirement: "revision",
      code: "binding_superseded",
      warning: "openclaw-id-binding-superseded",
    },
  ])(
    "keeps $code on a rejected refresh and discards it on $retirement retirement",
    async ({ retirement, code, warning }) => {
      const current = status({ link: { ...linked, rootPub: "fixture-root" } });
      await signIn(current);
      let publication: OpenClawIdPublication | Promise<OpenClawIdPublication> = {
        state: "failed",
        code,
        message: "publication failed",
      };
      const { client, request } = clientOf(async (method) => {
        if (method === "openclawId.status") {
          return current;
        }
        if (method === "openclawId.people") {
          return { link: { ...linked, publication: await publication } };
        }
        throw new Error(`Unexpected request: ${method}`);
      });
      const { h, settled, listeners, ids } = start(client);
      const people = () => callsOf(request, "openclawId.people");
      await settled(() => expect(ids()).toContain(warning));
      h.emitEvent("sessions.changed", {});
      expect(people()).toBe(1);

      const pending = Promise.withResolvers<OpenClawIdPublication>();
      publication = pending.promise;
      h.emitEvent("openclawId.people.changed", {});
      expect(people()).toBe(2);
      expect(ids()).toContain(warning);
      pending.reject(new Error("People unavailable"));
      await expect(request.mock.results.at(-1)?.value).rejects.toThrow("People unavailable");
      await Promise.resolve();
      expect(ids()).toContain(warning);
      publication = { state: "published", ownerAccountId: "owner", snapshotSeq: 2 };
      h.emitEvent("openclawId.people.changed", {});
      await settled(() => expect(ids()).not.toContain(warning));
      publication = { state: "failed", code: "binding_superseded", message: "superseded" };
      h.emitEvent("openclawId.people.changed", {});
      await settled(() => expect(ids()).toContain("openclaw-id-binding-superseded"));

      const retired = Promise.withResolvers<OpenClawIdPublication>();
      publication = retired.promise;
      h.emitEvent("openclawId.people.changed", {});
      expect(people()).toBe(5);
      const replacement = clientOf((method) => {
        if (method === "openclawId.status") {
          return current;
        }
        throw new Error("New owner's People unavailable");
      });
      if (retirement === "client") {
        h.update({ client: replacement.client });
      } else {
        client.request = replacement.client.request.bind(replacement.client);
        Object.assign(h.gateway, { connectionRevision: h.gateway.connectionRevision + 1 });
        h.update({});
      }
      const superseded = () => ids().includes("openclaw-id-binding-superseded");
      await settled(() => expect(superseded()).toBe(false));
      expect(listeners.size).toBe(1);
      retired.resolve({ state: "failed", code: "binding_superseded", message: "old owner" });
      await request.mock.results.at(-1)?.value;
      h.emitEvent("openclawId.people.changed", {});
      TestBed.tick();
      expect(superseded()).toBe(false);
      await settled(() =>
        expect(replacement.request).toHaveBeenCalledWith("openclawId.people", {}),
      );

      const replacementCalls = replacement.request.mock.calls.length;
      const nonOwner = clientOf((method): Partial<OpenClawIdStatusResult> | { state: string } =>
        method === "openclawId.reset"
          ? { state: "idle" }
          : { ...current, link: { linked: false }, owner: false },
      );
      h.update({ client: nonOwner.client });
      await settled(() =>
        expect(nonOwner.request).toHaveBeenCalledWith("openclawId.reset", { action: "status" }),
      );
      h.emitEvent("openclawId.people.changed", {});
      expect(superseded()).toBe(false);
      expect(nonOwner.request).toHaveBeenCalledWith("openclawId.status", {});
      const calls = request.mock.calls.length;
      TestBed.resetTestingModule();
      expect(listeners.size).toBe(0);
      h.emitEvent("openclawId.people.changed", {});
      expect(request).toHaveBeenCalledTimes(calls);
      expect(replacement.request).toHaveBeenCalledTimes(replacementCalls);
      expect(nonOwner.request).toHaveBeenCalledTimes(2);
    },
  );

  it("offers the devices and the reset only where the Gateway knows them", async () => {
    const current = status({ link: { ...linked, version: 2 } });
    const known = clientOf((method) =>
      method === "openclawId.status" ? current : { state: "idle" },
    );
    const { h, settled, ids } = start(known.client);
    await settled(() => expect(ids()).toContain("openclaw-id:reset"));
    const old = clientOf((method) => {
      if (method === "openclawId.status") {
        return current;
      }
      throw new Error("unknown method");
    });
    h.update({ client: old.client });
    await settled(() => expect(ids()).toContain("openclaw-id:sign-in"));
    await settled(() =>
      expect(old.request).toHaveBeenCalledWith("openclawId.reset", { action: "status" }),
    );
    expect(ids()).not.toContain("openclaw-id:reset");
    expect(ids()).not.toContain("openclaw-id:enroll");
  });

  it("marks the row while the link was just copied", async () => {
    const copied = watchClipboard();
    const current = status({ link: linked });
    await signIn(current);
    const { client } = clientOf((method) =>
      method === "openclawId.status" ? current : { link: linked },
    );
    const { state, settled } = start(client);
    const row = () =>
      state
        .extension()
        ?.entries.flatMap((entry) =>
          entry.kind === "group" && typeof entry.items !== "function" ? entry.items : [entry],
        )
        .find((entry) => entry.id === "openclaw-id:copy-link");
    const mark = () => {
      const entry = row();
      return entry && "attributes" in entry ? entry.attributes?.["data-copied"] : undefined;
    };
    await settled(() => expect(row()).toBeDefined());
    expect(mark()).toBeUndefined();
    vi.useFakeTimers();
    try {
      expect(state.extension()?.onSelect("openclaw-id:copy-link")).toBe(true);
      await vi.advanceTimersByTimeAsync(0);
      expect(copied).toEqual([`https://${linked.hostname}`]);
      expect(mark()).toBe("true");
      await vi.advanceTimersByTimeAsync(2200);
      expect(mark()).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
    expect(state.extension()?.onSelect("command:settings")).toBe(false);
  });

  it("shows nothing without the feature or without an answer", async () => {
    const off = clientOf(() => status({ status: { state: "off" } }));
    const { h, state, settled } = start(off.client);
    await settled(() => expect(off.request).toHaveBeenCalled());
    expect(state.extension()).toBeUndefined();
    const failing = clientOf(() => {
      throw new Error("unavailable");
    });
    h.update({ client: failing.client });
    await settled(() => expect(failing.request).toHaveBeenCalled());
    expect(state.extension()).toBeUndefined();
  });
});
