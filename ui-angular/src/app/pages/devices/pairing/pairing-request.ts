import {
  afterNextRender,
  computed,
  DestroyRef,
  inject,
  Injector,
  signal,
  type Signal,
} from "@angular/core";
import type { DevicePairSetupLifecycle } from "@ui/lib/device-pair-setup.ts";
import type { DevicePairing } from "../../../shell/pairing/device-pairing";

type PairingRequest = { readonly lifecycle: DevicePairSetupLifecycle };

/**
 * One request for a code. It counts as running until it settles or the dialog shows something new,
 * whichever is first, so that a slow answer to an old question locks nothing.
 */
export class PairingRequests {
  private readonly injector = inject(Injector);
  private readonly request = signal<PairingRequest | null>(null);
  readonly running = computed(() => {
    const { open, lifecycle } = this.pairing();
    return open && this.request()?.lifecycle === lifecycle;
  });

  private closed = false;

  constructor(private readonly pairing: Signal<DevicePairing>) {
    inject(DestroyRef).onDestroy(() => (this.closed = true));
  }

  /** A dialog that was closed keeps its last input. */
  isOpen(): boolean {
    return !this.closed && this.pairing().open;
  }

  /** Resolves to true when nothing on the screen tells that the request failed. */
  async run(): Promise<boolean> {
    let request: PairingRequest = { lifecycle: this.pairing().lifecycle };
    this.request.set(request);
    const operation = this.pairing().refresh();
    const settled = operation.then(
      () => true,
      () => false,
    );
    // What the request itself has put on the screen first, for example that it is loading.
    await Promise.race([settled, this.nextRender()]);
    if (this.request() === request) {
      request = { lifecycle: this.pairing().lifecycle };
      this.request.set(request);
    }
    const succeeded = await settled;
    const failedSilently =
      !succeeded && this.isOpen() && this.pairing().lifecycle === request.lifecycle;
    if (this.request() === request) {
      this.request.set(null);
    }
    return failedSilently;
  }

  private nextRender(): Promise<void> {
    return new Promise((resolve) => {
      afterNextRender({ read: () => resolve() }, { injector: this.injector });
    });
  }
}
