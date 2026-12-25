import { signal } from "@angular/core";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gatewayHello } from "../../../core/adapters/testing/gateway-fixture";
import { sessionRow } from "../live-events/testing/live-chat-fixture";
import { createPaneDouble, type PaneDoubleInit } from "./testing/pane-double";

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

const KEY = "agent:main:task";
const row = (patch: Partial<GatewaySessionRow> = {}) =>
  sessionRow({
    key: KEY,
    sharingRole: "owner",
    model: "gpt-test",
    modelProvider: "openai",
    ...patch,
  });

async function start(init: PaneDoubleInit = {}) {
  const pane = createPaneDouble({
    sessionKey: KEY,
    rows: [row()],
    methods: ["sessions.patch"],
    ...init,
    host: { chatModelCatalogInitialized: true, setRecoverableChatError: vi.fn(), ...init.host },
  });
  await pane.listSessions();
  return { ...pane, composer: pane.features.composer };
}
const permission = (pane: Awaited<ReturnType<typeof start>>) =>
  pane.composer.controls()?.permission;

describe("the permission of the session", () => {
  it("changes the mode and shows the new one while the gateway answers", async () => {
    const answer = Promise.withResolvers<unknown>();
    const pane = await start({ handlers: { "sessions.patch": () => answer.promise } });
    expect(permission(pane)).toMatchObject({
      mode: undefined,
      disabled: false,
      pending: false,
      canSelectFull: true,
    });
    const change = permission(pane)?.select("read-only");
    await vi.waitFor(() =>
      expect(permission(pane)).toMatchObject({ mode: "read-only", pending: true }),
    );
    await vi.waitFor(() =>
      expect(pane.calls("sessions.patch")[0]?.[1]).toMatchObject({
        key: KEY,
        permissionMode: "read-only",
      }),
    );
    const changed = row({ permissionMode: "read-only", updatedAt: 2 });
    pane.setRows([changed]);
    answer.resolve({ ok: true, key: KEY, entry: changed });
    await change;
    expect(permission(pane)?.pending).toBe(false);
  });

  it("returns to the saved mode when the change fails", async () => {
    const pane = await start({
      rows: [row({ permissionMode: "guarded" })],
      handlers: {
        "sessions.patch": () => {
          throw new Error("policy");
        },
      },
    });
    const saved = permission(pane)?.label;
    await permission(pane)?.select("full");
    expect(pane.host.setRecoverableChatError).toHaveBeenCalledOnce();
    expect(permission(pane)).toMatchObject({ mode: "guarded", label: saved, pending: false });
  });

  it("explains why a reader cannot change it", async () => {
    const pane = await start({
      snapshot: { hello: gatewayHello(["sessions.patch"], ["operator.read"]) },
    });
    expect(permission(pane)).toMatchObject({
      disabled: true,
      disabledReason: expect.any(String),
      canSelectFull: false,
    });
    await permission(pane)?.select("read-only");
    expect(pane.calls("sessions.patch")).toHaveLength(0);
    expect(pane.composer.access().model.allowed).toBe(false);
    expect(pane.composer.controls()?.openFailureModelPicker).toBeUndefined();
  });
});

describe("the model", () => {
  it("opens the picker after a failed reply", async () => {
    const pane = await start();
    pane.composer.controls()?.openFailureModelPicker?.();
    expect(pane.host.chatModelPickerOpenSessionKey).toBe(KEY);
  });

  it("asks for a first model, and opens the settings for it", async () => {
    const pane = await start({ rows: [row({ model: undefined, modelProvider: undefined })] });
    pane.host.chatModelsLoading = false;
    pane.host.chatModelCatalog = [];
    expect(pane.composer.modelSetup().modelSetupRequired).toBe(true);
    pane.composer.openModelSetup("openai");
    expect(pane.navigate).toHaveBeenCalledOnce();
  });

  it("says that the sign-in of the chosen model failed", async () => {
    const pane = await start();
    pane.host.chatModelCatalog = [
      {
        id: "gpt-test",
        name: "Test model",
        provider: "openai",
        available: false,
        unavailableReason: "auth-failed",
      },
    ];
    const banner = pane.composer.modelSetup().modelUnavailableBanner;
    expect(banner).toMatchObject({ text: expect.any(String), actionLabel: expect.any(String) });
    banner?.onAction?.();
    expect(pane.navigate).toHaveBeenCalledOnce();
  });
});

describe("the machine of the session", () => {
  const failed: GatewaySessionRow["placement"] = {
    state: "failed",
    generation: 1,
    createdAtMs: 1,
    updatedAtMs: 1,
    stateChangedAtMs: 1,
    recoveryError: "Machine lost",
  };

  it("blocks messages and offers to recover after a failure", async () => {
    const pane = await start({
      rows: [row({ placement: failed })],
      methods: ["sessions.dispatch"],
    });
    const placement = pane.composer.placement();
    expect(placement).toMatchObject({ blocksSend: true, runError: { summary: "Machine lost" } });
    expect(pane.features.header()?.placement.session?.placement).toEqual(failed);
    pane.features.header()?.placement.onPlacementRecover?.();
    expect(pane.core.placement.change).toHaveBeenCalledWith(
      expect.objectContaining({ key: KEY }),
      "recover",
    );
  });

  it("shows a move that is running", async () => {
    const pane = await start();
    expect(pane.composer.placement().blocksSend).toBe(false);
    const { movingKey } = pane.core.placement;
    (movingKey as ReturnType<typeof signal<string | null>>).set(KEY);
    expect(pane.composer.placement().blocksSend).toBe(true);
    expect(pane.features.header()?.placement.placementMoving).toBe(true);
  });
});
