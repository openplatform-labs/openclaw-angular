import { resolveSafeExternalUrl } from "@ui/lib/open-external-url.ts";
import type { ChatPageHost } from "@ui/pages/chat/chat-state-host.ts";
import { safeMediaAttachmentHref } from "@ui/pages/chat/components/chat-attachment-href.ts";

type LightboxHost = Pick<ChatPageHost, "imageLightbox" | "imageLightboxRequestVersion">;

export type PaneLightboxHandlers = Pick<
  ChatPageHost,
  "beginImageOpen" | "handleOpenImage" | "handleCloseImage"
>;

/** Closes the lightbox and drops every opening that is still loading. Returns the new version. */
export function invalidateImageLightbox(host: LightboxHost): number {
  host.imageLightboxRequestVersion += 1;
  const item = host.imageLightbox;
  host.imageLightbox = null;
  item?.release?.();
  return host.imageLightboxRequestVersion;
}

/** An item that is not shown, because it is late or its address is unsafe, is released. */
export function createPaneLightboxHandlers(host: LightboxHost): PaneLightboxHandlers {
  return {
    beginImageOpen: () => invalidateImageLightbox(host),
    handleOpenImage: (item, requestVersion) => {
      const version = requestVersion ?? invalidateImageLightbox(host);
      if (version !== host.imageLightboxRequestVersion) {
        item.release?.();
        return;
      }
      const resolve = (src: string) =>
        item.kind === "video"
          ? safeMediaAttachmentHref(src, "video")
          : resolveSafeExternalUrl(src, window.location.href, { allowDataImage: true });
      const src = resolve(item.src);
      const originalSrc = item.originalSrc ? resolve(item.originalSrc) : undefined;
      if (!src || (item.originalSrc && !originalSrc)) {
        item.release?.();
        return;
      }
      host.imageLightbox = { ...item, src, ...(originalSrc ? { originalSrc } : {}) };
    },
    handleCloseImage: () => {
      invalidateImageLightbox(host);
    },
  };
}
