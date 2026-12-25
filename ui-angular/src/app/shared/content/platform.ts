/**
 * Substitute for ui/src/lib/reactive/platform.ts. Call the create functions in an injection
 * context or pass an injector; the subscription ends with it.
 */
import { DestroyRef, signal, type Signal } from "@angular/core";
import { listen } from "@ui/lib/reactive/listener.ts";
import { adapterInjector, type AdapterOptions } from "../../core/adapters/owner-context";

type BooleanListener = (value: boolean) => void;
type BooleanSubscription = {
  listeners: Set<BooleanListener>;
  stop: () => void;
};
type MediaSubscription = {
  media: MediaQueryList;
  readers: number;
  listeners: Set<BooleanListener>;
  stop?: () => void;
};
const mediaQueries = new WeakMap<Document, Map<string, MediaSubscription>>();
const visibility = new WeakMap<Document, BooleanSubscription>();

export function createMediaQuerySource(query: string, options?: AdapterOptions) {
  const destroyRef = adapterInjector(createMediaQuerySource, options).get(DestroyRef);
  const ownerDocument = document;
  const queries = mediaQueries.get(ownerDocument) ?? new Map<string, MediaSubscription>();
  let subscription = queries.get(query);
  if (!subscription) {
    const media = ownerDocument.defaultView!.matchMedia(query);
    subscription = { media, readers: 0, listeners: new Set() };
    queries.set(query, subscription);
    mediaQueries.set(ownerDocument, queries);
  }
  const current = subscription;
  current.readers += 1;
  const ownedListeners = new Set<BooleanListener>();
  const releaseUnused = () => {
    if (current.listeners.size === 0) {
      current.stop?.();
      current.stop = undefined;
      if (current.readers === 0) {
        queries.delete(query);
        if (queries.size === 0) {
          mediaQueries.delete(ownerDocument);
        }
      }
    }
  };
  destroyRef.onDestroy(() => {
    for (const listener of ownedListeners) {
      current.listeners.delete(listener);
    }
    ownedListeners.clear();
    current.readers -= 1;
    releaseUnused();
  });
  return {
    read: () => current.media.matches,
    subscribe(listener: BooleanListener) {
      const entry = (value: boolean) => listener(value);
      ownedListeners.add(entry);
      current.listeners.add(entry);
      current.stop ??= listen(current.media, "change", () => {
        const value = current.media.matches;
        const delivery = [...current.listeners];
        for (const callback of delivery) {
          if (current.listeners.has(callback)) {
            try {
              callback(value);
            } catch (error) {
              reportError(error);
            }
          }
        }
      });
      return () => {
        if (ownedListeners.delete(entry)) {
          current.listeners.delete(entry);
          releaseUnused();
        }
      };
    },
  };
}

/** The match is known at once, so `fallback` is only accepted for ui/src callers. */
export function createMediaQuery(
  query: string,
  _fallback?: boolean,
  options?: AdapterOptions,
): Signal<boolean> {
  const source = createMediaQuerySource(query, options);
  const matches = signal(source.read());
  source.subscribe((value) => matches.set(value));
  return matches.asReadonly();
}

export function subscribeDocumentVisibility(
  ownerDocument: Document,
  notify: BooleanListener,
): () => void {
  let subscription = visibility.get(ownerDocument);
  if (!subscription) {
    const listeners = new Set<BooleanListener>();
    subscription = {
      listeners,
      stop: listen(ownerDocument, "visibilitychange", () => {
        const value = ownerDocument.visibilityState !== "hidden";
        const delivery = [...listeners];
        for (const listener of delivery) {
          if (listeners.has(listener)) {
            try {
              listener(value);
            } catch (error) {
              reportError(error);
            }
          }
        }
      }),
    };
    visibility.set(ownerDocument, subscription);
  }
  const current = subscription;
  const entry: BooleanListener = (value) => notify(value);
  current.listeners.add(entry);
  return () => {
    if (current.listeners.delete(entry) && current.listeners.size === 0) {
      current.stop();
      visibility.delete(ownerDocument);
    }
  };
}

export function createDocumentVisibility(options?: AdapterOptions): Signal<boolean> {
  const destroyRef = adapterInjector(createDocumentVisibility, options).get(DestroyRef);
  const ownerDocument = document;
  const visible = signal(ownerDocument.visibilityState !== "hidden");
  destroyRef.onDestroy(subscribeDocumentVisibility(ownerDocument, (value) => visible.set(value)));
  return visible.asReadonly();
}
