import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { eventually } from "../previews/testing/preview-page";
import { ChatVideoPlayer } from "./chat-video-player";
import {
  mountView,
  stubManualIntersectionObserver,
  type Mounted,
} from "./testing/player-page";

type Player = Mounted<ChatVideoPlayer>;

const open = (name: string, inputs: Record<string, unknown> = {}): Player =>
  mountView(ChatVideoPlayer, {
    src: `https://example.com/${name}.mp4`,
    sourceIdentity: `media:${name}`,
    label: `${name}.mp4`,
    ...inputs,
  });
const video = ({ element }: Player) => element.querySelector("video");
const source = (media: HTMLVideoElement | null) => media?.getAttribute("src");
const status = ({ element }: Player) => element.querySelector('[role="status"]');
const card = ({ element }: Player, suffix: string) =>
  element.querySelector<HTMLElement>(`.chat-assistant-attachment-card${suffix}`);
const expandButton = (player: Player) => card(player, "__expand")!;
const download = ({ element }: Player) => element.querySelector("a[download]");
const busy = ({ element }: Player) => element.querySelector('[aria-busy="true"]');

function stubFetch(answer: typeof fetch) {
  const fetchMock = vi.fn<typeof fetch>(answer);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => {
  // Everything is in view.
  stubManualIntersectionObserver((_target, notify) => queueMicrotask(() => notify(true)));
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => undefined);
});

afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("loads a video only when its card comes near the viewport", async () => {
  let enter = () => {};
  stubManualIntersectionObserver((_target, notify) => {
    enter = () => notify(true);
  });
  const onFallbackExpand = vi.fn();
  const player = open("clip", { onFallbackExpand });
  const live = status(player);
  const media = video(player)!;
  expect(media.preload).toBe("metadata");
  expect(media.hasAttribute("src")).toBe(false);
  enter();
  expect(source(media)).toBe("https://example.com/clip.mp4");

  media.dispatchEvent(new Event("error"));
  TestBed.tick();
  expect(video(player)).toBeNull();
  expect(status(player)).toBe(live);
  expect(live?.textContent).toBe("clip.mp4: Preview unavailable");
  expect(live?.getAttribute("aria-live")).toBe("polite");
  expect(live?.getAttribute("aria-atomic")).toBe("true");
  expect(download(player)?.getAttribute("href")).toBe("https://example.com/clip.mp4");
  expandButton(player).click();
  expect(onFallbackExpand).toHaveBeenCalledOnce();

  player.set({ src: "https://example.com/recovered.mp4" });
  await player.settle();
  expect(status(player)).toBe(live);
  expect(live?.textContent).toBe("");
  const recovered = video(player)!;
  expect(recovered).not.toBe(media);
  expect(recovered.hasAttribute("src")).toBe(false);
  enter();
  expect(source(recovered)).toBe("https://example.com/recovered.mp4");
});

it.each(["native", "transcode"] as const)(
  "starts a clicked %s video before its first picture",
  async (playback) => {
    vi.useFakeTimers();
    stubManualIntersectionObserver(() => {});
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    stubFetch(async () => new Response(null, { status: 200 })).mockResolvedValueOnce(
      new Response(null, { status: 202 }),
    );
    const player = open("activated", { autoplay: true, playback });
    const media = video(player)!;
    expect(media.preload).toBe("auto");
    if (playback === "transcode") {
      expect(play).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(2_000);
    }
    expect(play).toHaveBeenCalledOnce();
    media.dispatchEvent(new Event("loadeddata"));
    TestBed.tick();
    expect(play).toHaveBeenCalledOnce();
  },
);

it("keeps the picture while it buffers and uses a renewed ticket when it goes on", async () => {
  const player = open("clip", { preview: true, src: "/media/clip.mp4?mediaTicket=A" });
  await player.settle();
  const media = video(player)!;
  const paused = vi.spyOn(media, "paused", "get").mockReturnValue(true);
  const play = vi.spyOn(media, "play").mockResolvedValue();
  expect(media.style.aspectRatio).toBe("16 / 9");
  media.currentTime = 12;
  media.dispatchEvent(new Event("loadeddata"));
  TestBed.tick();
  player.set({ src: "/media/clip.mp4?mediaTicket=B" });
  await player.settle();
  expect(source(media)).toContain("mediaTicket=A");
  expect(busy(player)).toBeNull();

  paused.mockReturnValue(false);
  media.dispatchEvent(new Event("play"));
  expect(source(media)).toContain("mediaTicket=B");
  media.dispatchEvent(new Event("loadedmetadata"));
  expect(play).toHaveBeenCalledOnce();
});

it("offers the download while it loads, and shows a picture that only plays", () => {
  const player = open("deferred", { preview: true, sourceIdentity: "" });
  expect(download(player)?.getAttribute("href")).toBe("https://example.com/deferred.mp4");
  expect(busy(player)).not.toBeNull();
  video(player)!.dispatchEvent(new Event("playing"));
  TestBed.tick();
  expect(busy(player)).toBeNull();
});

it("keeps one video element while the gateway prepares the file", async () => {
  vi.useFakeTimers();
  stubFetch(async () => new Response(null, { status: 200 })).mockResolvedValueOnce(
    new Response(null, { status: 202 }),
  );
  const onExpand = vi.fn();
  const src = "/__openclaw__/assistant-media?source=clip.avi&mediaTicket=ticket";
  const player = open("clip", { src, playback: "transcode", onExpand });
  const media = video(player)!;
  await vi.advanceTimersByTimeAsync(1);
  TestBed.tick();
  expect(player.element.textContent).toContain("Preparing playback…");
  expect(media.parentElement?.hidden).toBe(true);
  expect(video(player)).toBe(media);
  expect(expandButton(player)).toBeNull();
  expect(status(player)?.textContent).toBe("");

  await vi.advanceTimersByTimeAsync(2_000);
  TestBed.tick();
  expect(video(player)).toBe(media);
  expect(source(media)).toContain("mediaTicket=ticket&playback=1");
  const pause = vi.spyOn(media, "pause").mockImplementation(() => {});
  const expand = expandButton(player);
  onExpand.mockImplementation(() => expect(document.activeElement).toBe(expand));
  expand.click();
  expect(pause).toHaveBeenCalledOnce();
  expect(onExpand).toHaveBeenCalledWith(`${src}&playback=1`);
});

it("does not mention a preparation when the first answer is ready", async () => {
  stubManualIntersectionObserver(() => {});
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  const response = Promise.withResolvers<Response>();
  const fetchMock = stubFetch(() => response.promise);
  const player = open("recording", { autoplay: true, playback: "transcode" });
  const media = video(player)!;
  expect(fetchMock).toHaveBeenCalledOnce();
  expect(player.element.textContent).not.toContain("Preparing playback…");
  expect(media.parentElement?.hidden).toBe(false);
  response.resolve(new Response(null, { status: 200 }));
  await eventually(() => expect(play).toHaveBeenCalledOnce());
  expect(video(player)).toBe(media);
  expect(fetchMock).toHaveBeenCalledOnce();
});

it("does not keep the previous file when the next one fails", async () => {
  const onExpand = vi.fn();
  const onFallbackExpand = vi.fn();
  const player = open("first", { onExpand, onFallbackExpand });
  await player.settle();
  const first = video(player)!;
  expect(source(first)).toBe("https://example.com/first.mp4");
  const paused = vi.spyOn(first, "paused", "get").mockReturnValue(false);
  const pause = vi.spyOn(first, "pause").mockImplementation(() => paused.mockReturnValue(true));
  const fetchMock = stubFetch(async () => new Response(null, { status: 500 }));
  const next = (ticket: string) =>
    `/__openclaw__/assistant-media?source=second.caf&mediaTicket=${ticket}`;
  player.set({
    src: next("ticket"),
    sourceIdentity: "media:second",
    playback: "transcode",
    authToken: "new-principal",
  });
  expect(pause).toHaveBeenCalledOnce();
  expect(fetchMock).not.toHaveBeenCalled();
  await Promise.resolve();
  expect(first.hasAttribute("src")).toBe(false);
  await eventually(() => expect(card(player, "--compact")).not.toBeNull());
  expect(card(player, "__reason")).toBeNull();
  const live = status(player);
  expect(live?.textContent).toBe("first.mp4: Preview unavailable");
  expect(video(player)).toBeNull();
  expandButton(player).click();
  expect(onFallbackExpand).toHaveBeenCalledOnce();
  expect(onExpand).not.toHaveBeenCalled();
  expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get("Authorization")).toBe(
    "Bearer new-principal",
  );

  player.set({ label: "a.caf", mediaWidth: 16, mediaHeight: 9 });
  await player.settle();
  expect(fetchMock).toHaveBeenCalledOnce();
  expect(live?.textContent).toBe("a.caf: Preview unavailable");
  player.set({ label: "   " });
  expect(live?.textContent).toBe("Video: Preview unavailable");

  fetchMock.mockResolvedValue(new Response(null, { status: 200 }));
  player.set({ src: next("recovered") });
  await eventually(() =>
    expect(source(video(player))).toContain("mediaTicket=recovered&playback=1"),
  );
  expect(video(player)).not.toBe(first);
  expect(card(player, "--compact")).toBeNull();
  expect(status(player)).toBe(live);
  expect(live?.textContent).toBe("");
});

it("stops and clears the address when it goes away", () => {
  const player = open("playing");
  const media = video(player)!;
  const paused = vi.spyOn(media, "paused", "get").mockReturnValue(false);
  const pause = vi.spyOn(media, "pause").mockImplementation(() => paused.mockReturnValue(true));
  player.remove();
  expect(pause).toHaveBeenCalledOnce();
  expect(media.hasAttribute("src")).toBe(false);
});
