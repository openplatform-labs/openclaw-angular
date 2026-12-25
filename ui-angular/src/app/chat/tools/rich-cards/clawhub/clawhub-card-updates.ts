import { DestroyRef, inject, InjectionToken, type Provider } from "@angular/core";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import type { CardStatus } from "@ui/pages/chat/components/chat-clawhub-card-status.ts";
import type { pluginInstallOperations } from "@ui/pages/plugins/install-progress.ts";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";

const MAX_PLUGIN_CARDS = 32;

/** What the cards of one transcript know, for rows that leave the page and come back. */
export function createTranscriptPluginCards(gateway: ApplicationGateway) {
  const entries = new Map<string, { status?: CardStatus }>();
  let stop: (() => void) | undefined;
  inject(DestroyRef).onDestroy(() => stop?.());
  return {
    /** Forgets everything when the gateway changes or a plugin was installed. */
    watch(installations: ReturnType<typeof pluginInstallOperations>): void {
      if (stop) {
        return;
      }
      const stopUpdates = subscribeClawHubCardUpdates(gateway, document, () => entries.clear());
      const stopInstallations = installations.subscribe(({ settled }) => {
        if (settled) {
          entries.clear();
        }
      });
      stop = () => {
        stopUpdates();
        stopInstallations();
      };
    },
    admit(id: string, sessionKey: string, agentId: string, force: boolean) {
      const key = JSON.stringify([sessionKey, agentId, id]);
      const entry = { status: force ? undefined : entries.get(key)?.status };
      entries.delete(key);
      entries.set(key, entry);
      if (entries.size > MAX_PLUGIN_CARDS) {
        for (const oldest of entries.keys()) {
          entries.delete(oldest);
          break;
        }
      }
      return entry;
    },
  };
}

export type TranscriptPluginCards = ReturnType<typeof createTranscriptPluginCards>;

/** Null outside of a transcript. The transcript adds `provideTranscriptPluginCards()`. */
export const TRANSCRIPT_PLUGIN_CARDS = new InjectionToken<TranscriptPluginCards | null>(
  "transcript plugin cards",
  { providedIn: "root", factory: () => null },
);

/** For the providers of the component that owns the rows of one transcript. */
export function provideTranscriptPluginCards(): Provider {
  return {
    provide: TRANSCRIPT_PLUGIN_CARDS,
    useFactory: () => createTranscriptPluginCards(inject(APPLICATION_CONTEXT).gateway),
  };
}

type CardUpdate = (force: boolean) => void;
type CardUpdates = { readonly listeners: Set<CardUpdate>; readonly stop: () => void };

const owners = new WeakMap<ApplicationGateway, Map<Document, CardUpdates>>();

/**
 * Tells every card when it has to look again: after a change of the connection, and with `force`
 * when the person comes back to the window. All cards of a page share one subscription.
 */
export function subscribeClawHubCardUpdates(
  gateway: ApplicationGateway,
  document: Document,
  listener: CardUpdate,
): () => void {
  let documents = owners.get(gateway);
  if (!documents) {
    documents = new Map();
    owners.set(gateway, documents);
  }
  let owner = documents.get(document);
  if (!owner) {
    owner = createCardUpdates(gateway, document);
    documents.set(document, owner);
  }
  const current = owner;
  const pages = documents;
  // An own function, so that the same listener can be there twice.
  const entry: CardUpdate = (force) => listener(force);
  current.listeners.add(entry);
  return () => {
    if (!current.listeners.delete(entry) || current.listeners.size > 0) {
      return;
    }
    current.stop();
    pages.delete(document);
    if (pages.size === 0) {
      owners.delete(gateway);
    }
  };
}

function createCardUpdates(gateway: ApplicationGateway, document: Document): CardUpdates {
  const listeners = new Set<CardUpdate>();
  let { client, hello, phase, pluginCapabilities } = gateway.snapshot;
  let connected = phase === "connected";
  let pluginGeneration = pluginCapabilities?.generation;
  let pending = false;

  /** False when a listener made the reason for this round obsolete. */
  const notify = (force: boolean, current: () => boolean): boolean => {
    for (const listener of [...listeners]) {
      if (!current()) {
        return false;
      }
      if (!listeners.has(listener)) {
        continue;
      }
      try {
        listener(force);
      } catch (error) {
        reportError(error);
      }
    }
    return true;
  };

  const stopGateway = gateway.subscribe((snapshot) => {
    const nextConnected = snapshot.phase === "connected";
    const nextGeneration = snapshot.pluginCapabilities?.generation;
    const changed =
      client !== snapshot.client ||
      hello !== snapshot.hello ||
      connected !== nextConnected ||
      pluginGeneration !== nextGeneration;
    ({ client, hello } = snapshot);
    connected = nextConnected;
    pluginGeneration = nextGeneration;
    if (changed || pending) {
      pending = true;
      if (notify(false, () => gateway.snapshot === snapshot)) {
        pending = false;
      }
    }
  });
  const activate = () =>
    notify(
      true,
      () => gateway.snapshot.phase === "connected" && document.visibilityState === "visible",
    );
  const stopVisibility = listen(document, "visibilitychange", activate);
  const stopFocus = document.defaultView
    ? listen(document.defaultView, "focus", activate)
    : undefined;
  return {
    listeners,
    stop: () => {
      stopGateway();
      stopVisibility();
      stopFocus?.();
    },
  };
}
