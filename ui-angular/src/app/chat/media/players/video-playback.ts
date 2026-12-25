import { DestroyRef, effect, inject, signal, untracked } from "@angular/core";
import type { ChatMediaPlaybackMode } from "@ui/pages/chat/components/chat-media-playback.ts";
import { ChatMediaSourceOwner } from "@ui/pages/chat/components/chat-media-source.ts";
import { storeSignal } from "../../../core/state/store-signal";

export type VideoPlaybackSource = {
  readonly src: string;
  readonly sourceIdentity: string;
  readonly playback: ChatMediaPlaybackMode;
  readonly authToken: string | null;
};

/** The state of one video player. Create it in the injection context of its component. */
export class VideoPlayback {
  /** The first picture can be shown. */
  readonly frameReady = signal(false);

  private readonly owner = new ChatMediaSourceOwner();
  readonly readiness = storeSignal(this.owner, () => this.owner.readiness, { equal: Object.is });
  /** The address that plays. Empty while there is none. */
  readonly readySource = storeSignal(this.owner, () => this.owner.readySource, {
    equal: Object.is,
  });

  private media: HTMLVideoElement | null = null;
  private visible = false;
  private playRequested = false;
  private destroyed = false;

  constructor(
    private readonly host: HTMLElement,
    private readonly source: () => VideoPlaybackSource,
    private readonly autoplay: () => boolean,
  ) {
    let previous: VideoPlaybackSource | undefined;
    effect(() => {
      const next = source();
      const last = previous;
      previous = next;
      if (last) {
        untracked(() => this.sourceChanged(last, next));
      }
    });
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.owner.cancel();
    });
  }

  /** Takes over a new video element. The result gives it back. */
  attach(media: HTMLVideoElement): () => void {
    this.frameReady.set(false);
    this.media = media;
    this.syncSource();
    return () => {
      this.visible = false;
      this.media = null;
      this.owner.reset(media);
    };
  }

  cameNear(): void {
    this.visible = true;
    this.syncSource();
  }

  pause(): void {
    this.media?.pause();
  }

  metadataLoaded(media: HTMLVideoElement): void {
    this.owner.handleLoadedMetadata(media);
  }

  /** The user wants to go on: a renewed address is used from here. */
  resumed(media: HTMLVideoElement): void {
    this.owner.applyPendingSource(media);
  }

  seeking(media: HTMLVideoElement): void {
    if (!this.owner.applyPendingSource(media) && media.error) {
      this.owner.handleError(media);
    }
  }

  ended(media: HTMLVideoElement): void {
    this.owner.handleEnded(media);
  }

  failed(media: HTMLVideoElement): void {
    this.owner.handleError(media);
  }

  private sourceChanged(last: VideoPlaybackSource, next: VideoPlaybackSource): void {
    const { media, owner } = this;
    if (!next.src && media) {
      owner.cancel();
      owner.reset(media);
    }
    if (
      owner.readiness === "unavailable" ||
      last.sourceIdentity !== next.sourceIdentity ||
      last.authToken !== next.authToken
    ) {
      owner.cancel();
      if (media && !media.paused) {
        media.pause();
      }
    }
    owner.queueSync(() => this.syncSource());
  }

  private syncSource(): void {
    const { media, owner } = this;
    const autoplay = untracked(this.autoplay);
    if (this.destroyed || !media || !this.host.isConnected || (!this.visible && !autoplay)) {
      return;
    }
    const { src, sourceIdentity, playback, authToken } = untracked(this.source);
    const pending = owner.sync(media, src, sourceIdentity, playback, authToken);
    if (pending) {
      void pending.then(() => this.startPlayback(media));
    } else {
      this.startPlayback(media);
    }
  }

  private startPlayback(media: HTMLVideoElement): void {
    if (
      this.destroyed ||
      this.media !== media ||
      !media.isConnected ||
      !untracked(this.autoplay) ||
      this.playRequested ||
      this.owner.readiness !== "ready"
    ) {
      return;
    }
    this.playRequested = true;
    // The browser may refuse to play without a click. The controls are there then.
    void media.play().catch(() => undefined);
  }
}
