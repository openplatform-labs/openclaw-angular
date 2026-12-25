import type { EnvironmentSummary } from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient, GatewayEventListener } from "@ui/api/gateway.ts";
import type { DesktopConnectionHandle } from "@ui/components/desktop/desktop-client.ts";
import { vi } from "vitest";

// Test support only.

export const desktopEnvironment = {
  id: "worker-desktop-1",
  type: "worker",
  status: "available",
  desktop: true,
  worker: {
    providerId: "crabbox",
    state: "attached",
    ageMs: 1_000,
    attachedSessionIds: ["main"],
    tunnelStatus: "connected",
  },
} satisfies EnvironmentSummary;

export function createConnectionHandle(overrides: Partial<DesktopConnectionHandle> = {}) {
  return {
    disconnect: vi.fn(),
    disableInput: vi.fn(),
    setPresented: vi.fn(() => true),
    sendBackspace: vi.fn(),
    sendKeyboardEvent: vi.fn(),
    sendText: vi.fn(),
    setSizingMode: vi.fn(),
    ...overrides,
  } satisfies DesktopConnectionHandle;
}

export function createGatewayClient(request: unknown) {
  const listeners = new Set<GatewayEventListener>();
  const unsubscribe = vi.fn((listener: GatewayEventListener) => listeners.delete(listener));
  return {
    // SAFETY: the panel uses no other member of a client.
    client: {
      gatewayUrl: "ws://gateway.test",
      request,
      addEventListener(listener: GatewayEventListener) {
        listeners.add(listener);
        return () => unsubscribe(listener);
      },
    } as unknown as GatewayBrowserClient,
    emit(event: string, payload: unknown) {
      for (const listener of Array.from(listeners)) {
        if (listeners.has(listener)) {
          listener({ type: "event", event, payload });
        }
      }
    },
    unsubscribe,
  };
}
