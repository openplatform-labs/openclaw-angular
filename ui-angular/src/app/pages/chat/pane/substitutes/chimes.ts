import { resolveControlUiPaths } from "@ui/app/browser.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import type { RealtimeTalkStatus } from "@ui/pages/chat/talk/shared.ts";

type Cue = "wake" | "bye" | "follow";
export type TalkChimePreferences = Readonly<Record<Cue, boolean>>;

const CUES: readonly Cue[] = ["wake", "bye", "follow"];

let context: AudioContext | undefined;
const buffers: Partial<Record<Cue, Promise<AudioBuffer | undefined>>> = {};
let playing: AudioBufferSourceNode | undefined;
let playbackGeneration = 0;

/**
 * Substitute for ui/src/pages/chat/talk/chimes.ts, which finds its sounds with a Vite-only URL.
 * Here they are served files. A chime that cannot be loaded or played stays silent, as there.
 */
function talkChimeUrl(cue: Cue): string {
  const [, resourceBasePath] = resolveControlUiPaths(window.location.pathname);
  return `${resourceBasePath}/talk-chimes/chime_${cue}.flac`;
}

export function loadTalkChimes(audio: AudioContext): void {
  cancelTalkChime();
  context = audio;
  for (const cue of CUES) {
    buffers[cue] ??= loadTalkChime(audio, cue).catch(() => {
      delete buffers[cue];
      return undefined;
    });
  }
}

async function loadTalkChime(audio: AudioContext, cue: Cue): Promise<AudioBuffer> {
  const response = await fetch(talkChimeUrl(cue));
  if (!response.ok) {
    throw new Error("Talk chime unavailable");
  }
  return audio.decodeAudioData(await response.arrayBuffer());
}

function cancelTalkChime(): void {
  playbackGeneration += 1;
  const source = playing;
  playing = undefined;
  source?.stop();
}

async function playTalkChime(cue: Cue): Promise<void> {
  cancelTalkChime();
  const generation = playbackGeneration;
  try {
    const buffer = await buffers[cue];
    if (!buffer || context?.state !== "running" || generation !== playbackGeneration) {
      return;
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    listen(
      source,
      "ended",
      () => {
        source.disconnect();
        if (playing === source) {
          playing = undefined;
        }
      },
      { once: true },
    );
    source.start();
    playing = source;
  } catch {
    // The audio device refused the sound; the call goes on without it.
  }
}

/** Decides which cue a voice session plays when its status changes. */
export class TalkChimes {
  #phase: "starting" | "ready" | "ended" = "starting";
  readonly #enabled: TalkChimePreferences;
  readonly #replacement: boolean;
  readonly #play: (cue: Cue) => void;
  readonly #cancel: () => void;

  constructor(
    enabled: TalkChimePreferences,
    replacement: boolean,
    play: (cue: Cue) => void = (cue) => void playTalkChime(cue),
    cancel: () => void = cancelTalkChime,
  ) {
    this.#enabled = enabled;
    this.#replacement = replacement;
    this.#play = play;
    this.#cancel = cancel;
  }

  status(status: RealtimeTalkStatus, echoCancellation: boolean): void {
    if (status === "listening" && this.#phase === "starting") {
      this.#phase = "ready";
      if (this.#enabled.wake && !this.#replacement && echoCancellation) {
        this.#play("wake");
      }
    } else if (status === "error") {
      this.end(false);
    } else if (status === "idle") {
      this.end(true);
    }
  }

  resumedSplitCapture(echoCancellation: boolean): void {
    if (this.#phase === "ready" && this.#enabled.follow && echoCancellation) {
      this.#play("follow");
    }
  }

  end(clean: boolean): void {
    if (this.#phase === "ended") {
      return;
    }
    const ready = this.#phase === "ready";
    this.#phase = "ended";
    if (clean && ready && this.#enabled.bye) {
      this.#play("bye");
    } else {
      this.#cancel();
    }
  }
}
