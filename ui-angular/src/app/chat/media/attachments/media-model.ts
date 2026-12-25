import { computed, DestroyRef, inject, signal, type Signal } from "@angular/core";
import {
  observeChatMediaResourceSubscriber,
  releaseChatMediaResourceOwner,
  type ImageRenderOptions,
} from "@ui/pages/chat/components/chat-message-media.ts";

/**
 * What the media stores know, asked while it is computed and again when a store reports a change of
 * something that was asked for. `project` gets the options with that report. Another `scope` lets go
 * of what the last one asked for. Create it in an injection context.
 */
export function createMediaModel<T>(
  options: () => ImageRenderOptions,
  scope: () => string,
  project: (options: ImageRenderOptions) => T,
): Signal<T> {
  const revision = signal(0);
  let active = true;
  let computing = false;
  let currentScope: string | undefined;
  const refresh = () => {
    if (!active) {
      return;
    }
    if (computing) {
      queueMicrotask(refresh);
    } else {
      revision.update((value) => value + 1);
    }
  };
  inject(DestroyRef).onDestroy(() => {
    active = false;
    releaseChatMediaResourceOwner(refresh);
  });
  return computed(() => {
    revision();
    const settings = options();
    const nextScope = scope();
    computing = true;
    try {
      if (currentScope !== undefined && currentScope !== nextScope) {
        releaseChatMediaResourceOwner(refresh);
      }
      currentScope = nextScope;
      if (active) {
        observeChatMediaResourceSubscriber(settings.mediaOwner, refresh);
      }
      return project({ ...settings, onMediaChange: active ? refresh : undefined });
    } finally {
      computing = false;
    }
  });
}
