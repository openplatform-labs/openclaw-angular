import { computed, DestroyRef, inject, Injectable, signal, type Signal } from "@angular/core";
import { asOptionalRecord } from "@openclaw/normalization-core/record-coerce";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { registerProfileEnglish } from "@ui/i18n/locales/en-profile.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import {
  channelAccountKey,
  ChannelAccountsState,
  type ChannelAccount,
} from "@ui/pages/profile/channel-accounts-state.ts";
import { DiscordIdentityState } from "@ui/pages/profile/discord-identity-state.ts";
import { GatewayService } from "../../../core/gateway/gateway.service";

registerEnglishCatalog(registerProfileEnglish);

export type { ChannelAccount };

type IdentityOwner = {
  sync(snapshot: ApplicationGatewaySnapshot): void;
  load(): Promise<void>;
  dispose(): void;
};

/** Follows the connection, and reads again when the gateway reports a changed identity. */
function bindIdentityOwner<T extends IdentityOwner>(
  create: (publish: () => void) => T,
  idle: (owner: T) => boolean,
) {
  const gateway = inject(GatewayService);
  const revision = signal(0);
  const owner = create(() => revision.update((value) => value + 1));
  const stop = gateway.store.subscribe((snapshot) => owner.sync(snapshot));
  gateway.onEvent("sessions.changed", ({ payload }) => {
    if (asOptionalRecord(payload)?.["reason"] === "profile-identity" && idle(owner)) {
      void owner.load();
    }
  });
  owner.sync(gateway.store.snapshot);
  inject(DestroyRef).onDestroy(() => {
    stop();
    owner.dispose();
  });
  const read = <R>(select: (current: T) => R): Signal<R> =>
    computed(() => {
      revision();
      return select(owner);
    });
  return { owner, read };
}

export type ChannelAccountRow = {
  key: string;
  account: ChannelAccount;
  /** Includes the account id when the channel has several accounts. */
  title: string;
  linked: boolean;
  /** Code the person sends to the channel, until it expires or is used. */
  code: { code: string; expiresAt: number } | null;
};

@Injectable()
export class ChannelAccountsStore {
  readonly #bound = bindIdentityOwner(
    (publish) => new ChannelAccountsState(publish),
    (state) => !state.busy,
  );
  readonly #accounts = this.#bound.read((state) => state.accounts);
  readonly #pending = this.#bound.read((state) => state.pending);

  readonly available = this.#bound.read((state) => state.available);
  readonly loading = this.#bound.read((state) => state.loading);
  readonly busy = this.#bound.read((state) => state.busy !== null);
  readonly error = this.#bound.read((state) => state.error);
  readonly rows = computed<readonly ChannelAccountRow[]>(() => {
    const counts = new Map<string, number>();
    for (const { channelId } of this.#accounts()) {
      counts.set(channelId, (counts.get(channelId) ?? 0) + 1);
    }
    const pending = this.#pending();
    return this.#accounts().map((account) => {
      const key = channelAccountKey(account);
      return {
        key,
        account,
        title:
          (counts.get(account.channelId) ?? 0) > 1
            ? `${account.label} · ${account.accountId}`
            : account.label,
        linked: account.senderIds.length > 0,
        code: pending?.key === key ? { code: pending.code, expiresAt: pending.expiresAt } : null,
      };
    });
  });

  load(): Promise<void> {
    return this.#bound.owner.load();
  }

  requestCode(account: ChannelAccount): Promise<void> {
    return this.#bound.owner.mutate("code", account);
  }

  /** Removes the link, or withdraws a code that was not used yet. */
  disconnect(account: ChannelAccount): Promise<void> {
    return this.#bound.owner.mutate("disconnect", account);
  }
}

@Injectable()
export class DiscordIdentityStore {
  readonly #bound = bindIdentityOwner(
    (publish) => new DiscordIdentityState(publish),
    (state) => !state.busy && !state.flow,
  );

  readonly available = this.#bound.read((state) => state.available);
  readonly loading = this.#bound.read((state) => state.loading);
  readonly busy = this.#bound.read((state) => state.busy);
  readonly error = this.#bound.read((state) => state.error);
  readonly accounts = this.#bound.read((state) => state.accounts);
  readonly accountId = this.#bound.read((state) => state.accountId);
  readonly selected = this.#bound.read((state) => state.selected ?? null);
  /** Address to continue at while an authorization is open. */
  readonly authorizationUrl = this.#bound.read((state) => state.flow?.url ?? null);
  readonly linked = computed(() => !this.loading() && Boolean(this.selected()?.senderIds.length));
  /** The gateway cannot link Discord with the selected account. */
  readonly unavailable = computed(() => {
    const selected = this.selected();
    return !this.loading() && !selected?.available && !selected?.senderIds.length && !this.error();
  });
  readonly canConnect = computed(
    () =>
      this.available() &&
      this.selected()?.available === true &&
      !this.busy() &&
      this.authorizationUrl() === null,
  );

  load(): Promise<void> {
    return this.#bound.owner.load();
  }

  selectAccount(accountId: string): void {
    const { owner } = this.#bound;
    if (!owner.busy && !owner.flow) {
      owner.accountId = accountId;
      owner.publish();
    }
  }

  /** Call directly from the click: the browser only opens the window during a user gesture. */
  connect(): Promise<void> {
    return this.#bound.owner.connect();
  }

  cancel(): Promise<void> {
    return this.#bound.owner.mutate("cancel");
  }

  disconnect(): Promise<void> {
    return this.#bound.owner.mutate("disconnect");
  }
}
