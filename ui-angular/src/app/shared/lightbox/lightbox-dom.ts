/** Not over the controls of the player, and not while a video fills the screen. */
export function canSwipeVideo(video: HTMLVideoElement | undefined, event: PointerEvent): boolean {
  if (!video || document.fullscreenElement) {
    return false;
  }
  if (!event.composedPath().includes(video)) {
    return true;
  }
  const bounds = video.getBoundingClientRect();
  return event.clientY < bounds.bottom - Math.min(80, bounds.height / 2);
}

/** Escape leaves the full screen first. Returns whether the event was used for that. */
export function exitVideoFullscreen(video: HTMLVideoElement | undefined, event: Event): boolean {
  if (!video?.matches(":fullscreen")) {
    return false;
  }
  event.preventDefault();
  event.stopPropagation();
  void video.ownerDocument.exitFullscreen().catch(() => undefined);
  return true;
}

/** The viewer is a ring for Tab. The native controls of a video keep their own stops. */
export function trapTab(event: KeyboardEvent, viewer: HTMLElement): void {
  if (event.key !== "Tab") {
    return;
  }
  const stops = [
    ...viewer.querySelectorAll<HTMLElement>("button:not(:disabled), a, video, [tabindex]"),
  ].filter((element) => element.tabIndex >= 0);
  const [first, last] = [stops[0], stops.at(-1)];
  const [source] = event.composedPath();
  const target = event.shiftKey ? source === first && last : source === last && first;
  if (target) {
    event.preventDefault();
    target.focus();
  }
}

/** The size of the original, so that a preview of fewer pixels takes the same place. */
export function imageWidth(image: { width?: number; height?: number } | undefined): string | null {
  const { width = 0, height = 0 } = image ?? {};
  return Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0
    ? `min(${width}px, 100cqw, calc(100cqh * ${width / height}))`
    : null;
}
