import { computed, type Signal } from "@angular/core";
import type {
  TranscriptsExportResult,
  TranscriptsGetResult,
  TranscriptsListResult,
} from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationGateway, ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { hasOperatorReadAccess } from "@ui/app/operator-access.ts";
import { createGatewayConnectionLifecycle } from "@ui/lib/gateway-connection-lifecycle.ts";
import { isArchiveAccessDeniedError } from "@ui/lib/gateway-errors.ts";
import { storeSignal } from "../../../core/state/store-signal";

type ArchiveResults = {
  "transcripts.list": TranscriptsListResult;
  "transcripts.get": TranscriptsGetResult;
  "transcripts.export": TranscriptsExportResult;
};

export type ArchiveRequest<Method extends keyof ArchiveResults> = {
  method: Method;
  params: unknown;
  signal: AbortSignal;
  /** Whether the page still shows what this was asked for. */
  current: () => boolean;
  /** Other parameters to try once after this error. */
  fallback?: (error: unknown) => unknown;
  accept: (result: ArchiveResults[Method], current: () => boolean) => void;
};

/**
 * The requests to the archive of transcripts. An answer counts only while the client, the sign-in
 * and the selection it was asked with are still there, and no request was refused in between.
 */
export class MeetingsArchive {
  readonly snapshot: Signal<ApplicationGatewaySnapshot>;
  readonly connection = computed(() => {
    const { phase, offlineStable } = this.snapshot();
    if (phase === "connected") return "connected";
    return phase === "connecting" && !offlineStable ? "connecting" : "unavailable";
  });
  readonly allowed = computed(() => hasOperatorReadAccess(this.snapshot().hello?.auth ?? null));

  private readonly lifecycle;
  private refusals = 0;
  private disposed = false;
  private hello: unknown;
  private auth: unknown;

  /** `refused` runs when the gateway takes the right to read away, before the read fails. */
  constructor(
    private readonly gateway: ApplicationGateway,
    private readonly refused: (error: unknown) => void,
  ) {
    this.snapshot = storeSignal(gateway, () => gateway.snapshot);
    this.lifecycle = createGatewayConnectionLifecycle(gateway.snapshot);
  }

  /** Changes with every refusal. */
  get accessGeneration(): number {
    return this.refusals;
  }

  /** The client, if the page may read now. */
  client(): GatewayBrowserClient | null {
    const { phase, hello, client } = this.gateway.snapshot;
    return !this.disposed && phase === "connected" && hasOperatorReadAccess(hello?.auth ?? null)
      ? client
      : null;
  }

  /** Whether the client or the sign-in is another one than before. Then no older answer counts. */
  follow(snapshot: ApplicationGatewaySnapshot): boolean {
    const auth = snapshot.hello?.auth;
    const connectionChanged = this.lifecycle.transition(snapshot);
    const changed = connectionChanged || snapshot.hello !== this.hello || auth !== this.auth;
    this.hello = snapshot.hello;
    this.auth = auth;
    if (changed) this.lifecycle.invalidate();
    return changed;
  }

  /** Null while there is no connection. */
  capture(client: GatewayBrowserClient) {
    const scope = this.lifecycle.capture();
    if (!scope) return null;
    const { hello } = this.gateway.snapshot;
    const auth = hello?.auth;
    const { refusals } = this;
    return {
      auth: auth ?? null,
      isCurrent: () =>
        this.client() === client &&
        this.gateway.snapshot.hello === hello &&
        this.gateway.snapshot.hello?.auth === auth &&
        this.lifecycle.isCurrent(scope) &&
        this.refusals === refusals,
    };
  }

  /** Does nothing without a connection or the right to read. */
  async read<Method extends keyof ArchiveResults>(request: ArchiveRequest<Method>): Promise<void> {
    const client = this.client();
    const scope = client && this.capture(client);
    if (!scope) return;
    const current = () => !request.signal.aborted && scope.isCurrent() && request.current();
    const send = (params: unknown) =>
      client.request<ArchiveResults[Method]>(request.method, params, { signal: request.signal });
    try {
      let result: ArchiveResults[Method];
      try {
        result = await send(request.params);
      } catch (error) {
        const fallback =
          current() && !isArchiveAccessDeniedError(error) && request.fallback?.(error);
        if (!fallback) throw error;
        result = await send(fallback);
      }
      if (current()) request.accept(result, current);
    } catch (error) {
      if (!current()) return;
      if (isArchiveAccessDeniedError(error)) {
        this.refusals += 1;
        this.refused(error);
      }
      throw error;
    }
  }

  dispose(): void {
    this.disposed = true;
    this.lifecycle.dispose();
  }
}
