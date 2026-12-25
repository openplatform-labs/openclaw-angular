import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { TtsSpeakResult } from "@openclaw/gateway-protocol";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { GatewaySpeechPlayback } from "@ui/lib/speech-playback.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  createGatewayFixture,
  gatewayClient,
  gatewayHello,
  type RequestHandler,
} from "../../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { eventually } from "../previews/testing/preview-page";
import { ReadAloud } from "./read-aloud";
import { mountView } from "./testing/player-page";

const speech: TtsSpeakResult = {
  audioBase64: "UklGRg==",
  mimeType: "audio/wav",
  provider: "openai",
};
const text = "Local voice is working.";
const audio: HTMLAudioElement[] = [];
const play = vi.fn<HTMLAudioElement["play"]>();
const pause = vi.fn();
const revoke = vi.fn();
const createUrl = vi.fn<(blob: Blob | MediaSource) => string>(() => "blob:synthetic-speech");
const request = vi.fn<RequestHandler>();
const ensureDisplayLoaded = vi.fn<(options: { background: boolean }) => Promise<void>>();
let pending: PromiseWithResolvers<TtsSpeakResult>;
let gateway: ReturnType<typeof createGatewayFixture>;
let config: { state: Record<string, unknown>; publish(state: Record<string, unknown>): void };
const navigate = vi.fn();

beforeEach(() => {
  pending = Promise.withResolvers();
  request.mockReset().mockImplementation(() => pending.promise);
  play.mockReset().mockResolvedValue(undefined);
  ensureDisplayLoaded.mockReset().mockResolvedValue(undefined);
  [pause, revoke, createUrl, navigate].forEach((mock) => mock.mockClear());
  audio.length = 0;
  vi.stubGlobal("Audio", function (src: string) {
    const element = document.createElement("audio");
    Object.defineProperty(element, "src", { value: src, writable: true });
    element.play = play;
    element.pause = pause;
    element.load = () => undefined;
    audio.push(element);
    return element;
  });
  vi.spyOn(URL, "createObjectURL").mockImplementation(createUrl);
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(revoke);

  gateway = createGatewayFixture({
    client: gatewayClient(request),
    hello: gatewayHello(["tts.speak"]),
  });
  const listeners = new Set<(state: unknown) => void>();
  config = {
    state: { configSnapshot: { runtimeConfig: { tts: { provider: "openai" } } } },
    publish(state) {
      config.state = state;
      listeners.forEach((listener) => listener(state));
    },
  };
  // SAFETY: reading aloud uses nothing else.
  const context = {
    gateway: gateway.gateway,
    navigate,
    settingsAgentSelection: { set: vi.fn() },
    runtimeConfig: {
      get state() {
        return config.state;
      },
      ensureDisplayLoaded,
      subscribe(listener: (state: unknown) => void) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
  } as unknown as ApplicationContext;
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_CONTEXT, useValue: context },
      { provide: APPLICATION_GATEWAY, useValue: gateway.gateway },
    ],
  });
});

afterEach(() => {
  TestBed.resetTestingModule();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const open = (inputs: Record<string, unknown> = {}) => mountView(ReadAloud, { text, ...inputs });
type View = ReturnType<typeof open>;
const button = ({ element }: View, name = "Read aloud") =>
  element.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);
const status = ({ element }: View) => element.querySelector('[role="status"]');

it.each([false, true])("unlocks and reuses its audio with gateway messages: %s", async (notify) => {
  let userActivation = true;
  const permitted = new WeakSet<HTMLAudioElement>();
  play.mockImplementation(function (this: HTMLAudioElement) {
    if (userActivation) {
      permitted.add(this);
    }
    return permitted.has(this)
      ? Promise.resolve()
      : Promise.reject(new DOMException("User activation required", "NotAllowedError"));
  });
  const view = open();
  const read = button(view)!;
  expect(read.getAttribute("aria-pressed")).toBe("false");
  read.click();
  userActivation = false;
  expect(play).toHaveBeenCalledOnce();
  expect(audio).toHaveLength(1);
  expect(audio[0]?.src).toMatch(/^data:audio\/wav/);
  if (notify) {
    gateway.publish({});
    TestBed.tick();
  }
  pending.resolve(speech);
  await eventually(() => expect(play).toHaveBeenCalledTimes(2));
  expect(request.mock.calls[0]?.slice(0, 2)).toEqual(["tts.speak", { text }]);
  expect(createUrl.mock.calls[0]?.[0]).toMatchObject({ type: "audio/wav", size: 4 });
  expect(audio[0]?.src).toBe("blob:synthetic-speech");
  if (notify) {
    gateway.publish({});
    TestBed.tick();
  }
  expect(revoke).not.toHaveBeenCalled();
  expect(button(view, "Stop reading")).toBe(read);
  expect(read.getAttribute("aria-pressed")).toBe("true");
  read.click();
  expect(pause).toHaveBeenCalledTimes(2);
  expect(revoke).toHaveBeenCalledWith("blob:synthetic-speech");
  await eventually(() => expect(button(view)).toBe(read));
});

it("keeps the speech through a short interruption, but not for another connection", async () => {
  request.mockResolvedValue(speech);
  const view = open();
  button(view)!.click();
  await eventually(() => expect(audio[0]?.src).toBe("blob:synthetic-speech"));
  const { hello } = gateway.gateway.snapshot;
  const stop = button(view, "Stop reading");
  gateway.mutate({ phase: "reconnecting", hello: null });
  TestBed.tick();
  expect(revoke).not.toHaveBeenCalled();
  expect(button(view, "Stop reading")).toBe(stop);
  gateway.mutate({ phase: "connected", hello });
  TestBed.tick();
  expect(revoke).not.toHaveBeenCalled();
  expect(request).toHaveBeenCalledOnce();
  gateway.mutate({ client: gatewayClient() });
  TestBed.tick();
  expect(revoke).toHaveBeenCalledWith("blob:synthetic-speech");
  await eventually(() => expect(button(view)).toBe(stop));
});

it("is absent without configured speech and without permission", () => {
  const view = open();
  expect(button(view)).not.toBeNull();
  config.publish({ configSnapshot: { runtimeConfig: {} } });
  TestBed.tick();
  expect(button(view)).toBeNull();
  config.publish({ configSnapshot: { runtimeConfig: { tts: {} } } });
  gateway.publish({ hello: gatewayHello(["tts.speak"], ["operator.read"]) });
  TestBed.tick();
  expect(button(view)).toBeNull();
  gateway.publish({ hello: gatewayHello([]) });
  TestBed.tick();
  expect(button(view)).toBeNull();
  expect(request).not.toHaveBeenCalled();
});

it.each([
  { name: "configured", bootstrapConfig: { tts: {} }, loaded: false, visible: true },
  { name: "unconfigured", bootstrapConfig: { tts: null }, loaded: false, visible: false },
  { name: "older projection", bootstrapConfig: {}, loaded: true, visible: true },
  { name: "no projection", bootstrapConfig: null, loaded: true, visible: true },
])("uses the $name speech settings without loading an editor", async (scenario) => {
  config.state = { configSnapshot: null, bootstrapConfig: scenario.bootstrapConfig };
  ensureDisplayLoaded.mockImplementation(async () => {
    config.publish({ ...config.state, configSnapshot: { runtimeConfig: { tts: {} } } });
  });
  const view = open();
  await eventually(() => expect(Boolean(button(view))).toBe(scenario.visible));
  expect(ensureDisplayLoaded).toHaveBeenCalledTimes(scenario.loaded ? 1 : 0);
});

it("reads a long text in parts of the configured length", async () => {
  config.state = { configSnapshot: null, bootstrapConfig: { tts: { maxTextLength: 12 } } };
  request.mockResolvedValue(speech);
  const view = open();
  button(view)!.click();
  await eventually(() => expect(audio[0]?.src).toBe("blob:synthetic-speech"));
  expect(request.mock.calls[0]?.[1]).toEqual({ text: "Local voice" });
  audio[0]!.dispatchEvent(new Event("ended"));
  await eventually(() => expect(request).toHaveBeenCalledTimes(2));
  expect(request.mock.calls[1]?.[1]).toEqual({ text: "is working." });
  expect(ensureDisplayLoaded).not.toHaveBeenCalled();
});

it("plays nothing after the reply is gone", async () => {
  const view = open();
  button(view)!.click();
  view.remove();
  pending.resolve(speech);
  await pending.promise;
  await Promise.resolve();
  expect(createUrl).not.toHaveBeenCalled();
  expect(play).toHaveBeenCalledOnce();
});

it("shows why it failed and tries again", async () => {
  const retry = Promise.withResolvers<TtsSpeakResult>();
  request
    .mockRejectedValueOnce(new Error("Local speech endpoint unavailable"))
    .mockReturnValueOnce(retry.promise);
  const view = open();
  const read = button(view)!;
  read.click();
  await eventually(() =>
    expect(status(view)?.textContent).toContain("Local speech endpoint unavailable"),
  );
  expect(request).toHaveBeenCalledOnce();
  expect(button(view)).toBe(read);
  read.click();
  await eventually(() => expect(button(view, "Stop reading")).toBe(read));
  expect(status(view)).toBeNull();
  retry.resolve(speech);
  await eventually(() => expect(audio[0]?.src).toBe("blob:synthetic-speech"));
  expect(status(view)).toBeNull();
  expect(request).toHaveBeenCalledTimes(2);
});

it("accepts no late speech after it was stopped", async () => {
  const view = open();
  const read = button(view)!;
  read.click();
  read.click();
  await eventually(() => expect(button(view)).toBe(read));
  expect(request).not.toHaveBeenCalled();
  read.click();
  await eventually(() => expect(request).toHaveBeenCalledOnce());
  read.click();
  await eventually(() => expect(button(view)).toBe(read));
  const next = Promise.withResolvers<TtsSpeakResult>();
  request.mockReturnValueOnce(next.promise);
  read.click();
  await eventually(() => expect(button(view, "Stop reading")).toBe(read));
  pending.resolve(speech);
  await pending.promise;
  await Promise.resolve();
  expect(createUrl).not.toHaveBeenCalled();
  expect(button(view, "Stop reading")).toBe(read);
  next.resolve(speech);
  await eventually(() => expect(audio[0]?.src).toBe("blob:synthetic-speech"));
  expect(request).toHaveBeenCalledTimes(2);
});

it("ends a dictation that waits for the microphone", async () => {
  request.mockResolvedValue(speech);
  const view = open();
  button(view)!.click();
  await eventually(() => expect(play).toHaveBeenCalledTimes(2));
  audio[0]!.dispatchEvent(new Event("ended"));
  await eventually(() => expect(button(view)).not.toBeNull());
  const cancelled = vi.fn();
  new GatewaySpeechPlayback().reserve(gateway.gateway.snapshot.client!, cancelled);
  button(view)!.click();
  await eventually(() => expect(request).toHaveBeenCalledTimes(2));
  expect(cancelled).toHaveBeenCalledOnce();
});

it("offers the speech settings when only the key of the provider is missing", async () => {
  const catalog = Promise.withResolvers<unknown>();
  request.mockImplementation(async (method, params) => {
    if (method === "talk.catalog") {
      return (params as { sessionKey?: string }).sessionKey === "agent:beta:main"
        ? catalog.promise
        : { speech: { providers: [{ id: "xai", apiKeyRequired: true }] } };
    }
    throw new GatewayRequestError({
      code: "UNAVAILABLE",
      message: "OpenAI is not configured",
      details: { unconfiguredSpeechProvider: "openai" },
    });
  });
  const alpha = open({ sessionKey: "agent:alpha:main" });
  const beta = open({ sessionKey: "agent:beta:main" });
  button(alpha)!.click();
  await eventually(() => expect(status(alpha)?.textContent).toBe("OpenAI is not configured"));
  button(beta)!.click();
  await eventually(() =>
    expect(request.mock.calls.map((call) => call.slice(0, 2))).toContainEqual([
      "talk.catalog",
      { sessionKey: "agent:beta:main" },
    ]),
  );
  expect(status(beta)).toBeNull();
  catalog.resolve({ speech: { providers: [{ id: "openai", apiKeyRequired: true }] } });
  await eventually(() =>
    expect(status(beta)?.textContent).toContain("Read aloud needs an OpenAI API key."),
  );
  expect(status(alpha)?.querySelector("button")).toBeNull();
  status(beta)!.querySelector("button")!.click();
  expect(navigate).toHaveBeenCalledWith("communications", {
    search: "?section=tts&advanced=1",
    hash: "#config-section-tts",
  });
});

it("hands its button over", () => {
  const seen = signal<HTMLButtonElement | null>(null);
  const view = open({ buttonRef: (element: HTMLButtonElement) => seen.set(element) });
  expect(seen()).toBe(button(view));
});
