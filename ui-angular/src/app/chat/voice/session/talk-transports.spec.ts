import type { RealtimeTalkTransportContext } from "@ui/pages/chat/talk/shared.ts";
import { RealtimeTalkInputOwner } from "@ui/pages/chat/talk/capture.ts";
import { createRealtimeTalkTransport } from "@ui/pages/chat/talk/transport.runtime.ts";
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { microphoneFixture } from "../controls/testing/voice-fixture";

const SECRET = "auth_tokens/only-for-this-test";

const logs: unknown[][] = [];

beforeEach(() => {
  logs.length = 0;
  for (const method of ["debug", "error", "info", "log", "warn"] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void logs.push(args));
  }
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia: vi.fn(async () => microphoneFixture()) },
  });
});
afterEach(() => {
  Reflect.deleteProperty(navigator, "mediaDevices");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function context(): Promise<RealtimeTalkTransportContext> {
  const input = new RealtimeTalkInputOwner(() => undefined);
  onTestFinished(() => input.stop());
  await input.open(undefined);
  return {
    input,
    // SAFETY: neither transport asks the gateway before it is connected.
    client: {
      request: vi.fn(),
      addEventListener: () => () => undefined,
    } as unknown as RealtimeTalkTransportContext["client"],
    sessionKey: "main",
    callbacks: {},
  };
}
const logged = () => logs.flat().map(String).join("\n");
const failure = async (start: Promise<unknown>) => {
  const error = await start.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (!(error instanceof Error)) {
    throw new Error("The transport started.");
  }
  return `${error.name} ${error.message} ${error.stack ?? ""} ${String(error.cause ?? "")}`;
};

it("opens Gemini Live Duplex with the package of Google, without the key in an error or a log", async () => {
  const offers: string[] = [];
  const request = vi.fn(async (_url: unknown, init?: RequestInit) => {
    offers.push(typeof init?.body === "string" ? init.body : "");
    return new Response(JSON.stringify({ error: { code: 403, message: `Refused ${SECRET}` } }), {
      status: 403,
      headers: { "content-type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", request);
  class Peer extends EventTarget {
    readonly sctp = null;
    connectionState = "new";
    iceConnectionState = "new";
    iceGatheringState = "complete";
    localDescription: RTCSessionDescriptionInit | null = null;
    addTrack = vi.fn();
    addTransceiver = vi.fn();
    close = vi.fn();
    createDataChannel = () => Object.assign(new EventTarget(), { close: vi.fn(), send: vi.fn() });
    createOffer = async () => ({ type: "offer" as const, sdp: "v=0\r\n" });
    setLocalDescription = async (description: RTCSessionDescriptionInit) => {
      this.localDescription = description;
    };
    setRemoteDescription = async () => undefined;
  }
  vi.stubGlobal("RTCPeerConnection", Peer);
  const session = {
    provider: "google",
    transport: "webrtc",
    protocol: "google-live-interactions-webrtc",
    clientSecret: SECRET,
  } as const;
  await expect(createRealtimeTalkTransport(session, await context()).start()).rejects.toThrow(
    "Gemini Live Duplex did not return a browser interaction ID",
  );
  expect(request).not.toHaveBeenCalled();

  const transport = createRealtimeTalkTransport(
    { ...session, providerSessionId: "interaction-1" },
    await context(),
  );
  const text = await failure(transport.start());
  expect(text).toContain("Gemini Live Duplex could not open the browser media connection");
  expect(text).toContain("HTTP 403");
  expect(text).not.toContain(SECRET);
  // The request was made by @google/genai itself.
  expect(request).toHaveBeenCalled();
  expect(String(request.mock.calls[0]?.[0])).toContain("interaction-1");
  expect(await failure(Promise.resolve(transport.stop()))).not.toContain(SECRET);
  expect(logged()).not.toContain(SECRET);
  expect(document.querySelector("audio")).toBeNull();
});

it("keeps the token in the address of Google Live out of every error and log", async () => {
  const addresses: string[] = [];
  const sockets: Socket[] = [];
  class Socket extends EventTarget {
    static readonly OPEN = 1;
    readyState = 0;
    binaryType = "blob";
    close = vi.fn();
    send = vi.fn();
    constructor(url: string) {
      super();
      addresses.push(url);
      sockets.push(this);
    }
  }
  vi.stubGlobal("WebSocket", Socket);
  vi.stubGlobal(
    "AudioContext",
    class {
      readonly destination = {};
      close = async () => undefined;
    },
  );
  const session = (websocketUrl: string) =>
    ({
      provider: "google",
      transport: "provider-websocket",
      protocol: "google-live-bidi",
      clientSecret: SECRET,
      websocketUrl,
      audio: {
        inputEncoding: "pcm16",
        inputSampleRateHz: 16_000,
        outputEncoding: "pcm16",
        outputSampleRateHz: 24_000,
      },
    }) as const;
  const path = "/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent";
  for (const url of [
    `wss://example.test${path}?access_token=${SECRET}`,
    `ws://generativelanguage.googleapis.com${path}`,
    "not an address",
  ]) {
    const text = await failure(createRealtimeTalkTransport(session(url), await context()).start());
    expect(text).toContain("Google Live WebSocket");
    expect(text).not.toContain(SECRET);
  }
  expect(sockets).toHaveLength(0);

  for (const type of ["error", "close"]) {
    const starting = failure(
      createRealtimeTalkTransport(
        session(`wss://generativelanguage.googleapis.com${path}`),
        await context(),
      ).start(),
    );
    await vi.waitFor(() => expect(sockets.at(-1)?.close).not.toHaveBeenCalled());
    sockets.at(-1)?.dispatchEvent(new Event(type));
    const text = await starting;
    expect(text).toContain("Realtime connection");
    expect(text).not.toContain(SECRET);
    expect(sockets.at(-1)?.close).toHaveBeenCalled();
  }
  expect(addresses).toHaveLength(2);
  expect(new URL(addresses[0] ?? "").searchParams.get("access_token")).toBe(SECRET);
  expect(logged()).not.toContain(SECRET);
});
