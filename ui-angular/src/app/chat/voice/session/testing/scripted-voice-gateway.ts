import type { GatewayBrowserClient, GatewayEventFrame } from "@ui/api/gateway.ts";

/** What the script says after it has heard sound for a while. */
export interface VoiceScript {
  /** Of the user, in the order in which they grow. */
  readonly heard: readonly string[];
  /** Of the assistant, in a Talk only. */
  readonly answer: string;
}

export interface ScriptedVoiceGateway {
  readonly client: GatewayBrowserClient;
  /** The methods that were called, without what was sent. */
  readonly calls: readonly string[];
  /** How many blocks of sound came in. */
  readonly blocks: () => number;
  /** Ends the running session as a provider that breaks does. */
  fail(message: string): void;
}

/** Test support and gallery only: how many blocks of sound a step of the script takes. */
const BLOCKS_PER_STEP = 4;

const base64Bytes = (value: string) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));

/** Silence is 0 in PCM16, and 0xff or 0x7f in μ-law. */
const hasSound = (audio: string, mode: "dictation" | "talk") =>
  base64Bytes(audio).some((byte) =>
    mode === "dictation" ? byte !== 0xff && byte !== 0x7f : byte !== 0,
  );

/**
 * A gateway in the page that hears real sound and answers with a script. It speaks the messages of
 * dictation and of the relay of a Talk, so that everything on this side of the connection is real.
 */
export function scriptedVoiceGateway(script: VoiceScript): ScriptedVoiceGateway {
  const listeners = new Set<(frame: GatewayEventFrame) => void>();
  const calls: string[] = [];
  let session: { id: string; mode: "dictation" | "talk"; loud: number; step: number } | undefined;
  let sessions = 0;
  let blocks = 0;

  const emit = (payload: Record<string, unknown>) => {
    if (!session) {
      return;
    }
    const id = session.mode === "talk" ? "relaySessionId" : "transcriptionSessionId";
    const frame: GatewayEventFrame = {
      type: "event",
      event: "talk.event",
      payload: { [id]: session.id, ...payload },
    };
    for (const listener of listeners) {
      listener(frame);
    }
  };
  const open = (mode: "dictation" | "talk") => {
    sessions += 1;
    session = { id: `${mode}-${sessions}`, mode, loud: 0, step: 0 };
    return session.id;
  };
  const hear = (audio: unknown) => {
    blocks += 1;
    if (!session || typeof audio !== "string" || !hasSound(audio, session.mode)) {
      return;
    }
    session.loud += 1;
    if (session.loud % BLOCKS_PER_STEP !== 0) {
      return;
    }
    const text = script.heard[session.step];
    session.step += 1;
    if (text === undefined) {
      if (session.mode === "talk" && session.step === script.heard.length + 1) {
        emit({ type: "transcript", role: "assistant", text: script.answer, final: true });
      }
      return;
    }
    const final = session.step === script.heard.length;
    if (session.mode === "talk") {
      emit({ type: "transcript", role: "user", text, final, textMode: "snapshot" });
    } else {
      emit(final ? { type: "transcript", text, final } : { type: "partial", text });
    }
  };

  const respond = (method: string, params: unknown): unknown => {
    switch (method) {
      case "talk.catalog":
        return {
          realtime: {
            ready: true,
            activeProvider: "scripted",
            providers: [{ id: "scripted", label: "Scripted", configured: true }],
          },
          transcription: { ready: true, activeProvider: "scripted", providers: [] },
          speech: { providers: [] },
        };
      case "talk.config":
        return { config: {} };
      case "talk.client.create": {
        const relaySessionId = open("talk");
        setTimeout(() => emit({ type: "ready", talkEvent: { type: "session.ready" } }), 50);
        return {
          provider: "scripted",
          transport: "gateway-relay",
          relaySessionId,
          audio: {
            inputEncoding: "pcm16",
            inputSampleRateHz: 24_000,
            outputEncoding: "pcm16",
            outputSampleRateHz: 24_000,
          },
        };
      }
      case "talk.session.create": {
        const sessionId = open("dictation");
        return {
          sessionId,
          transcriptionSessionId: sessionId,
          audio: { inputEncoding: "g711_ulaw", inputSampleRateHz: 8_000 },
        };
      }
      case "talk.session.appendAudio":
        hear(params && typeof params === "object" && Reflect.get(params, "audioBase64"));
        return { ok: true };
      case "talk.session.close":
        emit({ type: "close", reason: "completed" });
        session = undefined;
        return { ok: true };
      default:
        throw new Error(`The script does not answer ${method}.`);
    }
  };

  const client = {
    connected: true,
    connectionGeneration: 1,
    auth: { role: "operator", scopes: ["operator.admin"] },
    request: async (method: string, params?: unknown) => {
      calls.push(method);
      return respond(method, params);
    },
    addEventListener: (listener: (frame: GatewayEventFrame) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    forceReconnect: () => undefined,
  };
  return {
    // SAFETY: dictation and Talk use only these members of a connection.
    client: client as unknown as GatewayBrowserClient,
    calls,
    blocks: () => blocks,
    fail(message) {
      emit({ type: "error", message });
      emit({ type: "close", reason: "error" });
      session = undefined;
    },
  };
}
