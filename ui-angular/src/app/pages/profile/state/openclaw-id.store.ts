import { computed, DestroyRef, inject, Injectable, InjectionToken, signal } from "@angular/core";
import {
  GatewayRequestError,
  resolveGatewayErrorDetailCode,
} from "@ui/api/gateway-connect-errors.ts";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { clawNameFromHostname } from "@ui/components/openclaw-id/claw-name.ts";
import { registerProfileEnglish } from "@ui/i18n/locales/en-profile.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import type { OpenClawIdStatusResult } from "@ui/lib/openclaw-id/types.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { GatewayService } from "../../../core/gateway/gateway.service";
import { APPLICATION_RUNTIME } from "../../../core/runtime/application-runtime.token";

registerEnglishCatalog(registerProfileEnglish);

export type OpenClawIdLinkOutcome =
  | "linked"
  | "linked_elsewhere"
  | "link_approval_required"
  | "profile_linked"
  | "owner_profile"
  | "profile_changed";

/** Signs in and links the account; null when the person cancels. */
export type OpenClawIdLinker = (
  client: GatewayBrowserClient,
  signal: AbortSignal,
) => Promise<OpenClawIdLinkOutcome | null>;

/**
 * Has no default: the sign-in of ui/src/lib/openclaw-id/link-profile.ts is a Solid dialog.
 * Without a provider the store reports canLink false.
 */
export const OPENCLAW_ID_LINKER = new InjectionToken<OpenClawIdLinker>("OpenClawIdLinker");

type LinkedAccount = { email: string | null; owner: boolean };
type LinkState =
  /** Not enabled, not connected or switched off on the gateway: show nothing. */
  | { phase: "hidden" }
  | { phase: "loading" }
  | { phase: "unavailable" }
  | { phase: "failed" }
  | { phase: "ready"; links: LinkedAccount[]; claw: string | null; canChange: boolean };
export type OpenClawIdPhase = LinkState["phase"];

type Connection = { client: GatewayBrowserClient; lifetime: AbortController };

const LINK_ERRORS: Partial<Record<OpenClawIdLinkOutcome, string>> = {
  linked_elsewhere: "profilePage.openclawId.linkedElsewhere",
  link_approval_required: "profilePage.openclawId.approvalRequired",
  profile_linked: "profilePage.openclawId.profileLinked",
  owner_profile: "profilePage.openclawId.failed",
  profile_changed: "profilePage.openclawId.failed",
};

/** The OpenClaw ID accounts linked to the signed-in profile. */
@Injectable()
export class OpenClawIdStore {
  readonly #gateway = inject(GatewayService).store;
  readonly #config = inject(APPLICATION_RUNTIME).config;
  readonly #linker = inject(OPENCLAW_ID_LINKER, { optional: true });
  readonly #state = signal<LinkState>({ phase: "hidden" });
  readonly #busy = signal(false);
  readonly #error = signal<string | null>(null);
  #connection: Connection | null = null;

  readonly phase = computed(() => this.#state().phase);
  readonly busy = this.#busy.asReadonly();
  readonly error = this.#error.asReadonly();
  /** Linked accounts, with the claw they own. */
  readonly accounts = computed<readonly string[]>(() => {
    const state = this.#state();
    return state.phase === "ready"
      ? state.links.map(({ email, owner }) => {
          const name = email ?? t("profilePage.openclawId.title");
          return owner && state.claw
            ? t("profilePage.openclawId.ownerOf", { email: name, claw: state.claw })
            : name;
        })
      : [];
  });
  readonly canLink = computed(() => {
    const state = this.#state();
    return (
      this.#linker !== null &&
      state.phase === "ready" &&
      state.canChange &&
      state.links.length === 0
    );
  });
  readonly canUnlink = computed(() => {
    const state = this.#state();
    return state.phase === "ready" && state.canChange && state.links.length > 0;
  });

  constructor() {
    const sync = () => this.#sync();
    const stops = [this.#gateway.subscribe(sync), this.#config.subscribe(sync)];
    sync();
    inject(DestroyRef).onDestroy(() => {
      stops.forEach((stop) => stop());
      this.#connection?.lifetime.abort();
      this.#connection = null;
    });
  }

  reload(): void {
    const connection = this.#connection;
    if (!connection) {
      return;
    }
    this.#state.set({ phase: "loading" });
    this.#load(connection).catch((error: unknown) => {
      if (this.#isCurrent(connection)) {
        const shared =
          error instanceof GatewayRequestError &&
          resolveGatewayErrorDetailCode(error) === "not_personal_connection";
        this.#state.set({ phase: shared ? "unavailable" : "failed" });
      }
    });
  }

  link(): Promise<void> {
    const linker = this.#linker;
    if (!linker || !this.canLink()) {
      return Promise.resolve();
    }
    return this.#run(async ({ client, lifetime }) => {
      const outcome = await linker(client, lifetime.signal);
      const message = outcome && LINK_ERRORS[outcome];
      return message ? t(message) : null;
    });
  }

  unlink(): Promise<void> {
    if (!this.canUnlink()) {
      return Promise.resolve();
    }
    return this.#run(async ({ client }) => {
      await client.request("openclawId.account", { action: "unlink" });
      return null;
    });
  }

  #sync(): void {
    const client = this.#config.current.openclawIdEnabled ? this.#gateway.snapshot.client : null;
    if (client === (this.#connection?.client ?? null)) {
      return;
    }
    this.#connection?.lifetime.abort();
    this.#connection = client && { client, lifetime: new AbortController() };
    this.#busy.set(false);
    this.#error.set(null);
    this.#state.set({ phase: "hidden" });
    this.reload();
  }

  #isCurrent(connection: Connection): boolean {
    return this.#connection === connection;
  }

  async #load(connection: Connection): Promise<void> {
    const { client } = connection;
    const status = await client.request<OpenClawIdStatusResult>("openclawId.status", {});
    if (!this.#isCurrent(connection)) {
      return;
    }
    if (status.status.state === "off") {
      this.#state.set({ phase: "hidden" });
      return;
    }
    const canChange = status.accountSignIn === "device";
    const { linked } = await client.request<{ linked: LinkedAccount[] }>("openclawId.account", {
      action: "link_status",
    });
    if (!this.#isCurrent(connection)) {
      return;
    }
    this.#state.set(
      !canChange && linked.length === 0
        ? { phase: "unavailable" }
        : {
            phase: "ready",
            links: linked,
            canChange,
            claw: status.link.hostname ? clawNameFromHostname(status.link.hostname) : null,
          },
    );
  }

  /** The operation returns a message to show, or null. */
  async #run(operation: (connection: Connection) => Promise<string | null>): Promise<void> {
    const connection = this.#connection;
    if (!connection || this.#busy()) {
      return;
    }
    this.#busy.set(true);
    this.#error.set(null);
    try {
      const message = await operation(connection);
      if (!this.#isCurrent(connection)) {
        return;
      }
      this.#error.set(message);
      await this.#load(connection);
    } catch (error) {
      if (this.#isCurrent(connection)) {
        this.#error.set(
          formatUiError(
            error instanceof Error ? error.message : t("profilePage.openclawId.failed"),
          ),
        );
      }
    } finally {
      if (this.#isCurrent(connection)) {
        this.#busy.set(false);
      }
    }
  }
}
