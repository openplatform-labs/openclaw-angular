import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mountView, stubManualIntersectionObserver } from "../players/testing/player-page";
import { ChatSvgAttachment } from "./chat-svg-attachment";
import { eventually } from "./testing/preview-page";

const revoke = vi.fn();
let observed: Element | undefined;

beforeEach(() => {
  observed = undefined;
  revoke.mockClear();
  stubManualIntersectionObserver((target, notify) => {
    observed = target;
    notify(true);
  });
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:vector");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(revoke);
});

afterEach(() => {
  TestBed.resetTestingModule();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function open(inputs: Record<string, unknown> = {}) {
  const loaded = vi.fn();
  const view = mountView(ChatSvgAttachment, {
    src: "/vector.svg",
    label: "vector.svg",
    downloadHref: "/vector.svg",
    ...inputs,
  });
  view.fixture.componentInstance.mediaLoaded.subscribe(loaded);
  return { ...view, loaded, image: () => view.element.querySelector("img") };
}
const stubSvg = () =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response('<svg xmlns="http://www.w3.org/2000/svg"/>')),
  );

it("shows the file as a picture that opens in a viewer", async () => {
  stubSvg();
  const onOpen = vi.fn<(src: string, release: () => void) => void>();
  const page = open({ onOpen });
  await eventually(() => expect(page.image()).not.toBeNull());
  expect(observed).toBe(page.element.parentElement);
  expect(page.image()).toMatchObject({ alt: "vector.svg" });
  expect(page.image()!.getAttribute("src")).toBe("blob:vector");
  expect(page.element.querySelector("svg, object, iframe")).toBeNull();
  page.image()!.dispatchEvent(new Event("load"));
  expect(page.loaded).toHaveBeenCalledOnce();
  const button = page.element.querySelector<HTMLButtonElement>(".chat-message-image-button")!;
  expect(button.getAttribute("aria-label")).toContain("vector.svg");
  button.click();
  expect(onOpen).toHaveBeenCalledExactlyOnceWith("blob:vector", expect.any(Function));
  page.remove();
  expect(revoke).not.toHaveBeenCalled();
  onOpen.mock.calls[0]![1]();
  expect(revoke).toHaveBeenCalledExactlyOnceWith("blob:vector");
});

it("offers a file that cannot be shown", async () => {
  stubSvg();
  const onExpand = vi.fn();
  const page = open({ onExpand });
  await eventually(() => expect(page.image()).not.toBeNull());
  page.image()!.dispatchEvent(new Event("error"));
  TestBed.tick();
  expect(page.image()).toBeNull();
  expect(page.loaded).toHaveBeenCalledOnce();
  expect(page.element.querySelector("a[download]")?.getAttribute("href")).toBe("/vector.svg");
  page.element
    .querySelector<HTMLButtonElement>(".chat-assistant-attachment-card__expand")!
    .click();
  expect(onExpand).toHaveBeenCalledOnce();
});
