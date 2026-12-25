import { signal, untracked } from "@angular/core";
import { formatUiError } from "@ui/lib/format-error.ts";
import type { GatewayPage } from "../../../core/adapters/gateway-page";

export type RpcOutcome = Readonly<{
  /** The method that was sent, which the form may no longer show. */
  method: string;
}> &
  (Readonly<{ ok: true; result: unknown }> | Readonly<{ ok: false; error: string }>);

/** Any method of the gateway with parameters in JSON. One call at a time. */
export class ManualRpc {
  readonly method = signal("");
  readonly params = signal("{}");
  private readonly running = signal(false);
  private readonly settled = signal<RpcOutcome | null>(null);
  readonly pending = this.running.asReadonly();
  readonly outcome = this.settled.asReadonly();
  private epoch = 0;

  constructor(private readonly page: Pick<GatewayPage, "capture" | "isCurrent">) {}

  async call(): Promise<void> {
    const scope = this.page.capture();
    const method = untracked(this.method).trim();
    if (!scope || !method || untracked(this.running)) return;
    const epoch = ++this.epoch;
    this.running.set(true);
    this.settled.set(null);
    let outcome: RpcOutcome;
    try {
      const text = untracked(this.params).trim();
      const params: unknown = text ? JSON.parse(text) : {};
      outcome = { method, ok: true, result: await scope.client.request(method, params) };
    } catch (error) {
      outcome = { method, ok: false, error: formatUiError(error) };
    }
    if (epoch !== this.epoch) return;
    this.running.set(false);
    if (this.page.isCurrent(scope)) this.settled.set(outcome);
  }

  /** The connection is gone: an answer that still comes belongs to nobody. */
  retire(): void {
    this.epoch += 1;
    this.running.set(false);
  }

  /** Another gateway or account: its answers are not shown to the next one. */
  clear(): void {
    this.retire();
    this.settled.set(null);
  }
}
