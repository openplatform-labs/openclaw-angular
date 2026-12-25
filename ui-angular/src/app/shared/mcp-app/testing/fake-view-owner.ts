import { signal } from "@angular/core";
import type { McpAppViewOwner } from "@ui/components/mcp-app-view-owner.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { createMcpAppConfirm } from "@ui/components/mcp-app-confirm.ts";
import type { McpAppView } from "../view/mcp-app-view";
import type { LazyMcpAppViewSource } from "../view/mcp-app-view.token";
import type { CreateMcpAppView } from "../view/mcp-app-view-owner";

// Test support only, also for the gallery, so without vitest.

type OwnerState = ReturnType<McpAppViewOwner["read"]>;

/** Stands in for the owner of ui/src, which needs a sandbox host and a frame that runs. */
export function createFakeViewOwner(initial: OwnerState = { inactive: null, error: null }) {
  const calls: string[] = [];
  const owners: Array<{
    host: Parameters<CreateMcpAppView>[0];
    set(state: OwnerState): void;
  }> = [];
  const confirmation = createMcpAppConfirm();
  const create = (
    host: Parameters<CreateMcpAppView>[0],
    _context: ApplicationContext,
    afterSettlement: (callback: () => void) => void,
    publishState: () => void,
  ) => {
    let state = initial;
    owners.push({
      host,
      set(next) {
        state = next;
        publishState();
      },
    });
    return {
      confirmation,
      start: () => calls.push("start"),
      dispose: () => calls.push("dispose"),
      inputChanged: () => afterSettlement(() => calls.push(`inputs ${host.viewId}`)),
      setup: async (binding: unknown) => void calls.push(`setup ${JSON.stringify(binding)}`),
      currentBinding: () => ({ viewId: host.viewId }),
      teardown: async () => void calls.push("teardown"),
      restartAfterTeardown: () => calls.push("restart"),
      read: () => state,
      setMount: (element: HTMLDivElement) => {
        calls.push(`mount ${element.className}`);
        const frame = element.ownerDocument.createElement("iframe");
        frame.title = host.title;
        element.append(frame);
      },
    };
  };
  // SAFETY: the view calls only the members above.
  return { create: create as unknown as CreateMcpAppView, calls, owners, confirmation };
}

/** The view as an already loaded component, or one that fails to load. */
export function loadedView(
  component: typeof McpAppView,
  preload: () => Promise<void> = async () => undefined,
): LazyMcpAppViewSource {
  return {
    component: signal(component),
    failure: signal(undefined),
    load: () => undefined,
    preload,
  };
}
