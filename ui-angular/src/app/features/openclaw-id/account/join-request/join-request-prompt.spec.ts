import type { ApplicationContext } from "@ui/app/context-types.ts";
import type { SidebarInboxEntry } from "@ui/components/sidebar-attention-entries.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openModals, press } from "../../../../shared/dialogs/testing/dialog-dom";
import { openClawIdPage } from "../testing/dialog-fixture";
import { bindJoinRequestPrompt } from "./join-request-prompt";

function request(name: string): SidebarInboxEntry {
  return {
    type: "attention",
    category: "system",
    kind: "openClawIdRequest",
    severity: "warning",
    icon: "users",
    requiresAction: true,
    dismissal: null,
    signature: `request:${name}`,
    label: `${name} asked to join`,
    detail: `${name.toLowerCase()}@example.test`,
    meta: { status: "3d left to decide" },
    action: { kind: "navigate", routeId: "access", search: `?request=member%3A${name}` },
  } as SidebarInboxEntry;
}

function inbox(...initial: SidebarInboxEntry[]) {
  const listeners = new Set<() => void>();
  const state = {
    entries: initial,
    phase: "connected",
    selfUser: { id: "profile-1" } as { id: string } | null | undefined,
    url: "ws://gateway.example.test",
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const navigate = vi.fn();
  // SAFETY: the prompt reads only these parts of the context.
  const context = {
    sidebarAttention: {
      get entries() {
        return state.entries;
      },
      subscribe,
    },
    gateway: {
      get snapshot() {
        return { phase: state.phase, selfUser: state.selfUser };
      },
      get connection() {
        return { gatewayUrl: state.url };
      },
      subscribe,
    },
    navigate,
  } as unknown as ApplicationContext;
  return {
    context,
    navigate,
    listeners,
    change(next: Partial<typeof state>) {
      Object.assign(state, next);
      listeners.forEach((listener) => listener());
    },
  };
}

const stored = () =>
  Object.keys(localStorage)
    .filter((key) => key.startsWith("openclaw.control.openclawIdJoinPrompts.v1:"))
    .map((key) => JSON.parse(localStorage.getItem(key) ?? "null") as unknown);

// The behaviour of ui/src/e2e/openclaw-id-join-request.e2e.test.ts.
describe("bindJoinRequestPrompt", () => {
  beforeEach(() => void vi.stubGlobal("localStorage", createStorageMock()));
  afterEach(() => vi.unstubAllGlobals());

  it("asks once about a person and leaves the request in the inbox", async () => {
    const page = await openClawIdPage();
    const source = inbox(request("Ada"));
    const stop = bindJoinRequestPrompt(source.context);
    await page.shows("Ada asked to join");
    expect(document.body.textContent).toContain("3d left to decide");
    await page.click("Later");
    await page.settled(() => expect(openModals()).toHaveLength(0));
    expect(source.navigate).not.toHaveBeenCalled();
    source.change({});
    await page.settle();
    expect(openModals()).toHaveLength(0);
    stop();
    expect(source.listeners.size).toBe(0);

    const again = bindJoinRequestPrompt(source.context);
    await page.settle();
    expect(openModals()).toHaveLength(0);
    source.change({ entries: [request("Ada"), request("Grace")] });
    await page.shows("Grace asked to join");
    again();
    await page.settled(() => expect(openModals()).toHaveLength(0));
  });

  it("leads to the request", async () => {
    const page = await openClawIdPage();
    const source = inbox(request("Ada"));
    const stop = bindJoinRequestPrompt(source.context);
    await page.shows("Ada asked to join");
    await page.click("Review");
    await page.settled(() =>
      expect(source.navigate).toHaveBeenCalledExactlyOnceWith("access", {
        search: "?request=member%3AAda",
      }),
    );
    stop();
  });

  it("follows the inbox while it is open", async () => {
    const page = await openClawIdPage();
    const source = inbox(request("Ada"));
    const stop = bindJoinRequestPrompt(source.context);
    await page.shows("Ada asked to join");
    const name = () => openModals()[0]?.querySelector("dialog")?.getAttribute("aria-label");
    expect(name()).toBe("Ada asked to join");
    source.change({ entries: [request("Grace"), request("Ada")] });
    await page.shows("Grace asked to join");
    expect(name()).toBe("Grace asked to join");
    expect(document.querySelector(".more")?.textContent).toContain("1");
    source.change({ entries: [] });
    await page.settled(() => expect(openModals()).toHaveLength(0));
    expect(stored()).toEqual([]);
    stop();
  });

  it("does not take the answer over to another person or Gateway", async () => {
    const page = await openClawIdPage();
    const source = inbox(request("Ada"));
    const stop = bindJoinRequestPrompt(source.context);
    await page.shows("Ada asked to join");
    press("Escape", openModals()[0]);
    await page.settled(() => expect(openModals()).toHaveLength(0));
    source.change({ selfUser: { id: "profile-2" } });
    await page.shows("Ada asked to join");
    source.change({ phase: "connecting" });
    await page.settled(() => expect(openModals()).toHaveLength(0));
    stop();
  });

  it("closes with the feature", async () => {
    const page = await openClawIdPage();
    const stop = bindJoinRequestPrompt(inbox(request("Ada")).context);
    await page.shows("Ada asked to join");
    stop();
    page.endFeature();
    await page.settled(() => expect(openModals()).toHaveLength(0));
  });
});
