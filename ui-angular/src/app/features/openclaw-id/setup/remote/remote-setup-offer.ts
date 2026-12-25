import { signal, untracked, type Type, type WritableSignal } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { t } from "@ui/lib/reactive/i18n.ts";

/** The connection of an admin that the banner is about. */
export type RemoteSetupOwner = { readonly client: GatewayBrowserClient; readonly revision: number };

export type RemoteSetupAction = { readonly label: string; open(): Promise<void> };

export const REMOTE_SETUP_LABELS = {
  setup: "openclawId.remoteSetup",
  upgrade: "openclawId.remoteUpgrade",
  resume: "openclawId.remoteResume",
  people: "openclawId.remotePeople",
} as const;
export type RemoteSetupMode = keyof typeof REMOTE_SETUP_LABELS;

export type RemoteSetupOffer = { readonly mode: RemoteSetupMode; open(): Promise<void> };

const offers = new WeakMap<ApplicationGateway, WritableSignal<RemoteSetupOffer | null>>();

/** What the banner of this Gateway offers now. Only the banner writes it. */
export function remoteSetupOffer(
  gateway: ApplicationGateway,
): WritableSignal<RemoteSetupOffer | null> {
  let offer = offers.get(gateway);
  if (!offer) {
    offer = untracked(() => signal<RemoteSetupOffer | null>(null));
    offers.set(gateway, offer);
  }
  return offer;
}

/** The same for the row of the identity menu. It reads signals, so that the row follows. */
export function remoteSetupAction(gateway: ApplicationGateway): RemoteSetupAction | null {
  const offer = remoteSetupOffer(gateway)();
  return offer && { label: t(REMOTE_SETUP_LABELS[offer.mode]), open: offer.open };
}

/** Loads the banner, a component with the input `owner`. The sidebar shows one per connection. */
export const loadRemoteSetupBanner = (): Promise<Type<unknown>> =>
  import("./remote-setup-banner").then(({ RemoteSetupBanner }) => RemoteSetupBanner);
