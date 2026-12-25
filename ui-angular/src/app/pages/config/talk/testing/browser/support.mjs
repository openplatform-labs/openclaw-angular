// The gateway of talk.mjs: a configuration that is stored, a catalog and wake words.
import assert from "node:assert/strict";

/** Waits until `read` gives a value for which `test` holds. */
export async function until(what, read, test = Boolean, limit = 8000) {
  const end = Date.now() + limit;
  let value;
  do {
    value = await read();
    if (test(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 40));
  } while (Date.now() < end);
  assert.fail(`${what}: ${JSON.stringify(value)?.slice(0, 400)}`);
}

export const refused = (message) => ({ error: { code: "UNAVAILABLE", message } });

export const configOf = (mode) => ({
  talk: {
    realtime: { mode, provider: "openai", model: "saved-live-model", speakerVoice: "marin" },
    provider: "elevenlabs",
    providers: { elevenlabs: { voiceId: "saved-speech-voice" } },
    transcription: { provider: "deepgram" },
    silenceTimeoutMs: 1700,
  },
});

const text = { type: "string" };
const group = (title, properties) => ({ type: "object", title, properties });
const schema = group("", {
  talk: group("Talk", {
    realtime: group("", {
      mode: { type: "string", enum: ["realtime", "stt-tts", "transcription"] },
      provider: text,
      model: text,
      speakerVoice: text,
    }),
    provider: text,
    providers: { type: "object", additionalProperties: { type: "object" } },
    transcription: group("", { provider: text }),
    silenceTimeoutMs: { type: "integer", minimum: 1 },
  }),
});

export const catalog = {
  modes: ["realtime", "stt-tts", "transcription"],
  transports: ["gateway-relay"],
  brains: ["agent-consult"],
  realtime: {
    ready: true,
    activeProvider: "openai",
    providers: [
      {
        id: "openai",
        label: "OpenAI",
        configured: true,
        models: ["default-live-model", "saved-live-model"],
        defaultModel: "default-live-model",
        voices: ["marin"],
        transports: ["gateway-relay"],
        authRoute: "chatgpt-sign-in",
      },
    ],
  },
  transcription: {
    ready: true,
    activeProvider: "deepgram",
    source: "talk",
    providers: [{ id: "deepgram", label: "Deepgram", configured: true }],
  },
  speech: {
    ready: true,
    activeProvider: "elevenlabs",
    providers: [{ id: "elevenlabs", label: "ElevenLabs", configured: true }],
  },
};

/** Holds `config.set` until the check lets it end. */
export function createConfig(gateway, mode) {
  let stored = configOf(mode);
  let revision = 1;
  const waiting = [];
  const snapshot = () => ({
    path: "/home/user/.openclaw/openclaw.json",
    exists: true,
    raw: JSON.stringify(stored),
    config: stored,
    valid: true,
    hash: `talk-${revision}`,
    configRevisionHash: `talk-${revision}`,
    issues: [],
    readAccess: "available",
  });
  gateway.answer("config.get", () => ({ result: snapshot() }));
  gateway.answer("config.schema", {
    result: { version: "1", generatedAt: "2026-12-25T00:00:00.000Z", uiHints: {}, schema },
  });
  gateway.answer("talk.catalog", { result: catalog });
  gateway.answer("models.authStatus", { result: { ts: 1, providers: [] } });
  gateway.answer("voicewake.get", { result: { triggers: ["openclaw"] } });
  gateway.answer(
    "config.set",
    ({ raw }) => new Promise((resolve) => waiting.push({ config: JSON.parse(raw), resolve })),
  );
  const next = async () => {
    await until("a change of the configuration", () => waiting.length);
    return waiting.shift();
  };
  return {
    sent: () => gateway.requests.filter(({ method }) => method === "config.set").length,
    /** The changed configuration, and what stores or refuses it. */
    async change() {
      const { config, resolve } = await next();
      return {
        config,
        store() {
          stored = config;
          revision += 1;
          resolve({ result: { ok: true, ...snapshot() } });
        },
        refuse: (message) => resolve(refused(message)),
      };
    },
  };
}
