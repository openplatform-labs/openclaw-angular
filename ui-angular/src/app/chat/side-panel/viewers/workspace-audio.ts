import { computed, effect, signal, type Signal } from "@angular/core";
import { ARTIFACT_DOWNLOAD_TTL_MS } from "@openclaw/gateway-protocol/artifact-download";
import { sleepWithAbort } from "@openclaw/retry";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import { safeMediaAttachmentHref } from "@ui/pages/chat/components/chat-attachment-href.ts";
import {
  ASSISTANT_ATTACHMENT_MEDIA_TICKET_REFRESH_SKEW_MS,
  ASSISTANT_ATTACHMENT_UNAVAILABLE_RETRY_MS,
} from "@ui/pages/chat/components/chat-message-attachment-availability.ts";
import type { FilePreviewSource } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";

export type WorkspaceAudio =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly url: string }
  | { readonly status: "unavailable" }
  | { readonly status: "failed"; readonly error: unknown };

/**
 * Publishes a playable address of a workspace file and renews it before it expires. Once there is
 * an address, a failed renewal only retries: a player must not lose its buffer or its position.
 */
async function keepAudioUrl(
  file: FilePreviewSource,
  signal: AbortSignal,
  publish: (audio: WorkspaceAudio) => void,
): Promise<void> {
  let hasUrl = false;
  let retryDelay = ASSISTANT_ATTACHMENT_UNAVAILABLE_RETRY_MS;
  while (!signal.aborted) {
    // Elapsed time, because the clock of this computer can differ from the Gateway's.
    const requestedAt = performance.now();
    let retryAfterMs = 0;
    let url: string | undefined;
    try {
      const grant = await file.download(signal);
      url = grant && "url" in grant ? safeMediaAttachmentHref(grant.url) : undefined;
    } catch (error) {
      if (!hasUrl) {
        throw error;
      }
      if (error instanceof GatewayRequestError) {
        if (!error.retryable) {
          return;
        }
        retryAfterMs = error.retryAfterMs ?? 0;
      }
    }
    if (signal.aborted) {
      return;
    }
    const remainingMs = ARTIFACT_DOWNLOAD_TTL_MS - (performance.now() - requestedAt);
    if (url && remainingMs > 0) {
      hasUrl = true;
      retryDelay = ASSISTANT_ATTACHMENT_UNAVAILABLE_RETRY_MS;
      publish({ status: "ready", url });
      await sleepWithAbort(
        Math.max(remainingMs / 2, remainingMs - ASSISTANT_ATTACHMENT_MEDIA_TICKET_REFRESH_SKEW_MS),
        signal,
      );
    } else if (hasUrl) {
      await sleepWithAbort(Math.max(retryDelay, retryAfterMs), signal);
      retryDelay = Math.min(retryDelay * 2, ASSISTANT_ATTACHMENT_MEDIA_TICKET_REFRESH_SKEW_MS);
    } else {
      publish({ status: "unavailable" });
      return;
    }
  }
}

/** The address of the audio file, or null while `file` is null. */
export function createWorkspaceAudio(
  file: () => FilePreviewSource | null,
  options?: AdapterOptions,
): Signal<WorkspaceAudio | null> {
  const injector = adapterInjector(createWorkspaceAudio, options);
  const current = computed(file);
  const held = signal<{ file: FilePreviewSource; audio: WorkspaceAudio } | null>(null);
  effect(
    (onCleanup) => {
      const target = current();
      if (!target) {
        return;
      }
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      const publish = (audio: WorkspaceAudio) => {
        if (!controller.signal.aborted) {
          held.set({ file: target, audio });
        }
      };
      void keepAudioUrl(target, controller.signal, publish).catch((error: unknown) =>
        publish({ status: "failed", error }),
      );
    },
    { injector },
  );
  return computed(() => {
    const target = current();
    const shown = held();
    return target && (shown?.file === target ? shown.audio : { status: "loading" });
  });
}
