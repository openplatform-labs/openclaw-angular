import { effect, signal, untracked, type Signal } from "@angular/core";
import { createMcpAppUnmountGate } from "@ui/components/mcp-app-unmount.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";

export type McpAppRetirementContent = { readonly identity: string };

/**
 * Keeps the content of the last identity until the apps under `roots` have saved their state:
 *
 *     protected readonly content = createMcpAppRetirement(this.viewId, () => [this.host]);
 *
 *     @for (content of [content()]; track content.identity) { ... }
 *
 * The object changes when the next content may take the place. If the identity went back meanwhile,
 * it stays, and its apps start again. Port of ui/src/components/mcp-app-retirement.tsx.
 */
export function createMcpAppRetirement(
  identity: () => string,
  roots: () => Iterable<ParentNode>,
  options?: AdapterOptions,
): Signal<McpAppRetirementContent> {
  const injector = adapterInjector(createMcpAppRetirement, options);
  const revision = signal(0);
  const gate = createMcpAppUnmountGate<McpAppRetirementContent>(() =>
    revision.update((value) => value + 1),
  );
  const content = signal<McpAppRetirementContent>({ identity: "" });
  effect(
    () => {
      revision();
      const next = identity();
      untracked(() =>
        content.set(
          gate.render(next, () => ({ identity: next }), roots, { retainRenderedValue: true }),
        ),
      );
    },
    { injector },
  );
  return content.asReadonly();
}
