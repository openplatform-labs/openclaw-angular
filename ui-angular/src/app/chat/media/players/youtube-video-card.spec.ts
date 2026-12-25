import { TestBed } from "@angular/core/testing";
import { parseYouTubeVideoUrl } from "@ui/lib/chat/youtube-video.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mountView, type Mounted } from "./testing/player-page";
import { YouTubeVideoCard } from "./youtube-video-card";

type Card = Mounted<YouTubeVideoCard>;
const first = parseYouTubeVideoUrl("https://youtu.be/AbCdEfGhI_1?t=1m30s");
const second = parseYouTubeVideoUrl("https://youtu.be/JkLmNoPqR_2");

let resize: (width: number) => void;

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: ResizeObserverCallback) {
        const targets = new Set<Element>();
        this.observe = (target) => targets.add(target);
        this.unobserve = (target) => targets.delete(target);
        resize = (width) => {
          callback(
            // SAFETY: the card reads only the width of its own entry.
            [...targets].map(
              (target) => ({ target, contentRect: { width } }) as ResizeObserverEntry,
            ),
            // SAFETY: nothing reads the observer.
            this as unknown as ResizeObserver,
          );
          TestBed.tick();
        };
      }
      observe: (target: Element) => void;
      unobserve: (target: Element) => void;
      disconnect() {}
    },
  );
});

afterEach(() => {
  TestBed.resetTestingModule();
  vi.unstubAllGlobals();
});

const open = (inputs: Record<string, unknown> = {}): Card =>
  mountView(YouTubeVideoCard, {
    video: first,
    videoTitle: "Synthetic video",
    enabled: true,
    ...inputs,
  });
const frame = ({ element }: Card) => element.querySelector("iframe");
const playButton = ({ element }: Card) =>
  element.querySelector<HTMLButtonElement>('button[aria-label="Play Synthetic video"]');
function play(card: Card): HTMLIFrameElement {
  playButton(card)!.click();
  TestBed.tick();
  return frame(card)!;
}

it("loads the player only after a click, with exactly these rights", () => {
  const card = open();
  expect(frame(card)).toBeNull();
  expect(card.element.querySelector("img")?.getAttribute("referrerpolicy")).toBe("no-referrer");
  const player = play(card);
  expect(player.getAttribute("src")).toBe(
    "https://www.youtube-nocookie.com/embed/AbCdEfGhI_1?playsinline=1&start=90&autoplay=1",
  );
  expect(player.getAttribute("sandbox")).toBe(
    "allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox",
  );
  expect(player.getAttribute("allow")).toBe(
    "autoplay; encrypted-media; fullscreen; picture-in-picture",
  );
  expect(player.hasAttribute("allowfullscreen")).toBe(true);
  expect(player.getAttribute("referrerpolicy")).toBe("strict-origin-when-cross-origin");
  expect(player.title).toBe("YouTube player: Synthetic video");
});

it("returns to the picture and its button when it is closed", () => {
  const card = open();
  play(card);
  card.element.querySelector<HTMLButtonElement>("button.close")!.click();
  TestBed.tick();
  expect(frame(card)).toBeNull();
  expect(document.activeElement).toBe(playButton(card));
});

it("plays one video in the page", () => {
  const one = open();
  const other = open({ video: second });
  play(one);
  play(other);
  TestBed.tick();
  expect(frame(one)).toBeNull();
  expect(frame(other)).not.toBeNull();
});

it("ends the playback for a stricter policy, another video and a narrow place", () => {
  const card = open();
  expect(card.element.querySelector("[role=status]")).toBeNull();
  const player = play(card);
  card.set({ videoTitle: "Synthetic video" });
  expect(frame(card)).toBe(player);
  card.set({ enabled: false });
  expect(player.isConnected).toBe(false);
  expect(card.element.querySelector("button")).toBeNull();
  expect(card.element.querySelector("a")?.href).toBe(
    "https://www.youtube.com/watch?v=AbCdEfGhI_1&t=90",
  );
  expect(card.element.querySelector("[role=status]")).not.toBeNull();

  card.set({ enabled: true });
  expect(frame(card)).toBeNull();
  play(card);
  card.set({ video: second });
  expect(frame(card)).toBeNull();
  play(card);
  resize(199);
  expect(frame(card)).toBeNull();
  expect(playButton(card)).toBeNull();
  resize(400);
  expect(playButton(card)).not.toBeNull();
});

it("shows no broken picture, and tries again for another video", () => {
  const card = open();
  card.element.querySelector("img")!.dispatchEvent(new Event("error"));
  TestBed.tick();
  expect(card.element.querySelector("img")).toBeNull();
  card.set({ video: second });
  expect(card.element.querySelector("img")?.src).toBe(second?.thumbnailUrl);
  card.set({ video: undefined });
  expect(card.element.textContent).toBe("");
});
