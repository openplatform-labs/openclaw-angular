import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import { describe, expect, it, vi } from "vitest";
import { APPLICATION_RUNTIME } from "../../../core/runtime/application-runtime.token";
import { OPENCLAW_ID_LINKER, OpenClawIdStore, type OpenClawIdLinker } from "./openclaw-id.store";
import { createProfileGateway, createStore, profileClient } from "./testing/profile-fixture";

function status(accountSignIn: "popup" | "device" | null, state = "on") {
  return {
    status: { state },
    link: { linked: true, hostname: "studio-e61zr.crabd.xyz" },
    channel: null,
    accountSignIn,
  };
}

function open(
  request: (method: string, params?: unknown) => unknown,
  options: { enabled?: boolean; linker?: OpenClawIdLinker } = {},
) {
  const source = createProfileGateway({ client: profileClient(request) });
  const config = {
    current: { openclawIdEnabled: options.enabled ?? true },
    subscribe: () => () => undefined,
  };
  return {
    source,
    ...createStore(OpenClawIdStore, source.gateway, [
      { provide: APPLICATION_RUNTIME, useValue: { config } },
      ...(options.linker ? [{ provide: OPENCLAW_ID_LINKER, useValue: options.linker }] : []),
    ]),
  };
}

const isUnlink = (params: unknown) => JSON.stringify(params).includes('"unlink"');

describe("OpenClawIdStore", () => {
  it("shows the owned claw and unlinks", async () => {
    let linked = [{ email: "josh@id.test", owner: true }];
    const request = vi.fn((method: string, params?: unknown) => {
      if (method === "openclawId.status") {
        return status("device");
      }
      if (isUnlink(params)) {
        linked = [];
        return { unlinked: true };
      }
      return { linked };
    });
    const { store } = open(request);
    expect(store.phase()).toBe("loading");
    await vi.waitFor(() => expect(store.accounts()).toEqual(["josh@id.test · Owner of studio"]));
    expect(store.canUnlink()).toBe(true);
    await store.unlink();
    expect([store.phase(), store.accounts().length, store.canUnlink()]).toEqual([
      "ready",
      0,
      false,
    ]);
    expect(store.canLink()).toBe(false);
  });

  it("offers no changes over the tunnel", async () => {
    const { store } = open((method) =>
      method === "openclawId.status"
        ? status(null)
        : { linked: [{ email: "josh@id.test", owner: false }] },
    );
    await vi.waitFor(() => expect(store.phase()).toBe("ready"));
    expect([store.canLink(), store.canUnlink()]).toEqual([false, false]);
  });

  it.each(["popup", null] as const)("is unavailable for %s sign-in", async (accountSignIn) => {
    const { store } = open((method) =>
      method === "openclawId.status" ? status(accountSignIn) : { linked: [] },
    );
    await vi.waitFor(() => expect(store.phase()).toBe("unavailable"));
  });

  it("treats a shared connection as unavailable, not failed", async () => {
    const { store } = open((method) => {
      if (method === "openclawId.status") {
        return status(null);
      }
      throw new GatewayRequestError({
        code: "INVALID_REQUEST",
        message: "Personal connection required",
        details: { code: "not_personal_connection" },
      });
    });
    await vi.waitFor(() => expect(store.phase()).toBe("unavailable"));
  });

  it("is hidden while switched off", async () => {
    const off = vi.fn(() => status("device", "off"));
    const { store } = open(off);
    await vi.waitFor(() => expect(store.phase()).toBe("hidden"));
    expect(off).toHaveBeenCalledOnce();
  });

  it("asks nothing when the feature is disabled", () => {
    const request = vi.fn();
    expect(open(request, { enabled: false }).store.phase()).toBe("hidden");
    expect(request).not.toHaveBeenCalled();
  });

  it("stops after the page closes or the connection is replaced", async () => {
    const pending = Promise.withResolvers<unknown>();
    const previous = vi.fn(() => pending.promise);
    const { store, source, destroy } = open(previous);
    source.publish({
      client: profileClient((method) =>
        method === "openclawId.status"
          ? status(null)
          : { linked: [{ email: "member@example.test", owner: false }] },
      ),
    });
    await vi.waitFor(() => expect(store.accounts()).toEqual(["member@example.test"]));
    pending.resolve(status(null));
    await pending.promise;
    await Promise.resolve();
    expect(previous).toHaveBeenCalledOnce();
    destroy();
    store.reload();
    expect(store.phase()).toBe("ready");
  });

  it("retries a failed read", async () => {
    let fail = true;
    const { store } = open((method) => {
      if (fail) {
        throw new Error("gateway unavailable");
      }
      return method === "openclawId.status" ? status("device") : { linked: [] };
    });
    await vi.waitFor(() => expect(store.phase()).toBe("failed"));
    fail = false;
    store.reload();
    await vi.waitFor(() => expect(store.phase()).toBe("ready"));
  });

  it("explains a refused link and clears the message after a later one", async () => {
    let linked: { email: string; owner: boolean }[] = [];
    const linker = vi
      .fn<OpenClawIdLinker>()
      .mockResolvedValueOnce("linked_elsewhere")
      .mockImplementationOnce(async () => {
        linked = [{ email: "person@example.test", owner: false }];
        return "linked";
      });
    const { store } = open(
      (method) => (method === "openclawId.status" ? status("device") : { linked }),
      { linker },
    );
    await vi.waitFor(() => expect(store.canLink()).toBe(true));
    await store.link();
    expect(store.error()).toContain("Unlink it from that profile first.");
    await store.link();
    expect([store.error(), store.accounts()]).toEqual([null, ["person@example.test"]]);
  });
});
