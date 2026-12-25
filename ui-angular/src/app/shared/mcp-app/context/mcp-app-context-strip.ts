import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  untracked,
} from "@angular/core";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import {
  type McpAppContextEntry,
  type McpAppContextState,
  publishMcpAppContext,
  readMcpAppContexts,
  subscribeMcpAppContexts,
} from "@ui/lib/mcp-app-context.ts";
import { sameScope } from "../../../core/adapters/owner-context";
import { ownerSignal } from "../../../core/adapters/owner-signal";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";
import { lazyComponent } from "../../content-views/lazy-component";
import { McpAppLazyPart } from "../lazy-part";

const contextView = lazyComponent(() =>
  import("./mcp-app-context-strip-view").then((module) => module.McpAppContextStripView),
);

/**
 * What running apps add to the next message of a session, above the text field. It follows the
 * gateway when an app changes it, and shows nothing when there is none.
 *
 * Port of ui/src/components/solid/mcp-app-context-strip.tsx.
 */
@Component({
  selector: "openclaw-mcp-app-context-strip",
  imports: [McpAppLazyPart],
  template: `
    @if (entries().length) {
      <app-mcp-app-lazy-part [source]="view" [inputs]="viewInputs()" />
    }
  `,
  styles: ":host { display: block; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class McpAppContextStrip {
  readonly sessionKey = input.required<string>();
  readonly agentId = input.required<string>();

  private readonly gateway = inject(APPLICATION_CONTEXT).gateway;
  private readonly client = storeSignal(this.gateway, () => this.gateway.snapshot.client, {
    equal: Object.is,
  });
  private readonly owner = computed(
    () => ({ client: this.client(), sessionKey: this.sessionKey(), agentId: this.agentId() }),
    { equal: sameScope },
  );
  protected readonly entries = ownerSignal(this.owner, {
    read: ({ client, sessionKey, agentId }) => readMcpAppContexts(client, sessionKey, agentId),
    subscribe: ({ client }, notify) =>
      client ? subscribeMcpAppContexts(client, notify) : undefined,
  });
  protected readonly view = contextView;
  protected readonly viewInputs = computed(() => ({
    sessionKey: this.sessionKey(),
    agentId: this.agentId(),
    entries: this.entries(),
  }));

  /** The last question about each entry. Older answers are dropped. */
  private readonly refreshes = new WeakMap<McpAppContextEntry, Promise<unknown>>();
  private mounted = true;

  constructor() {
    const stop = this.gateway.subscribeEvents((event) => {
      if (event.event === "mcp.app.hostContextChanged") {
        untracked(() => this.contextChanged(asNullableRecord(event.payload)));
      }
    });
    inject(DestroyRef).onDestroy(() => {
      this.mounted = false;
      stop();
    });
  }

  private contextChanged(payload: Record<string, unknown> | null): void {
    const { client } = this.gateway.snapshot;
    const entry = readMcpAppContexts(client, this.sessionKey(), this.agentId()).find(
      ({ viewId }) => viewId === payload?.["viewId"],
    );
    if (!client || !payload || !entry) {
      return;
    }
    if (payload["modelContext"] !== null) {
      void this.refresh(client, entry);
    } else if ("updateId" in payload && payload["updateId"] === entry.state?.updateId) {
      publishMcpAppContext(client, { ...entry, state: null });
    }
  }

  private async refresh(client: GatewayBrowserClient, entry: McpAppContextEntry): Promise<void> {
    const scope = gatewayPresentationScope(this.gateway).key;
    const sessionKey = this.sessionKey();
    const agentId = this.agentId();
    const request = client.request<{ state: McpAppContextState }>("mcp.app.modelContext", {
      sessionKey: entry.sessionKey,
      agentId: entry.agentId,
      viewId: entry.viewId,
    });
    this.refreshes.set(entry, request);
    const result = await request.catch(() => undefined);
    if (
      result &&
      this.mounted &&
      this.refreshes.get(entry) === request &&
      this.gateway.snapshot.client === client &&
      gatewayPresentationScope(this.gateway).key === scope &&
      this.sessionKey() === sessionKey &&
      this.agentId() === agentId &&
      readMcpAppContexts(client, sessionKey, agentId).includes(entry)
    ) {
      publishMcpAppContext(client, { ...entry, state: result.state });
    }
  }
}
