import { computed, inject, Injectable } from "@angular/core";
import { APPLICATION_RUNTIME } from "./application-runtime.token";

/** The gateway a link asked for. Nothing connects to it, or sends it a token, before confirm(). */
@Injectable({ providedIn: "root" })
export class PendingGatewayService {
  readonly #runtime = inject(APPLICATION_RUNTIME);

  /** Address to show in the confirmation dialog, or null when there is nothing to confirm. */
  readonly gatewayUrl = computed(() => this.#runtime.pendingGatewayConnection?.gatewayUrl ?? null);

  confirm(): void {
    this.#runtime.confirmPendingGatewayConnection();
  }

  /** Stays on the current gateway and forgets the credentials of the link. */
  cancel(): void {
    this.#runtime.cancelPendingGatewayConnection();
  }
}
