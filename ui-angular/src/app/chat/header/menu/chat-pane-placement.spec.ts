import { expect, it, vi } from "vitest";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { prepareJsdomForPopovers } from "../../../shared/floating/testing/popover-dom";
import { ChatPanePlacement } from "./chat-pane-placement";
import type { ChatPanePlacementProps } from "./machine-presentation";
import { headerRow } from "./testing/header-fixture";
import { mountPart } from "./testing/mount";

prepareJsdomForPopovers();

const timestamps = {
  generation: 2,
  createdAtMs: 100_000,
  updatedAtMs: 300_000,
  stateChangedAtMs: 300_000,
};
const active = {
  ...timestamps,
  state: "active",
  environmentId: "worker:device",
  activeOwnerEpoch: 1,
  workerBundleHash: "a".repeat(64),
  workspaceBaseManifestRef: "base-manifest",
  remoteWorkspaceDir: "/worker/repo",
} satisfies GatewaySessionRow["placement"];

async function mount(
  session: Partial<GatewaySessionRow>,
  props: Omit<ChatPanePlacementProps, "session"> = {},
) {
  const view = await mountPart(ChatPanePlacement, {
    placement: { session: headerRow(session), ...props },
  });
  const part = (name: string) =>
    view.root.querySelector<HTMLButtonElement>(`.chat-pane__placement-${name}`);
  return {
    ...view,
    part,
    label: (name: string) => part(name)?.textContent?.trim(),
    async open() {
      part("chip")?.click();
      await view.settle();
    },
  };
}

it("draws nothing for a session of the gateway", async () => {
  const view = await mount({});
  expect(view.query(".chat-pane__placement-control")).toBeNull();
});

it.each(["profile", "device"] as const)("says that it saves the files: %s", async (target) => {
  const device = target === "device";
  const view = await mount({
    placement: {
      ...active,
      workspaceResultReconciling: true,
      inference: device ? "worker" : undefined,
      runner: device ? { kind: "device", status: "available" } : undefined,
    },
  });
  expect(view.label("chip")).toBe("Device · syncing files");
  expect(view.label("note")).toContain("Saving workspace changes");
  expect(view.query("app-elapsed-time")).toBeNull();
  await view.open();
  expect(view.root.textContent?.includes("Direct from device")).toBe(device);
  expect(view.root.textContent).not.toContain("Through Gateway");
});

it.each([
  [
    "available",
    "starting",
    "profile",
    "Runs on device",
    "Move session…",
    "Stop session on device…",
  ],
  [
    "offline",
    "failed",
    "profile",
    "Device disconnected",
    "Continue on Gateway…",
    "Stop session on device…",
  ],
  [undefined, "failed", "device", "Cloud device", "Move session…", "Stop cloud device…"],
] as const)(
  "names the computer that has the session before the start of another: %s, %s %s",
  async (status, phase, targetKind, label, move, stop) => {
    const reason = "Reconnect the device to stop and sync its workspace.";
    const onPlacementMove = vi.fn();
    const view = await mount(
      { placement: { ...active, runner: status ? { kind: "device", status } : undefined } },
      {
        placementStartupStatus: { phase, targetKind },
        placementReclaimDisabledReason: status === "offline" ? reason : undefined,
        onPlacementMove,
      },
    );
    expect(view.label("chip")).toBe(label);
    await view.open();
    expect(view.label("move")).toBe(move);
    expect(view.label("reclaim")).toBe(stop);
    expect(view.part("reclaim")?.disabled).toBe(status === "offline");
    expect(view.part("reclaim")?.title).toBe(status === "offline" ? reason : "");
    expect(view.label("note")?.includes("Waiting for the device to reconnect") ?? false).toBe(
      status === "offline",
    );
    view.part("move")?.click();
    await view.settle();
    expect(onPlacementMove).toHaveBeenCalledOnce();
  },
);

it.each(["local", undefined] as const)(
  "asks for a computer for a session that only has a repository: %s",
  async (state) => {
    const onPlacementRecover = vi.fn();
    const view = await mount(
      {
        repositoryWorkspaceId: "repository-workspace-1",
        placement: state ? { ...timestamps, state } : undefined,
      },
      { onPlacementRecover },
    );
    expect(view.label("chip")).toBe("Device required");
    await view.open();
    expect(view.label("recovery")).toBe("Choose device…");
    expect(view.part("move")).toBeNull();
    view.part("recovery")?.click();
    await view.settle();
    expect(onPlacementRecover).toHaveBeenCalledOnce();
  },
);

it.each([
  ["restart", "recovery", "Restart session…", "reclaim"],
  ["stop-first", "reclaim", "Stop session on device…", "recovery"],
] as const)(
  "offers only one way on after a failure: %s",
  async (recoveryAction, action, label, absent) => {
    const view = await mount({
      placement: {
        ...timestamps,
        state: "failed",
        recoveryError: "worker disappeared",
        recoveryAction,
      },
    });
    await view.open();
    expect(view.label(action)).toBe(label);
    expect(view.part(absent)).toBeNull();
  },
);
