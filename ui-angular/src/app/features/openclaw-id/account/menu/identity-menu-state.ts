import { computed, effect, inject, signal, untracked } from "@angular/core";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { usesMembership } from "@ui/lib/openclaw-id/membership.ts";
import type {
  OpenClawIdPeopleLink,
  OpenClawIdPublication,
  OpenClawIdStatusResult,
} from "@ui/lib/openclaw-id/types.ts";
import { subscribableSignal } from "../../../../core/adapters/owner-signal";
import { createTimeout } from "../../../../core/adapters/timers";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import type { IdentityMenuExtension } from "../../../../shell/sidebar/menus/sidebar-identity-menu";
import { sidebarMenuAction } from "../../../../shell/sidebar/menus/sidebar-dropdown";
import { remoteSetupAction } from "../../setup/remote/remote-setup-offer";
import {
  MenuValue,
  openClawIdMenuEntries,
  openClawIdMenuIdentity,
  openClawIdSignOutEntries,
} from "./account-menu";
import { selectOpenClawIdMenuValue } from "./select-menu-value";

const COPIED_MS = 2200;

/** Whether this connection can approve devices and, on the computer of the Claw, reset it. */
function mayManageDevices({ channel, link, status }: OpenClawIdStatusResult): boolean {
  return (
    channel !== null &&
    !link.rootPub &&
    !(link.version === 2 && !link.linked) &&
    status.state !== "off"
  );
}

/** Whether the keys of a Claw of the first version can need attention. */
function hasPublication({ channel, link, owner }: OpenClawIdStatusResult): boolean {
  return (
    channel === "local_operator" &&
    link.version !== 2 &&
    owner === true &&
    link.linked &&
    !usesMembership(link)
  );
}

/** What one connection tells about the OpenClaw ID of the Claw. Ends with the connection. */
class ConnectionAccount {
  readonly status = signal<OpenClawIdStatusResult | null>(null);
  readonly publication = signal<OpenClawIdPublication | null>(null);
  readonly canManageDevices = signal(false);
  readonly #client: GatewayBrowserClient;
  #statusRead = 0;
  #publicationRead = 0;
  #ended = false;

  constructor(client: GatewayBrowserClient) {
    this.#client = client;
  }

  end(): void {
    this.#ended = true;
  }

  async load(): Promise<void> {
    const read = ++this.#statusRead;
    const status = await this.#client
      .request<OpenClawIdStatusResult>("openclawId.status", {})
      .catch(() => null);
    if (this.#ended || read !== this.#statusRead) {
      return;
    }
    this.status.set(status);
    const manageable = status !== null && mayManageDevices(status);
    if (!manageable) {
      this.canManageDevices.set(false);
    }
    await Promise.all([
      manageable && this.#loadCapability(status, read),
      status && hasPublication(status) && this.#loadPublication(),
    ]);
  }

  /** The people or the keys of the Claw are not what they were. */
  changed(): void {
    const status = untracked(this.status);
    if (status?.channel !== "local_operator") {
      return;
    }
    if (status.link.version === 2) {
      void this.load();
    } else if (hasPublication(status)) {
      void this.#loadPublication();
    }
  }

  /** An older Gateway does not know these methods. */
  async #loadCapability({ channel }: OpenClawIdStatusResult, read: number): Promise<void> {
    const allowed = await (
      channel === "local_operator"
        ? this.#client
            .request<{ state?: unknown }>("openclawId.reset", { action: "status" })
            .then((result) => Boolean(asNullableRecord(result)?.["state"]))
        : this.#client
            .request<{ pending?: unknown }>("openclawId.enrollment.pending", {})
            .then((result) => asNullableRecord(result)?.["pending"] !== undefined)
    ).catch(() => false);
    if (!this.#ended && read === this.#statusRead) {
      this.canManageDevices.set(allowed);
    }
  }

  /** Keeps the last answer when a later request fails. */
  async #loadPublication(): Promise<void> {
    const read = ++this.#publicationRead;
    try {
      const { link } = await this.#client.request<{ link: OpenClawIdPeopleLink }>(
        "openclawId.people",
        {},
      );
      if (!this.#ended && read === this.#publicationRead) {
        this.publication.set(link.publication ?? null);
      }
    } catch {
      // The menu shows what it knows.
    }
  }
}

/**
 * The part of the identity menu that comes from the OpenClaw ID. It asks the Gateway again for
 * each opening, so create it with the menu. Needs an injection context. Port of
 * ui/src/components/openclaw-id/identity-menu.tsx.
 */
export class OpenClawIdMenuState {
  readonly #context = inject(APPLICATION_CONTEXT);
  readonly #connection = subscribableSignal(
    () => this.#context.gateway,
    ({ snapshot, connectionRevision }) =>
      snapshot.phase === "connected" && snapshot.client
        ? { client: snapshot.client, revision: connectionRevision }
        : null,
    { equal: (a, b) => a?.client === b?.client && a?.revision === b?.revision },
  );
  readonly #account = signal<ConnectionAccount | null>(null);
  readonly #copied = signal(false);
  readonly #resetCopied = createTimeout(() => this.#copied.set(false), COPIED_MS);

  /** Undefined while the Gateway has not answered or has no OpenClaw ID. */
  readonly extension = computed((): IdentityMenuExtension | undefined => {
    const account = this.#account();
    const status = account?.status();
    if (!account || !status || status.status.state === "off") {
      return undefined;
    }
    const setup = remoteSetupAction(this.#context.gateway);
    return {
      identity: openClawIdMenuIdentity(status),
      entries: [
        ...(setup ? [sidebarMenuAction(MenuValue.remoteSetup, setup.label, "radio")] : []),
        ...openClawIdMenuEntries(
          status,
          account.publication(),
          this.#copied,
          account.canManageDevices(),
        ),
      ],
      signOut: openClawIdSignOutEntries(status),
      onSelect: (value) => {
        if (value === MenuValue.remoteSetup) {
          void setup?.open();
          return true;
        }
        return this.#select(value, account);
      },
    };
  });

  constructor() {
    effect((onCleanup) => {
      const connection = this.#connection();
      const account = connection && new ConnectionAccount(connection.client);
      untracked(() => this.#account.set(account ?? null));
      if (!account) {
        return;
      }
      const stop = untracked(() =>
        this.#context.gateway.subscribeEvents(({ event }) => {
          if (event === "openclawId.people.changed") {
            account.changed();
          }
        }),
      );
      onCleanup(() => {
        account.end();
        stop();
      });
      untracked(() => void account.load());
    });
  }

  #select(value: string, account: ConnectionAccount): boolean {
    const { gateway, basePath, sidebarAttention } = this.#context;
    return untracked(() =>
      selectOpenClawIdMenuValue(value, {
        status: account.status(),
        deviceGateway: account.canManageDevices() ? gateway : undefined,
        client: gateway.snapshot.client,
        basePath,
        onLinkCopied: () => {
          this.#copied.set(true);
          this.#resetCopied.schedule();
        },
        onKeysChanged: () => sidebarAttention.refreshOpenClawId(),
      }),
    );
  }
}
