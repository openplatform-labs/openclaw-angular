import {
  CHAT_AUDIO_WAVEFORM_MAX_BYTES,
  CHAT_AUDIO_WAVEFORM_SAMPLE_RATE,
  computeChatAudioWaveformPeaks,
  shouldFetchChatAudioWaveform,
  type CachedChatAudioBlob,
} from "@ui/pages/chat/components/chat-audio-waveform.ts";
import { buildChatMediaFetchHeaders } from "@ui/pages/chat/components/chat-media-playback.ts";
import { readResponseBytesWithinLimit } from "@ui/pages/chat/components/chat-response-bytes.ts";

const WAVEFORM_FETCH_TIMEOUT_MS = 30_000;
const WAVEFORM_DECODE_DURATION_TOLERANCE = 1.2;

/**
 * Downloads a short audio file and draws its waveform. Undefined when it is too large or cannot be
 * read. The caller owns `blobUrl`.
 */
export async function readAudioWaveformFile(options: {
  source: string;
  authToken: string | null;
  durationSeconds: number;
  controller: AbortController;
}): Promise<CachedChatAudioBlob | undefined> {
  const { source, durationSeconds, controller } = options;
  const headers = buildChatMediaFetchHeaders(options.authToken);
  headers.set("Accept", "audio/*");
  const timeout = setTimeout(
    () => controller.abort(new DOMException("waveform fetch timed out", "TimeoutError")),
    WAVEFORM_FETCH_TIMEOUT_MS,
  );
  let type: string;
  let bytes: ArrayBuffer;
  try {
    const response = await fetch(source, {
      method: "GET",
      headers,
      credentials: "same-origin",
      signal: controller.signal,
    });
    if (!response.ok) {
      return undefined;
    }
    const bounded = await readResponseBytesWithinLimit(response, CHAT_AUDIO_WAVEFORM_MAX_BYTES);
    if (!bounded) {
      return undefined;
    }
    bytes = bounded;
    type = response.headers.get("Content-Type")?.split(";", 1)[0]?.trim() || "audio/mpeg";
  } finally {
    clearTimeout(timeout);
  }
  const blobUrl = URL.createObjectURL(new Blob([bytes], { type }));
  return {
    blobUrl,
    sizeBytes: bytes.byteLength,
    ...(shouldFetchChatAudioWaveform({ sizeBytes: bytes.byteLength, durationSeconds })
      ? await decodeWaveform(bytes, durationSeconds)
      : {}),
  };
}

/** Nothing for a file that the browser cannot decode, or that is longer than the gateway said. */
async function decodeWaveform(
  bytes: ArrayBuffer,
  durationSeconds: number,
): Promise<Pick<CachedChatAudioBlob, "peaks" | "durationSeconds">> {
  let context: AudioContext | null = null;
  try {
    context = new AudioContext({ sampleRate: CHAT_AUDIO_WAVEFORM_SAMPLE_RATE });
    const decoded = await context.decodeAudioData(bytes.slice(0));
    if (
      Number.isFinite(decoded.duration) &&
      decoded.duration <= durationSeconds * WAVEFORM_DECODE_DURATION_TOLERANCE
    ) {
      return { peaks: computeChatAudioWaveformPeaks(decoded), durationSeconds: decoded.duration };
    }
  } catch {
    // The file still plays, without a waveform.
  } finally {
    await context?.close().catch(() => undefined);
  }
  return {};
}
