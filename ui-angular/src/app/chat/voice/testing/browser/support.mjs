// Support for voice.mjs: microphones, cameras and a provider inside the page, and a gateway with a
// script. Everything that the app opens is recorded, so that a check can see what it closes.
import assert from "node:assert/strict";

export const OFFER_URL = "https://api.openai.com/v1/realtime/calls";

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

/** Runs in the page before the app. */
export function installMedia(offerUrl) {
  const media = { tracks: [], contexts: [], peers: [], requests: [], hold: false, held: [] };
  Object.defineProperty(window, "media", { value: media });
  const NativeContext = window.AudioContext;
  window.AudioContext = class extends NativeContext {
    constructor(...options) {
      super(...options);
      media.contexts.push(this);
    }
  };
  const record = (track, label, deviceId) => {
    Object.defineProperty(track, "label", { value: label });
    const settings = track.getSettings.bind(track);
    track.getSettings = () => ({ ...settings(), deviceId });
    media.tracks.push(track);
    return track;
  };
  const devices = {
    audioinput: [{ deviceId: "studio", label: "Studio microphone" }],
    videoinput: [
      { deviceId: "front", label: "Front camera" },
      { deviceId: "back", label: "Back camera" },
    ],
  };
  const listen = () => {
    const context = new NativeContext();
    const tone = context.createOscillator();
    const loudness = context.createGain();
    loudness.gain.value = 0.4;
    const target = context.createMediaStreamDestination();
    tone.connect(loudness).connect(target);
    tone.start();
    const [track] = target.stream.getAudioTracks();
    record(track, "Studio microphone", "studio");
    return target.stream;
  };
  const look = (wanted) => {
    const { deviceId, label } =
      devices.videoinput.find((device) => device.deviceId === wanted) ?? devices.videoinput[0];
    const canvas = Object.assign(document.createElement("canvas"), { width: 320, height: 240 });
    const context = canvas.getContext("2d");
    let step = 0;
    const paint = () => {
      context.fillStyle = `hsl(${(step += 7)} 60% 45%)`;
      context.fillRect(0, 0, 320, 240);
    };
    paint();
    const timer = setInterval(paint, 50);
    const stream = canvas.captureStream(20);
    const [track] = stream.getVideoTracks();
    const stop = track.stop.bind(track);
    track.stop = () => {
      clearInterval(timer);
      stop();
    };
    record(track, label, deviceId);
    return stream;
  };
  const open = async (constraints) => {
    media.requests.push(constraints);
    if (media.hold) await new Promise((resolve) => media.held.push(resolve));
    if (media.refuse) throw new DOMException("refused", media.refuse);
    return constraints.video ? look(constraints.video.deviceId?.exact) : listen();
  };
  Object.assign(navigator.mediaDevices, {
    getUserMedia: open,
    enumerateDevices: async () =>
      Object.entries(devices).flatMap(([kind, all]) =>
        all.map((device) => ({ ...device, kind, groupId: "" })),
      ),
  });

  // A provider that answers inside the page, as installMicrophoneLossWebRtcFixture of ui/src does.
  const NativePeer = window.RTCPeerConnection;
  let provider;
  window.RTCPeerConnection = class extends NativePeer {
    constructor(...options) {
      super(...options);
      media.peers.push(this);
    }
    close() {
      provider?.close();
      super.close();
    }
  };
  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (target, init) => {
    if (String(target?.url ?? target) !== offerUrl) return nativeFetch(target, init);
    provider = new NativePeer();
    provider.addEventListener("datachannel", ({ channel }) => (media.channel = channel));
    await provider.setRemoteDescription({ type: "offer", sdp: init.body });
    await provider.setLocalDescription(await provider.createAnswer());
    while (provider.iceGatheringState !== "complete")
      await new Promise((resolve) => setTimeout(resolve, 20));
    return new Response(provider.localDescription.sdp);
  };
}

/** What is still open of everything that the app has opened. */
export const openMedia = (page) =>
  page.evaluate(() => ({
    tracks: window.media.tracks.filter(({ readyState }) => readyState === "live").length,
    contexts: window.media.contexts.filter(({ state }) => state !== "closed").length,
    peers: window.media.peers.filter(({ connectionState }) => connectionState !== "closed").length,
    sounds: document.querySelectorAll("audio").length,
  }));

const audio = (rate, encoding) => ({
  inputEncoding: encoding,
  inputSampleRateHz: rate,
  outputEncoding: encoding,
  outputSampleRateHz: rate,
});

/** The provider "relay" hears through the gateway, "webrtc" is reached by the browser itself. */
export function scriptVoice(gateway, provider = "relay") {
  let id = 0;
  const words = ["Please write", "Please write the release notes."];
  let blocks = 0;
  const emit = (payload) => gateway.emit("talk.event", payload);
  const later = (task) => setTimeout(task, 50);
  gateway.answer("talk.catalog", {
    result: {
      modes: ["realtime"],
      transports: ["gateway-relay", "webrtc"],
      brains: ["agent-consult"],
      realtime: {
        ready: true,
        activeProvider: "scripted",
        providers: [
          { id: "scripted", label: "Scripted", configured: true, supportsVideoFrames: true },
        ],
      },
      transcription: {
        ready: true,
        activeProvider: "scripted",
        providers: [{ id: "scripted", label: "Scripted", configured: true }],
      },
      speech: { providers: [] },
    },
  });
  gateway.answer("talk.config", { result: { config: {} } });
  gateway.answer("talk.client.create", () => {
    id += 1;
    if (provider === "webrtc") {
      return {
        result: {
          provider: "scripted",
          transport: "webrtc",
          voiceSessionId: `voice-${id}`,
          clientSecret: "synthetic-client-secret",
          offerUrl: OFFER_URL,
        },
      };
    }
    const relaySessionId = `voice-${id}`;
    later(() => emit({ relaySessionId, type: "ready", talkEvent: { type: "session.ready" } }));
    return {
      result: {
        provider: "scripted",
        transport: "gateway-relay",
        relaySessionId,
        audio: audio(24_000, "pcm16"),
      },
    };
  });
  gateway.answer("talk.session.create", () => {
    id += 1;
    blocks = 0;
    const sessionId = `dictation-${id}`;
    return {
      result: {
        sessionId,
        transcriptionSessionId: sessionId,
        audio: { inputEncoding: "g711_ulaw", inputSampleRateHz: 8_000 },
      },
    };
  });
  gateway.answer("talk.session.appendAudio", ({ sessionId }) => {
    blocks += 1;
    if (sessionId.startsWith("dictation") && blocks % 2 === 0) {
      const text = words[blocks / 2 - 1];
      const final = blocks / 2 === words.length;
      if (text)
        emit({
          transcriptionSessionId: sessionId,
          type: final ? "transcript" : "partial",
          text,
          final,
        });
    }
    return { result: { ok: true } };
  });
  gateway.answer("talk.session.close", ({ sessionId }) => {
    emit({ transcriptionSessionId: sessionId, type: "close", reason: "completed" });
    return { result: { ok: true } };
  });
  gateway.answer("talk.client.close", { result: { ok: true } });
  gateway.answer("talk.client.transcript", { result: { ok: true } });
  return { emit, session: () => `voice-${id}` };
}

export const requestsOf = (gateway, method) =>
  gateway.requests.filter((request) => request.method === method).map(({ params }) => params);
