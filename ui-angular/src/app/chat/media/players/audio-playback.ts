import {
  afterNextRender,
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  signal,
  untracked,
} from "@angular/core";
import {
  canResumeChatAudioPlayback,
  claimChatAudioPlayback,
  releaseChatAudioPlayback,
} from "@ui/pages/chat/components/chat-audio-coordinator.ts";
import {
  cacheAndRetainChatAudioBlob,
  retainCachedChatAudioBlob,
  shouldFetchChatAudioWaveform,
  type CachedChatAudioBlob,
} from "@ui/pages/chat/components/chat-audio-waveform.ts";
import type { ChatMediaPlaybackMode } from "@ui/pages/chat/components/chat-media-playback.ts";
import { ChatMediaSourceOwner } from "@ui/pages/chat/components/chat-media-source.ts";
import { storeSignal } from "../../../core/state/store-signal";
import { readAudioWaveformFile } from "./audio-waveform-file";

const SEEK_STEP_SECONDS = 5;

export type AudioPlaybackSource = {
  readonly src: string;
  readonly sourceIdentity: string;
  readonly playback: ChatMediaPlaybackMode;
  readonly authToken: string | null;
  readonly sizeBytes: number | undefined;
  readonly serverDurationMs: number | undefined;
};

/** The state of one audio player. Create it in the injection context of its component. */
export class AudioPlayback {
  readonly currentTime = signal(0);
  readonly playing = signal(false);
  readonly muted = signal(false);
  readonly peaks = signal<readonly number[] | null>(null);
  private readonly mediaDuration = signal(0);
  private readonly bufferedShare = signal(0);

  private readonly owner = new ChatMediaSourceOwner();
  readonly readiness = storeSignal(this.owner, () => this.owner.readiness, { equal: Object.is });

  readonly duration = computed(() => {
    const server = this.source().serverDurationMs;
    return (
      this.mediaDuration() ||
      (server !== undefined && Number.isFinite(server) ? Math.max(0, server / 1000) : 0)
    );
  });
  readonly progress = computed(() =>
    this.duration() > 0 ? Math.min(1, this.currentTime() / this.duration()) : 0,
  );
  readonly buffered = computed(() => Math.max(this.progress(), this.bufferedShare()));

  private media: HTMLAudioElement | null = null;
  private releaseBlob: (() => void) | undefined;
  private waveformRequest: AbortController | null = null;
  private waveformAttempted = false;
  private waveformRequested = false;
  private destroyed = false;

  constructor(
    private readonly host: HTMLElement,
    private readonly source: () => AudioPlaybackSource,
    private readonly recording: () => boolean,
  ) {
    let previous: AudioPlaybackSource | undefined;
    effect(() => {
      const next = source();
      const last = previous;
      previous = next;
      if (last) {
        untracked(() => this.sourceChanged(last, next));
      }
    });
    const stopFocusRecovery = this.recoverFocus(inject(Injector));
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      stopFocusRecovery();
      this.owner.cancel();
    });
  }

  /** Takes over a new audio element. The result gives it back. */
  attach(media: HTMLAudioElement): () => void {
    this.media = media;
    this.syncSource();
    return () => {
      this.forgetWaveform();
      this.media = null;
      releaseChatAudioPlayback(media);
      this.owner.reset(media);
    };
  }

  toggle(): void {
    const media = this.media;
    if (!media || this.owner.readiness !== "ready") {
      return;
    }
    if (!media.paused || (this.owner.willResumePlayback && untracked(this.playing))) {
      this.owner.cancelPendingResume();
      media.pause();
      this.playing.set(false);
      return;
    }
    this.adoptPreparedAudio(media);
    claimChatAudioPlayback(media, this.superseded);
    const requested = this.cacheKey();
    media.play().then(
      () => {
        if (this.active && this.media === media && requested === this.cacheKey()) {
          this.requestWaveform();
        }
      },
      (error: unknown) => {
        // A new address aborts the earlier play request, while the renewed seek resumes playback.
        if (
          error instanceof DOMException &&
          error.name === "AbortError" &&
          this.owner.willResumePlayback
        ) {
          return;
        }
        releaseChatAudioPlayback(media);
        this.playing.set(false);
      },
    );
  }

  seekTo(time: number): void {
    const media = this.media;
    if (!media) {
      return;
    }
    const duration = Number.isFinite(media.duration)
      ? media.duration
      : untracked(this.mediaDuration);
    if (this.owner.seek(media, Math.min(time, duration || time))) {
      this.currentTime.set(this.owner.playbackTime(media));
    }
  }

  step(direction: 1 | -1): void {
    if (this.media) {
      this.seekTo(this.owner.playbackTime(this.media) + direction * SEEK_STEP_SECONDS);
    }
  }

  toggleMuted(): void {
    const muted = !(this.media?.muted ?? untracked(this.muted));
    if (this.media) {
      this.media.muted = muted;
    }
    this.muted.set(muted);
  }

  metadataLoaded(media: HTMLAudioElement): void {
    this.owner.handleLoadedMetadata(media, () => canResumeChatAudioPlayback(media));
    this.durationChanged(media);
    this.currentTime.set(media.currentTime);
    if (this.recording() && !this.waveformAttempted && !this.releaseBlob) {
      this.requestWaveform();
    }
    this.progressed(media);
  }

  durationChanged(media: HTMLAudioElement): void {
    this.mediaDuration.set(Number.isFinite(media.duration) ? media.duration : 0);
  }

  timeUpdated(media: HTMLAudioElement): void {
    this.currentTime.set(this.owner.playbackTime(media));
    this.progressed(media);
  }

  progressed(media: HTMLAudioElement): void {
    const duration = untracked(this.mediaDuration);
    const { buffered } = media;
    this.bufferedShare.set(
      duration && buffered.length ? Math.min(1, buffered.end(buffered.length - 1) / duration) : 0,
    );
  }

  started(media: HTMLAudioElement): void {
    claimChatAudioPlayback(media, this.superseded);
    this.playing.set(true);
  }

  ended(media: HTMLAudioElement): void {
    releaseChatAudioPlayback(media);
    this.owner.handleEnded(media);
    this.playing.set(false);
  }

  failed(media: HTMLAudioElement): void {
    if (!this.owner.handleError(media)) {
      releaseChatAudioPlayback(media);
      this.playing.set(false);
    }
  }

  private get active(): boolean {
    return !this.destroyed && this.host.isConnected;
  }

  /** Another player started. */
  private readonly superseded = (): void => {
    this.owner.cancelPendingResume();
    this.playing.set(false);
  };

  private sourceChanged(last: AudioPlaybackSource, next: AudioPlaybackSource): void {
    const identityChanged =
      last.sourceIdentity !== next.sourceIdentity || last.authToken !== next.authToken;
    const fileChanged = identityChanged || last.playback !== next.playback;
    if (fileChanged || last.src !== next.src) {
      if (this.owner.readiness === "unavailable") {
        this.dropBlob();
        this.owner.cancel();
      }
      if (identityChanged) {
        this.owner.cancel();
      }
      if (fileChanged) {
        this.forgetWaveform();
        this.peaks.set(null);
        this.currentTime.set(0);
        this.mediaDuration.set(0);
        this.bufferedShare.set(0);
        if (this.media && !this.media.paused) {
          this.media.pause();
          releaseChatAudioPlayback(this.media);
        }
      }
    }
    this.owner.queueSync(() => this.syncSource());
  }

  private syncSource(): void {
    const media = this.media;
    // A downloaded file stays in use when only its ticket is renewed.
    if (!media || !this.active || this.releaseBlob) {
      return;
    }
    const { src, sourceIdentity, playback, authToken } = untracked(this.source);
    const pending = this.owner.sync(media, src, sourceIdentity, playback, authToken);
    const synced = () => {
      if (this.active && this.waveformRequested) {
        this.requestWaveform();
      }
    };
    if (pending) {
      void pending.then(synced);
    } else {
      synced();
    }
  }

  private cacheKey(): string {
    const { src, sourceIdentity, playback, authToken } = untracked(this.source);
    return [sourceIdentity.trim(), playback, src.trim(), authToken?.trim() ?? ""].join("\0");
  }

  private dropBlob(): void {
    this.releaseBlob?.();
    this.releaseBlob = undefined;
  }

  private forgetWaveform(): void {
    this.waveformRequest?.abort();
    this.waveformRequest = null;
    this.waveformAttempted = false;
    this.waveformRequested = false;
    this.dropBlob();
  }

  private adoptPreparedAudio(media: HTMLAudioElement): void {
    if (!this.releaseBlob) {
      const cacheKey = this.cacheKey();
      const cached = retainCachedChatAudioBlob(cacheKey);
      if (cached) {
        this.applyPreparedAudio(cacheKey, cached);
      }
    }
    this.owner.resumeBufferedAudio(media, Boolean(this.releaseBlob));
  }

  private applyPreparedAudio(
    cacheKey: string,
    prepared: { value: CachedChatAudioBlob; release: () => void },
  ): void {
    const media = this.media;
    if (!media || cacheKey !== this.cacheKey()) {
      prepared.release();
      return;
    }
    this.dropBlob();
    this.releaseBlob = prepared.release;
    const { peaks, durationSeconds, blobUrl } = prepared.value;
    this.peaks.set(peaks?.length ? peaks : null);
    if (durationSeconds !== undefined) {
      this.mediaDuration.set(durationSeconds);
    }
    this.owner.updateSource(media, blobUrl, untracked(this.source).sourceIdentity);
  }

  private requestWaveform(): void {
    this.waveformRequested = true;
    // Without a waveform the player keeps its plain slider.
    void this.prepareWaveform().catch(() => undefined);
  }

  private async prepareWaveform(): Promise<void> {
    const media = this.media;
    const source = this.owner.readySource;
    if (!media || !source || this.releaseBlob || this.waveformAttempted) {
      return;
    }
    const cacheKey = this.cacheKey();
    const cached = retainCachedChatAudioBlob(cacheKey);
    if (cached) {
      this.applyPreparedAudio(cacheKey, cached);
      return;
    }
    const { serverDurationMs, sizeBytes, authToken } = untracked(this.source);
    const durationSeconds =
      serverDurationMs !== undefined
        ? serverDurationMs / 1_000
        : untracked(this.recording) && Number.isFinite(media.duration) && media.duration > 0
          ? media.duration
          : undefined;
    if (
      durationSeconds === undefined ||
      !shouldFetchChatAudioWaveform({ sizeBytes, durationSeconds }) ||
      !globalThis.AudioContext
    ) {
      return;
    }
    this.waveformAttempted = true;
    const controller = new AbortController();
    this.waveformRequest = controller;
    let file: CachedChatAudioBlob | undefined;
    try {
      file = await readAudioWaveformFile({ source, authToken, durationSeconds, controller });
    } finally {
      if (this.waveformRequest === controller) {
        this.waveformRequest = null;
      }
    }
    if (!file) {
      return;
    }
    if (!this.active || cacheKey !== this.cacheKey()) {
      URL.revokeObjectURL(file.blobUrl);
      return;
    }
    const retained = cacheAndRetainChatAudioBlob(cacheKey, file);
    if (retained) {
      this.applyPreparedAudio(cacheKey, retained);
    }
  }

  /** The controls go away when the file cannot be played: the download gets their focus. */
  private recoverFocus(injector: Injector): () => void {
    return this.owner.subscribe(() => {
      const { host, owner } = this;
      const focused = host.ownerDocument.activeElement;
      if (owner.readiness !== "unavailable" || !host.contains(focused)) {
        return;
      }
      afterNextRender(
        () => {
          const { activeElement, body } = host.ownerDocument;
          if (
            host.isConnected &&
            owner.readiness === "unavailable" &&
            (activeElement === focused || activeElement === body)
          ) {
            host
              .querySelector<HTMLAnchorElement>("a[download]")
              ?.focus({ preventScroll: true });
          }
        },
        { injector },
      );
    });
  }
}
