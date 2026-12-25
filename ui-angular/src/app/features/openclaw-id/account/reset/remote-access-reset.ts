import { computed, signal, untracked } from "@angular/core";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import {
  canCancelReset,
  resetInProgress,
  type ResetImpact,
  type ResetReplies,
  type ResetStatus,
} from "@openclaw-src/shared/openclaw-id-reset.ts";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { registerOpenClawIdDialogsEnglish } from "@ui/i18n/locales/en-openclaw-id-dialogs.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { OpenClawIdDialogState } from "../dialogs/open-dialog";

registerEnglishCatalog(registerOpenClawIdDialogsEnglish);

export type ResetTarget = {
  readonly gateway: ApplicationGateway;
  readonly client: GatewayBrowserClient;
  /** `gateway.connectionRevision` when the person asked for the reset. */
  readonly revision: number;
};

type ResetAction = "status" | "review" | "start" | "cancel";

/**
 * The reset of the remote access: what it would remove, the approval by the owner on another
 * device, and how it ends. It belongs to one connection and finishes with that.
 */
export class RemoteAccessReset implements OpenClawIdDialogState {
  readonly #impact = signal<ResetImpact | null>(null);
  readonly #consent = signal<ResetImpact | null>(null);
  readonly #status = signal<ResetStatus>({ state: "idle" });
  readonly #error = signal("");
  readonly #busy = signal(false);
  #running = false;
  #changed = false;
  #closed = false;
  /** The ended reset that the person looked past to review another one. */
  #reviewing: ResetStatus | undefined;
  #stops: (() => unknown)[] = [];

  /** What a reset would remove. Null while one is under way or has ended. */
  readonly impact = this.#impact.asReadonly();
  readonly status = this.#status.asReadonly();
  readonly state = computed(() => this.#status().state);
  readonly error = this.#error.asReadonly();
  readonly busy = this.#busy.asReadonly();
  /** For exactly the impact on screen: another one needs it again. */
  readonly consented = computed(() => {
    const impact = this.#impact();
    return impact !== null && this.#consent() === impact;
  });
  readonly canCancel = computed(() => canCancelReset(this.state()));
  readonly ended = computed(() => this.state() !== "idle" && !resetInProgress(this.state()));

  constructor(
    private readonly target: ResetTarget,
    private readonly finish: (reset: boolean) => void,
  ) {}

  start(): void {
    const { gateway } = this.target;
    this.#stops = [
      gateway.subscribeEvents(({ event, payload }) => {
        if (
          event === "openclawId.people.changed" &&
          asNullableRecord(payload)?.["activityOnly"] !== true
        ) {
          void this.#update("status");
        }
      }),
      gateway.subscribe(() => {
        if (!this.#connected()) {
          this.finish(false);
        }
      }),
    ];
    void this.#update("status");
  }

  close(): void {
    this.#closed = true;
    for (const stop of this.#stops.splice(0)) {
      stop();
    }
    this.#status.set({ state: "idle" });
  }

  /** The person closes the dialog. The result says whether the remote access was reset. */
  leave(): void {
    const state = untracked(this.state);
    this.finish(state === "published" || state === "publication_pending");
  }

  consent(given: boolean): void {
    this.#consent.set(given ? untracked(this.#impact) : null);
  }

  check(): Promise<void> {
    return this.#update("status");
  }

  begin(): Promise<void> {
    return untracked(this.consented) ? this.#update("start") : Promise.resolve();
  }

  cancel(): Promise<void> {
    return this.#update("cancel");
  }

  review(): Promise<void> {
    return this.#update("review");
  }

  #connected(): boolean {
    const { gateway, client, revision } = this.target;
    return (
      gateway.snapshot.phase === "connected" &&
      gateway.snapshot.client === client &&
      gateway.connectionRevision === revision
    );
  }

  #request<Action extends keyof ResetReplies>(action: Action) {
    return this.target.client.request<ResetReplies[Action]>("openclawId.reset", { action });
  }

  /** One request at a time. A change during another request is read right after it. */
  async #update(action: ResetAction): Promise<void> {
    if (!this.#connected() || this.#closed) {
      this.finish(false);
      return;
    }
    if (this.#running) {
      this.#changed ||= action === "status";
      return;
    }
    this.#running = true;
    this.#busy.set(true);
    this.#error.set("");
    try {
      await this.#run(action);
    } catch (error) {
      if (!this.#closed) {
        this.#impact.set(null);
        this.#error.set(formatUiError(error, t("openclawId.resetError")));
      }
    } finally {
      this.#running = false;
      if (!this.#closed) {
        this.#busy.set(false);
        if (this.#changed) {
          this.#changed = false;
          void this.#update("status");
        }
      }
    }
  }

  async #run(action: ResetAction): Promise<void> {
    const previousReview = this.#reviewing;
    this.#reviewing = undefined;
    if (action === "start") {
      const { code, approveUrl, expiresAtMs } = await this.#request("start");
      if (!this.#closed) {
        this.#impact.set(null);
        this.#status.set({ state: "waiting_keys", code, approveUrl, expiresAtMs });
      }
      return;
    }
    if (action === "cancel") {
      const { cancelled } = await this.#request("cancel");
      if (this.#closed) {
        return;
      }
      if (cancelled) {
        this.#status.set({ state: "cancelled" });
        return;
      }
    }
    const next = await this.#request("status");
    if (this.#closed) {
      return;
    }
    if (next.state === "idle" && this.state() === "published" && action === "status") {
      this.finish(true);
      return;
    }
    const sameReview =
      previousReview !== undefined &&
      previousReview.state === next.state &&
      previousReview.operationId === next.operationId;
    if (
      next.state === "idle" ||
      sameReview ||
      (action === "review" && !resetInProgress(next.state))
    ) {
      const { impact } = await this.#request("preview");
      if (!this.#closed) {
        this.#impact.update((previous) =>
          action !== "review" && JSON.stringify(previous) === JSON.stringify(impact)
            ? previous
            : impact,
        );
        this.#reviewing = next;
        this.#status.set({ state: "idle" });
      }
      return;
    }
    this.#impact.set(null);
    // A later status leaves the code out, which is still the same.
    this.#status.update((previous) =>
      next.state === "waiting_keys" && previous.state === "waiting_keys"
        ? { ...previous, ...next }
        : next,
    );
  }
}
