import { TestBed } from "@angular/core/testing";
import { CHAT_AUDIO_WAVEFORM_MAX_BYTES } from "@ui/pages/chat/components/chat-audio-waveform.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eventually } from "../previews/testing/preview-page";
import { ChatAudioPlayer } from "./chat-audio-player";
import { mockPlayback, mountView, setMediaNumber, type Mounted } from "./testing/player-page";

type Player = Mounted<ChatAudioPlayer>;

const open = (label: string, inputs: Record<string, unknown> = {}): Player =>
  mountView(ChatAudioPlayer, {
    src: `https://example.com/${label}.mp3`,
    sourceIdentity: `media://${label}`,
    label: `${label}.mp3`,
    ...inputs,
  });
const audio = ({ element }: Player) => element.querySelector("audio")!;
const source = (player: Player) => player.element.querySelector("audio")?.getAttribute("src");
const downloadLink = ({ element }: Player) =>
  element.querySelector<HTMLAnchorElement>("a[download]")!;
const waveform = ({ element }: Player) => element.querySelector(".chat-audio-player__waveform");
const bars = ({ element }: Player) => [
  ...element.querySelectorAll(".chat-audio-player__waveform rect"),
];
const control = ({ element }: Player, name: string) =>
  element.querySelector<HTMLButtonElement>(`.chat-audio-player__${name}`)!;
const card = ({ element }: Player, suffix = "") =>
  element.querySelector<HTMLElement>(`.chat-assistant-attachment-card${suffix}`);
const status = ({ element }: Player) => element.querySelector('[role="status"]');
const time = ({ element }: Player) =>
  element.querySelector(".chat-audio-player__time")?.textContent?.trim();
const seek = ({ element }: Player) =>
  element.querySelector<HTMLInputElement>('input[type="range"]')!;

const ticket = (name: string) => `/__openclaw__/assistant-media?source=voice.caf&mediaTicket=${name}`;
const transcodePlayer = () =>
  open("voice", {
    src: ticket("ticket"),
    sourceIdentity: "/tmp/voice.caf",
    label: "voice.caf",
    playback: "transcode",
  });

function fail(player: Player): void {
  audio(player).dispatchEvent(new Event("error"));
  TestBed.tick();
}

const audioResponse = () =>
  new Response(new Uint8Array([1, 2, 3, 4]), {
    headers: { "Content-Type": "audio/mpeg", "Content-Length": "4" },
  });

function stubFetch(answer: typeof fetch = async () => audioResponse()) {
  const fetchMock = vi.fn<typeof fetch>(answer);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function stubAudioContext(duration = 4) {
  const samples = new Float32Array([0, 0.5, -1, 0.25]);
  const decodeAudioData = vi.fn(async () => ({
    duration,
    length: samples.length,
    numberOfChannels: 1,
    getChannelData: () => samples,
  }));
  vi.stubGlobal(
    "AudioContext",
    class {
      decodeAudioData = decodeAudioData;
      close = vi.fn(async () => undefined);
    },
  );
  return decodeAudioData;
}

let blobUrl = "blob:audio";
const revoke = vi.fn();

beforeEach(() => {
  blobUrl = "blob:audio";
  revoke.mockClear();
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => blobUrl);
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(revoke);
  // jsdom has no media.
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => undefined);
});

afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("audio player", () => {
  it("shows a voice note without a name and never opens it elsewhere", async () => {
    const onExpand = vi.fn();
    const player = open("voice-note", { voiceNote: true, onExpand, sizeBytes: 2048 });
    expect(card(player, "__header")).toBeNull();
    expect(player.element.querySelector(".chat-attachment-file-icon, [data-openable]")).toBeNull();
    expect(player.element.textContent).not.toContain("voice-note.mp3");
    expect(player.element.querySelector('[role="group"]')?.getAttribute("aria-label")).toBe(
      "Voice note",
    );
    card(player)!.click();
    expect(onExpand).not.toHaveBeenCalled();
    fail(player);
    expect(player.element.querySelector("audio, .chat-audio-player__toggle")).toBeNull();
    expect(player.element.querySelectorAll("[role=status]")).toHaveLength(1);
    expect(status(player)?.textContent).toContain("Preview unavailable");
    expect(downloadLink(player)).toMatchObject({
      href: "https://example.com/voice-note.mp3",
      target: "_blank",
      rel: "noreferrer",
    });
    expect(card(player, "__expand")).toBeNull();
  });

  it("opens a file from its card, but not from its controls", () => {
    const onExpand = vi.fn();
    const player = open("file", { onExpand });
    expect(card(player)?.hasAttribute("data-openable")).toBe(true);
    control(player, "volume").click();
    downloadLink(player).addEventListener("click", (event) => event.preventDefault());
    downloadLink(player).click();
    expect(onExpand).not.toHaveBeenCalled();
    card(player)!.click();
    card(player, "__expand")!.click();
    expect(onExpand).toHaveBeenCalledTimes(2);
  });

  it("announces unavailable audio and recovers with a new address", async () => {
    const first = open("broken");
    const live = status(first);
    expect(live?.textContent).toBe("");
    const firstMedia = audio(first);
    const { play, pause } = mockPlayback(firstMedia, { pauseEvent: false });
    control(first, "toggle").click();
    await first.settle();
    expect(play).toHaveBeenCalledOnce();
    expect(control(first, "toggle").getAttribute("aria-label")).toBe("Pause");
    firstMedia.dispatchEvent(new Event("error"));
    await first.settle();
    expect(card(first, "--compact")).not.toBeNull();
    expect(card(first, "__reason")).toBeNull();
    expect(first.element.querySelector(".chat-audio-player")).toBeNull();
    expect(status(first)).toBe(live);
    expect(live?.textContent).toBe("broken.mp3: Preview unavailable");
    expect(live?.getAttribute("aria-live")).toBe("polite");
    expect(live?.getAttribute("aria-atomic")).toBe("true");
    expect(downloadLink(first).getAttribute("download")).toBe("broken.mp3");
    expect(pause).toHaveBeenCalledOnce();
    pause.mockClear();
    const second = open("working");
    audio(second).dispatchEvent(new Event("play"));
    expect(pause).not.toHaveBeenCalled();

    first.set({ src: "https://example.com/broken.mp3?renewed" });
    await eventually(() => expect(control(first, "toggle")).not.toBeNull());
    expect(status(first)).toBe(live);
    expect(live?.textContent).toBe("");
    await eventually(() => expect(source(first)).toBe("https://example.com/broken.mp3?renewed"));
    fail(first);
    expect(live?.textContent).toBe("broken.mp3: Preview unavailable");
    first.set({
      src: "https://example.com/replacement.mp3",
      sourceIdentity: "media://replacement",
      label: "replacement.mp3",
    });
    await eventually(() => expect(control(first, "toggle")).not.toBeNull());
    expect(live?.textContent).toBe("");
    fail(first);
    expect(live?.textContent).toBe("replacement.mp3: Preview unavailable");
  });

  it.each([false, true])(
    "gives the focus of its controls to the download (voice note: %s)",
    (voiceNote) => {
      const outside = document.createElement("button");
      document.body.append(outside);
      for (const target of ["toggle", "outside", "moved"]) {
        const player = open(`focus-${target}`, { voiceNote });
        const focused = target === "outside" ? outside : control(player, "toggle");
        focused.focus();
        expect(document.activeElement).toBe(focused);
        audio(player).dispatchEvent(new Event("error"));
        if (target === "moved") {
          outside.focus();
        }
        TestBed.tick();
        expect(downloadLink(player).getAttribute("download")).toBe(`focus-${target}.mp3`);
        expect(document.activeElement).toBe(
          target === "toggle" ? downloadLink(player) : outside,
        );
      }
    },
  );

  it.each(["download", "expand", "outside"])(
    "keeps the focus of %s when the preparation fails",
    async (target) => {
      const response = Promise.withResolvers<Response>();
      stubFetch(() => response.promise);
      const outside = document.createElement("button");
      document.body.append(outside);
      const player = open("preparing", { playback: "transcode", onExpand: vi.fn() });
      expect(player.element.textContent).toContain("Preparing playback…");
      const focused = target === "outside" ? outside : card(player, `__${target}`)!;
      focused.focus();
      expect(document.activeElement).toBe(focused);
      response.resolve(new Response(null, { status: 500 }));
      await eventually(() => expect(card(player, "--compact")).not.toBeNull());
      expect(document.activeElement).toBe(target === "outside" ? outside : downloadLink(player));
    },
  );

  it("becomes a download when the gateway cannot prepare the file in time", async () => {
    vi.useFakeTimers();
    const fetchMock = stubFetch(async () => new Response(null, { status: 202 }));
    const player = transcodePlayer();
    await vi.runAllTimersAsync();
    TestBed.tick();
    expect(card(player, "--compact")).not.toBeNull();
    expect(downloadLink(player).getAttribute("href")).not.toContain("playback=1");
    const attempts = fetchMock.mock.calls.length;
    player.set({ label: "renamed-voice.caf", sizeBytes: 2048, serverDurationMs: 4000 });
    await vi.runAllTimersAsync();
    expect(fetchMock).toHaveBeenCalledTimes(attempts);
    expect(card(player, "--compact")).not.toBeNull();

    fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
    player.set({ src: ticket("recovered") });
    await vi.runAllTimersAsync();
    TestBed.tick();
    await vi.runAllTimersAsync();
    TestBed.tick();
    expect(card(player, "--compact")).toBeNull();
    expect(source(player)).toContain("mediaTicket=recovered&playback=1");
  });

  it("draws a waveform only after the first play, and shares it only within one account", async () => {
    const decode = stubAudioContext();
    const response = Promise.withResolvers<Response>();
    const fetchMock = stubFetch(() => response.promise);
    blobUrl = "blob:waveform-audio";
    const player = open("waveform-reuse");
    expect(waveform(player)).toBeNull();
    player.set({ serverDurationMs: 4_000 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(time(player)).toBe("0:00 / 0:04");
    const media = audio(player);
    const { play } = mockPlayback(media);
    control(player, "toggle").click();
    await eventually(() => expect(fetchMock).toHaveBeenCalledOnce());

    response.resolve(audioResponse());
    await eventually(() => expect(bars(player)).toHaveLength(96));
    const heights = () => bars(player).map((bar) => Number(bar.getAttribute("height")));
    expect(new Set(heights()).size).toBeGreaterThan(1);
    player.set({ voiceNote: true });
    expect(Math.min(...heights())).toBeGreaterThanOrEqual(6);
    expect(Math.max(...heights())).toBeLessThanOrEqual(14);
    expect(new Set(heights()).size).toBeGreaterThan(1);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(decode).toHaveBeenCalledOnce();
    expect(source(player)).toBe("https://example.com/waveform-reuse.mp3");

    media.pause();
    control(player, "toggle").click();
    expect(play).toHaveBeenCalledTimes(2);
    expect(source(player)).toBe("blob:waveform-audio");
    expect(fetchMock).toHaveBeenCalledOnce();
    player.set({ authToken: "new-principal" });
    await player.settle();
    expect(source(player)).toBe("https://example.com/waveform-reuse.mp3");
    expect(waveform(player)).toBeNull();
    expect(fetchMock).toHaveBeenCalledOnce();

    player.remove();
    fetchMock.mockResolvedValue(new Response(null, { status: 500 }));
    const refreshed = open("waveform-reuse", {
      src: "https://example.com/waveform-reuse.mp3?mediaTicket=fresh",
      authToken: "different-principal",
      serverDurationMs: 4_000,
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    mockPlayback(audio(refreshed));
    control(refreshed, "toggle").click();
    await eventually(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(new Headers(fetchMock.mock.calls[1]?.[1]?.headers).get("Authorization")).toBe(
      "Bearer different-principal",
    );
  });

  it.each(["removal", "another file"])("stops and gives up its waveform on %s", async (change) => {
    stubAudioContext();
    const targets = new Set<Element>();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(target: Element) {
          targets.add(target);
        }
        unobserve(target: Element) {
          targets.delete(target);
        }
        disconnect() {
          targets.clear();
        }
      },
    );
    const fetchMock = stubFetch(async () => new Response(null, { status: 500 }));
    fetchMock.mockResolvedValueOnce(audioResponse());
    blobUrl = "blob:waveform-disposal";
    const player = open(`waveform-${change}`, { serverDurationMs: 4_000 });
    const media = audio(player);
    mockPlayback(media, { events: false });
    // The element stays at its start, as if the sound had not begun.
    Object.defineProperty(media, "paused", { configurable: true, value: true });
    control(player, "toggle").click();
    await eventually(() => expect(waveform(player)).not.toBeNull());
    const drawn = waveform(player)!;
    expect(targets.has(drawn)).toBe(true);
    expect(source(player)).toBe("blob:waveform-disposal");
    setMediaNumber(media, "currentTime", 20);
    setMediaNumber(media, "duration", 80);
    const { pause } = mockPlayback(media, { active: true, events: false });
    pause.mockClear();
    if (change === "removal") {
      player.remove();
      expect(media.hasAttribute("src")).toBe(false);
    } else {
      player.set({
        src: "https://example.com/replacement.mp3",
        sourceIdentity: "media://replacement",
      });
      await eventually(() => expect(source(player)).toBe("https://example.com/replacement.mp3"));
    }
    expect(drawn.isConnected).toBe(false);
    expect(targets.has(drawn)).toBe(false);
    expect(pause).toHaveBeenCalledOnce();
  });

  it("recovers a downloaded file with a renewed ticket", async () => {
    stubAudioContext();
    const fetchMock = stubFetch(async () => new Response(null, { status: 500 }));
    fetchMock.mockResolvedValueOnce(audioResponse());
    blobUrl = "blob:waveform-recovery";
    const player = open("waveform-recovery", { serverDurationMs: 4_000 });
    const media = audio(player);
    vi.spyOn(media, "play").mockResolvedValue(undefined);
    control(player, "toggle").click();
    await eventually(() => expect(source(player)).toBe("blob:waveform-recovery"));
    Object.defineProperty(media, "error", { configurable: true, value: {} as MediaError });
    media.dispatchEvent(new Event("error"));
    TestBed.tick();
    expect(card(player, "--compact")).not.toBeNull();
    expect(media.isConnected).toBe(false);
    const renewed = "https://example.com/waveform-recovery.mp3?mediaTicket=recovered";
    player.set({ src: renewed });
    await eventually(() => expect(source(player)).toBe(renewed));
    expect(audio(player)).not.toBe(media);
    expect(card(player, "--compact")).toBeNull();
  });

  it("downloads nothing for another file when an earlier play request ends", async () => {
    stubAudioContext();
    const fetchMock = stubFetch();
    const player = open("pending-play", { serverDurationMs: 4_000 });
    const played = Promise.withResolvers<void>();
    vi.spyOn(audio(player), "play").mockReturnValue(played.promise);
    control(player, "toggle").click();
    player.set({
      sourceIdentity: "media://replacement",
      src: "https://example.com/replacement.mp3",
    });
    await player.settle();
    played.resolve();
    await player.settle();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(source(player)).toBe("https://example.com/replacement.mp3");
  });

  it("stays paused when the browser refuses to play", async () => {
    const decode = stubAudioContext();
    const fetchMock = stubFetch();
    const player = open("blocked", { serverDurationMs: 4_000 });
    vi.spyOn(audio(player), "play").mockRejectedValue(
      new DOMException("Playback blocked", "NotAllowedError"),
    );
    control(player, "toggle").click();
    await player.settle();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(decode).not.toHaveBeenCalled();
    expect(control(player, "toggle").getAttribute("aria-label")).toBe("Play");
  });

  it("draws no waveform while the length of the file is unknown", async () => {
    const decode = stubAudioContext();
    const fetchMock = stubFetch();
    const player = open("unknown-duration");
    vi.spyOn(audio(player), "play").mockResolvedValue(undefined);
    control(player, "toggle").click();
    await player.settle();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(decode).not.toHaveBeenCalled();
    expect(waveform(player)).toBeNull();
  });

  it("draws no waveform of a file that is longer than the gateway said", async () => {
    const decode = stubAudioContext(121);
    stubFetch();
    blobUrl = "blob:duration-mismatch";
    const player = open("duration-mismatch", { serverDurationMs: 100_000 });
    const media = audio(player);
    setMediaNumber(media, "duration", 100);
    media.dispatchEvent(new Event("loadedmetadata"));
    vi.spyOn(media, "play").mockResolvedValue(undefined);
    control(player, "toggle").click();
    await eventually(() => expect(source(player)).toBe("blob:duration-mismatch"));
    expect(decode).toHaveBeenCalledOnce();
    expect(waveform(player)).toBeNull();
    expect(time(player)).toBe("0:00 / 1:40");
  });

  it("keeps nothing of an answer that is over the limit", async () => {
    const decode = stubAudioContext();
    const response = new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new Uint8Array(CHAT_AUDIO_WAVEFORM_MAX_BYTES + 1));
          controller.close();
        },
      }),
      { headers: { "Content-Type": "audio/mpeg" } },
    );
    const fetchMock = stubFetch(async () => response);
    const player = open("oversized", { serverDurationMs: 4_000 });
    vi.spyOn(audio(player), "play").mockResolvedValue(undefined);
    control(player, "toggle").click();
    await eventually(() => expect(fetchMock).toHaveBeenCalledOnce());
    await eventually(() => expect(response.body?.locked).toBe(false));
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(decode).not.toHaveBeenCalled();
    expect(source(player)).toBe("https://example.com/oversized.mp3");
  });

  it("plays the downloaded file even when it cannot be decoded", async () => {
    const construct = vi.fn(function () {
      throw new Error("audio context limit reached");
    });
    vi.stubGlobal("AudioContext", construct);
    stubFetch();
    blobUrl = "blob:context-fallback";
    const player = open("context-fallback", { serverDurationMs: 4_000 });
    const media = audio(player);
    const { play } = mockPlayback(media);
    control(player, "toggle").click();
    await eventually(() => expect(construct).toHaveBeenCalledOnce());
    await player.settle();
    media.pause();
    control(player, "toggle").click();
    expect(play).toHaveBeenCalledTimes(2);
    expect(source(player)).toBe("blob:context-fallback");
  });

  it("stops the old file at once when another one has to be prepared", async () => {
    const response = Promise.withResolvers<Response>();
    const fetchMock = stubFetch(() => response.promise);
    const player = open("identity-before");
    const media = audio(player);
    setMediaNumber(media, "currentTime", 20);
    setMediaNumber(media, "duration", 80);
    const { play, pause } = mockPlayback(media, { active: true, events: false });
    player.set({
      src: "/__openclaw__/assistant-media?source=after.caf&mediaTicket=ticket",
      sourceIdentity: "media://identity-after",
      label: "after.caf",
      playback: "transcode",
      authToken: "new-principal",
    });
    expect(pause).toHaveBeenCalledOnce();
    expect(fetchMock).not.toHaveBeenCalled();
    await eventually(() => expect(player.element.textContent).toContain("Preparing playback…"));
    expect(pause).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "/__openclaw__/assistant-media?source=after.caf&mediaTicket=ticket&playback=1",
    );
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get("Authorization")).toBe(
      "Bearer new-principal",
    );
    expect(media.hasAttribute("src")).toBe(false);
    response.resolve(new Response(null, { status: 200 }));
    await eventually(() => expect(media.getAttribute("src")).toContain("playback=1"));
    media.dispatchEvent(new Event("loadedmetadata"));
    expect(play).not.toHaveBeenCalled();
  });

  it("does not resume after another player started", async () => {
    const player = open("supersede");
    const media = audio(player);
    setMediaNumber(media, "currentTime", 20);
    setMediaNumber(media, "duration", 80);
    const { play, pause } = mockPlayback(media, { active: true, events: false });
    media.dispatchEvent(new Event("play"));
    player.set({ src: "https://example.com/supersede-fresh.mp3" });
    await player.settle();
    media.dispatchEvent(new Event("error"));
    const second = open("superseding-player");
    audio(second).dispatchEvent(new Event("play"));
    expect(pause).toHaveBeenCalledOnce();
    media.currentTime = 0;
    media.dispatchEvent(new Event("loadedmetadata"));
    expect(play).not.toHaveBeenCalled();
  });

  it("is operated by keyboard and by its slider", () => {
    const player = open("keys", { serverDurationMs: 60_000 });
    const media = audio(player);
    setMediaNumber(media, "currentTime", 0);
    setMediaNumber(media, "duration", 60);
    media.dispatchEvent(new Event("loadedmetadata"));
    TestBed.tick();
    const { play } = mockPlayback(media);
    const group = player.element.querySelector<HTMLElement>('[role="group"]')!;
    const press = (target: HTMLElement, key: string) => {
      const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      TestBed.tick();
      return event.defaultPrevented;
    };
    expect(press(group, "ArrowRight")).toBe(true);
    expect(press(group, "ArrowRight")).toBe(true);
    expect(media.currentTime).toBe(10);
    expect(press(seek(player), "ArrowDown")).toBe(true);
    expect(media.currentTime).toBe(5);
    expect(time(player)).toBe("0:05 / 1:00");
    expect(seek(player).getAttribute("aria-valuetext")).toBe("0:05 / 1:00");
    expect(press(group, "ArrowUp")).toBe(false);
    expect(press(control(player, "toggle"), "ArrowLeft")).toBe(false);
    expect(press(group, " ")).toBe(true);
    expect(play).toHaveBeenCalledOnce();
    seek(player).value = "30";
    seek(player).dispatchEvent(new Event("input"));
    expect(media.currentTime).toBe(30);
    control(player, "volume").click();
    TestBed.tick();
    expect(media.muted).toBe(true);
    expect(control(player, "volume").getAttribute("aria-label")).toBe("Unmute");
  });

  it("shows a recording with its words, one time and no volume button", () => {
    const loaded = vi.fn();
    const player = open("clip", {
      voiceNote: true,
      recording: true,
      caption: "Call me back",
      serverDurationMs: 9_000,
    });
    player.fixture.componentInstance.mediaLoaded.subscribe(loaded);
    expect(card(player)?.classList).toContain("chat-voice-clip");
    expect(control(player, "volume")).toBeNull();
    expect(time(player)).toBe("0:09");
    const caption = player.element.querySelector(".chat-voice-clip__caption");
    expect(caption?.textContent).toBe("Call me back");
    expect(caption?.getAttribute("dir")).toBe("auto");
    audio(player).dispatchEvent(new Event("loadedmetadata"));
    expect(loaded).toHaveBeenCalledOnce();
  });
});
