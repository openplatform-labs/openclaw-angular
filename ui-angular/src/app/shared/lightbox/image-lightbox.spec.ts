import { Component, signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import type { ImageLightboxItem } from "@ui/components/image-lightbox.types.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastService } from "../../core/toasts/toast.service";
import { ModalDialogElement } from "../dialogs/modal-dialog.element";
import { installDialogDom, press } from "../dialogs/testing/dialog-dom";
import { ToastHost } from "../dialogs/toast-host";
import { ImageLightbox } from "./image-lightbox";

// The cases of ui/src/components/image-lightbox.test.ts.

@Component({
  selector: "app-shell",
  imports: [ImageLightbox, ToastHost],
  template: `
    <openclaw-toast-host />
    <button id="opener">Open</button>
    <openclaw-image-lightbox
      [item]="item()"
      [description]="description()"
      (closeRequest)="closed()"
    />
  `,
})
class Page {
  readonly item = signal<ImageLightboxItem | null>(null);
  readonly description = signal("");
  closed = vi.fn(() => this.item.set(null));
}

const PICTURE: ImageLightboxItem = {
  src: "data:image/png;charset=utf-8;base64,cG5n",
  title: "Generated lobster",
};

let dom: ReturnType<typeof installDialogDom>;
let fixture: ComponentFixture<Page>;
let page: Page;
const createObjectUrl = vi.fn<(object: Blob | MediaSource) => string>();
const revokeObjectUrl = vi.fn<(url: string) => void>();
const fetchImage = vi.fn();

async function settle() {
  await fixture.whenStable();
  await vi.dynamicImportSettled();
  await fixture.whenStable();
  await dom.completeFrames();
}

async function until(assertion: () => void) {
  await vi.waitFor(async () => {
    await settle();
    assertion();
  });
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const found = document.querySelector<T>(`app-image-lightbox-content ${selector}`);
  if (!found) {
    throw new Error(`There is no ${selector}.`);
  }
  return found;
}

const missing = (selector: string) =>
  document.querySelector(`app-image-lightbox-content ${selector}`) === null;
const picture = () => find<HTMLImageElement>("img.image");
const zoomLevel = () => find(".zoom-level").textContent?.trim();
const dialogLabel = () => find("dialog").getAttribute("aria-label");

async function open(item: ImageLightboxItem) {
  page.item.set(item);
  await until(() => find(".close"));
}

async function patch(change: Partial<ImageLightboxItem>) {
  page.item.update((item) => ({ ...(item ?? PICTURE), ...change }));
  await settle();
}

async function click(selector: string) {
  find(selector).click();
  await settle();
}

async function loadPicture() {
  picture().dispatchEvent(new Event("load"));
  await settle();
}

function pointer(target: EventTarget, type: string, init: PointerEventInit = {}) {
  target.dispatchEvent(
    new PointerEvent(type, { bubbles: true, button: 0, isPrimary: true, pointerId: 1, ...init }),
  );
}

/** Where Panzoom has put the picture. The style leaves out a vertical 0. */
function placement() {
  const [, scale, x, y = 0] =
    /^scale\(([^)]+)\) translate\(([^,]+)px(?:, ([^)]+)px)?\)$/u.exec(picture().style.transform) ??
    [];
  return { scale: Number(scale), x: Number(x), y: Number(y) };
}

function stubDecoder(decode: () => Promise<void> = async () => {}) {
  vi.stubGlobal(
    "Image",
    class {
      src = "";
      decode = decode;
    },
  );
}

beforeEach(() => {
  dom = installDialogDom();
  createObjectUrl.mockReset().mockReturnValue("blob:lightbox-original");
  revokeObjectUrl.mockReset();
  fetchImage
    .mockReset()
    .mockResolvedValue({ ok: true, blob: async () => new Blob(["png"], { type: "image/png" }) });
  vi.stubGlobal(
    "URL",
    class extends URL {
      static override createObjectURL = createObjectUrl;
      static override revokeObjectURL = revokeObjectUrl;
    },
  );
  vi.stubGlobal("fetch", fetchImage);
  // jsdom only captures pointers that a device moved.
  Element.prototype.setPointerCapture = () => undefined;
  Element.prototype.animate = () =>
    ({ finished: Promise.resolve(), cancel: () => {} }) as unknown as Animation;
  fixture = TestBed.createComponent(Page);
  page = fixture.componentInstance;
  document.body.append(fixture.nativeElement);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  dom.restore();
  Reflect.deleteProperty(Element.prototype, "animate");
});

describe("images", () => {
  it("stays out of the page until there is an item, and gives the focus back", async () => {
    await settle();
    expect(document.querySelector("dialog")).toBeNull();
    const opener = document.getElementById("opener")!;
    opener.focus();
    page.description.set("A red lobster on a rock");
    await open(PICTURE);
    expect(dialogLabel()).toBe("Image preview: Generated lobster");
    expect(document.activeElement).toBe(find(".close"));
    expect(picture()).toMatchObject({ src: PICTURE.src, alt: "Generated lobster" });
    const described = picture().getAttribute("aria-describedby");
    expect(document.getElementById(described!)?.textContent).toBe("A red lobster on a rock");

    const bubbled = vi.fn();
    document.body.addEventListener("image-lightbox-close", bubbled, { once: true });
    await click(".close");
    expect(page.closed).toHaveBeenCalledOnce();
    expect(bubbled).toHaveBeenCalledOnce();
    await until(() => expect(document.querySelector("dialog")).toBeNull());
    expect(document.activeElement).toBe(opener);
  });

  it("closes on Escape", async () => {
    await open(PICTURE);
    find("dialog").dispatchEvent(new Event("cancel", { cancelable: true }));
    expect(page.closed).toHaveBeenCalledOnce();
  });

  it("opens again when that is asked for before the page has noticed the closing", async () => {
    await open(PICTURE);
    const closed = find("dialog");
    press("Escape");
    expect(page.closed).toHaveBeenCalledOnce();
    page.item.set({ ...PICTURE });
    await until(() => expect(find("dialog")).not.toBe(closed));
    expect(find<HTMLDialogElement>("dialog").open).toBe(true);
    press("Escape");
    await until(() => expect(missing("dialog")).toBe(true));
  });

  it("names a picture without a title", async () => {
    await open({ src: PICTURE.src, title: " " });
    expect(dialogLabel()).toBe("Image preview: Image");
  });

  it("takes the zoom keys only while they do something", async () => {
    await open(PICTURE);
    const zoomIn = '[aria-label="Zoom in"]';
    expect(find(zoomIn).getAttribute("aria-disabled")).toBe("true");
    expect(press("+", find(zoomIn)).defaultPrevented).toBe(false);
    await loadPicture();
    expect(find(zoomIn).getAttribute("aria-disabled")).toBe("false");

    for (const modifier of ["ctrlKey", "metaKey", "altKey"]) {
      const event = new KeyboardEvent("keydown", {
        key: "=",
        bubbles: true,
        cancelable: true,
        [modifier]: true,
      });
      find(zoomIn).dispatchEvent(event);
      expect(event.defaultPrevented, modifier).toBe(false);
    }
    expect(press("=", find(zoomIn)).defaultPrevented).toBe(true);
    await settle();
    const larger = Number.parseInt(zoomLevel() ?? "", 10);
    expect(larger).toBeGreaterThan(100);
    expect(picture().classList).toContain("zoomed");
    press("+", find(zoomIn));
    await settle();
    expect(Number.parseInt(zoomLevel() ?? "", 10)).toBeGreaterThan(larger);
    press("-", find(zoomIn));
    await settle();
    expect(zoomLevel()).toBe(`${larger}%`);
    press("0", find(zoomIn));
    await settle();
    expect(zoomLevel()).toBe("100%");

    picture().dispatchEvent(new Event("error"));
    await settle();
    expect(find(zoomIn).getAttribute("aria-disabled")).toBe("true");
  });

  it("enlarges and resets with a double click", async () => {
    await open(PICTURE);
    await loadPicture();
    const doubleClick = () =>
      picture().dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true }));
    doubleClick();
    await settle();
    expect(zoomLevel()).toBe("250%");
    doubleClick();
    await settle();
    expect(zoomLevel()).toBe("100%");
  });

  it("moves an enlarged picture with Shift and the arrow keys", async () => {
    await open(PICTURE);
    await loadPicture();
    const pan = async (key: string, init: KeyboardEventInit = {}) => {
      const event = new KeyboardEvent("keydown", {
        key,
        shiftKey: true,
        bubbles: true,
        cancelable: true,
        ...init,
      });
      find(".close").dispatchEvent(event);
      await settle();
      return event.defaultPrevented;
    };
    expect(await pan("ArrowRight")).toBe(false);
    expect(placement()).toEqual({ scale: 1, x: 0, y: 0 });
    press("=", find(".close"));
    await settle();
    // The same way on the screen at every size.
    const step = 48 / placement().scale;
    for (const [key, x, y] of [
      ["ArrowRight", step, 0],
      ["ArrowDown", step, step],
      ["ArrowLeft", 0, step],
      ["ArrowUp", 0, 0],
    ] as const) {
      expect(await pan(key)).toBe(true);
      expect(placement().x).toBeCloseTo(x);
      expect(placement().y).toBeCloseTo(y);
    }
    expect(await pan("ArrowRight", { metaKey: true })).toBe(false);
    expect(placement().x).toBeCloseTo(0);
  });

  it("zooms with the wheel, up to four times, once there is a picture", async () => {
    await open(PICTURE);
    const wheel = async (deltaY: number) => {
      const event = new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true });
      picture().dispatchEvent(event);
      await settle();
      return event.defaultPrevented;
    };
    expect(await wheel(-100)).toBe(false);
    await loadPicture();
    expect(await wheel(-100)).toBe(true);
    expect(zoomLevel()).toBe("111%");
    for (let step = 0; step < 18; step += 1) {
      await wheel(-100);
    }
    expect(zoomLevel()).toBe("400%");
    expect(find('[aria-label="Zoom in"]').getAttribute("aria-disabled")).toBe("true");
    for (let step = 0; step < 18; step += 1) {
      await wheel(100);
    }
    expect(zoomLevel()).toBe("100%");
    expect(find('[aria-label="Zoom out"]').getAttribute("aria-disabled")).toBe("true");
  });

  it("follows the pointer only while the picture is enlarged", async () => {
    await open(PICTURE);
    await loadPicture();
    const drag = async () => {
      pointer(picture(), "pointerdown", { clientX: 100, clientY: 100 });
      pointer(document, "pointermove", { clientX: 160, clientY: 70 });
      pointer(document, "pointerup", { clientX: 160, clientY: 70 });
      await settle();
    };
    await drag();
    expect(placement()).toEqual({ scale: 1, x: 0, y: 0 });
    await click('[aria-label="Zoom in"]');
    await drag();
    const { scale, x, y } = placement();
    expect(x).toBeCloseTo(60 / scale);
    expect(y).toBeCloseTo(-30 / scale);
    pointer(document, "pointermove", { clientX: 300, clientY: 300 });
    await settle();
    expect(placement().x).toBeCloseTo(x);
    await click('[aria-label="Reset zoom"]');
    expect(placement()).toEqual({ scale: 1, x: 0, y: 0 });
  });

  it("stops the zoom animation when the system asks for less motion", async () => {
    await open(PICTURE);
    await loadPicture();
    await click('[aria-label="Zoom in"]');
    expect(picture().style.transition).toContain("200ms");
    dom.setMedia(true);
    await click('[aria-label="Zoom in"]');
    expect(picture().style.transition).toContain("0ms");
    expect(picture().style.transition).not.toContain("200ms");
    dom.setMedia(false);
    await click('[aria-label="Zoom out"]');
    expect(picture().style.transition).toContain("200ms");
  });

  it("lets go of the page when it closes", async () => {
    const added = vi.spyOn(document, "addEventListener");
    const removed = vi.spyOn(document, "removeEventListener");
    const pointerTypes = (spy: typeof added | typeof removed) =>
      spy.mock.calls.map(([type]) => type).filter((type) => type.startsWith("pointer"));
    await open(PICTURE);
    await loadPicture();
    const image = picture();
    expect(pointerTypes(added)).toContain("pointermove");
    await click(".close");
    await until(() => expect(document.querySelector("dialog")).toBeNull());
    expect(pointerTypes(removed).toSorted()).toEqual(pointerTypes(added).toSorted());
    expect(image.style.transform).toBe("");
  });

  it("ignores the events of a picture that is no longer on the page", async () => {
    await open(PICTURE);
    const image = picture();
    const element = document.querySelector("openclaw-image-lightbox")!;
    const parent = element.parentElement!;
    element.remove();
    image.dispatchEvent(new Event("load"));
    parent.append(element);
    await settle();
    expect(image.style.transform).toBe("");
    expect(find('[aria-label="Zoom in"]').getAttribute("aria-disabled")).toBe("true");
    await loadPicture();
    expect(find('[aria-label="Zoom in"]').getAttribute("aria-disabled")).toBe("false");
    expect(fetchImage).not.toHaveBeenCalled();
  });

  it("closes on a click beside the picture only", async () => {
    await open(PICTURE);
    const stage = find(".stage");
    const slide = find(".slide");
    Object.defineProperty(document, "elementFromPoint", {
      configurable: true,
      value: () => stage,
    });
    const at = (pointerId: number, xy: number) => ({ pointerId, clientX: xy, clientY: xy });
    try {
      pointer(picture(), "pointerdown", at(1, 0));
      pointer(stage, "pointerup", at(1, 0));
      pointer(stage, "pointerdown", at(2, 10));
      pointer(stage, "pointerup", at(2, 30));
      expect(page.closed).not.toHaveBeenCalled();
      pointer(slide, "pointerdown", at(3, 10));
      pointer(stage, "pointerup", at(3, 10));
      expect(page.closed).toHaveBeenCalledOnce();
    } finally {
      Reflect.deleteProperty(document, "elementFromPoint");
    }
  });

  it.each([false, true])(
    "keeps the zoom while a sharper picture loads (retry: %s)",
    async (retry) => {
      const full = createDeferred<ImageLightboxItem | null>();
      stubDecoder();
      const sharp = { src: "blob:original", title: "Screenshot", release: vi.fn() };
      const loadDisplayImage = vi.fn<() => Promise<ImageLightboxItem | null>>();
      if (retry) {
        loadDisplayImage.mockRejectedValueOnce(new Error("Not now")).mockResolvedValueOnce(sharp);
      } else {
        loadDisplayImage.mockReturnValue(full.promise);
      }
      await open({ src: "blob:preview", title: "Screenshot", loadDisplayImage });
      const image = picture();
      await loadPicture();
      picture().dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      await patch({ title: "Renamed screenshot" });
      expect(image.alt).toBe("Renamed screenshot");
      expect(loadDisplayImage).toHaveBeenCalledOnce();
      expect(image.src).toBe("blob:preview");
      if (retry) {
        await until(() =>
          expect(find(".quality").textContent).toContain(
            "Couldn’t load a sharper image. Try again.",
          ),
        );
        await click(".quality button");
      } else {
        full.resolve(sharp);
      }
      await until(() => expect(picture().src).toBe("blob:original"));
      await loadPicture();
      expect(picture()).toBe(image);
      expect(zoomLevel()).toBe("250%");
      expect(missing(".quality")).toBe(true);
      await click(".close");
      await until(() => expect(sharp.release).toHaveBeenCalledOnce());
    },
  );

  it("links to a picture on another host and never asks for it itself", async () => {
    await open({ src: "https://images.example.org/photo.jpg", title: "Photo" });
    const link = find<HTMLAnchorElement>("a.external");
    expect(link).toMatchObject({ href: "https://images.example.org/photo.jpg", target: "_blank" });
    expect(link.rel).toContain("noreferrer");
    expect(link.getAttribute("aria-label")).toBe("Open in new tab");
    expect(fetchImage).not.toHaveBeenCalled();
    await patch({ src: new URL("/api/chat/media/photo/thumbnail", location.href).href });
    expect(missing("a.external")).toBe(true);
  });
});

describe("gallery", () => {
  const items = ["first", "second"].map((title) => ({
    src: `https://example.com/${title}.png`,
    title,
  }));
  const [first, second] = items as [ImageLightboxItem, ImageLightboxItem];

  it("moves with the buttons and the arrow keys", async () => {
    stubDecoder();
    await open({ ...first, gallery: { index: 0, items: items.map((item) => async () => item) } });
    await loadPicture();
    expect(find(".counter").textContent?.trim()).toBe("1 / 2");
    expect(find(".previous").getAttribute("aria-disabled")).toBe("true");
    expect(press("ArrowRight", find(".close")).defaultPrevented).toBe(true);
    await until(() => expect(picture().src).toBe(second.src));
    expect(dialogLabel()).toBe("Image preview: second");
    expect(find(".counter").textContent?.trim()).toBe("2 / 2");
    expect(find(".next").getAttribute("aria-disabled")).toBe("true");
    press("ArrowLeft", find(".close"));
    await until(() => expect(picture().src).toBe(first.src));
    find(".next").click();
    await until(() => expect(picture().src).toBe(second.src));
  });

  it("hears the arrow keys before the picture does, but not with Shift", async () => {
    stubDecoder();
    await open({ ...first, gallery: { index: 0, items: items.map((item) => async () => item) } });
    await loadPicture();
    const image = picture();
    image.addEventListener("keydown", (event) => event.stopPropagation());
    const shifted = new KeyboardEvent("keydown", {
      key: "ArrowRight",
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    image.dispatchEvent(shifted);
    await settle();
    expect(shifted.defaultPrevented).toBe(false);
    expect(image.src).toBe(first.src);
    expect(press("ArrowRight", image).defaultPrevented).toBe(true);
    await until(() => expect(image.src).toBe(second.src));
  });

  it("shows the next picture at its normal size, and enlarges that one too", async () => {
    stubDecoder();
    await open({ ...first, gallery: { index: 0, items: items.map((item) => async () => item) } });
    await loadPicture();
    const image = picture();
    await click('[aria-label="Zoom in"]');
    expect(image.classList).toContain("zoomed");
    find(".next").click();
    await until(() => expect(picture().src).toBe(second.src));
    expect(picture()).toBe(image);
    expect(zoomLevel()).toBe("100%");
    expect(image.style.transform).toBe("");
    expect(find('[aria-label="Zoom in"]').getAttribute("aria-disabled")).toBe("true");
    await loadPicture();
    await click('[aria-label="Zoom in"]');
    expect(zoomLevel()).toBe("135%");
  });

  describe("with fingers", () => {
    const touch = { pointerType: "touch", clientY: 100 };
    const slideOffset = () => find(".slide").style.transform;

    beforeEach(async () => {
      stubDecoder();
      await open({ ...first, gallery: { index: 0, items: items.map((item) => async () => item) } });
      await loadPicture();
    });

    async function swipe(from: number, to: number, end = "pointerup") {
      pointer(picture(), "pointerdown", { ...touch, clientX: from });
      pointer(picture(), "pointermove", { ...touch, clientX: (from + to) / 2 });
      pointer(picture(), "pointermove", { ...touch, clientX: to });
      const dragged = slideOffset();
      pointer(picture(), end, { ...touch, clientX: to });
      await settle();
      return dragged;
    }

    it("swipes to the next picture, not with a short or a cancelled one", async () => {
      expect(await swipe(200, 160)).toBe("translateX(-40px)");
      expect(await swipe(200, 100, "pointercancel")).toBe("translateX(-100px)");
      expect(slideOffset()).toBe("");
      expect(find(".counter").textContent?.trim()).toBe("1 / 2");
      // Nothing comes before the first picture.
      expect(await swipe(100, 200)).toBe("translateX(20px)");
      expect(find(".counter").textContent?.trim()).toBe("1 / 2");
      expect(await swipe(200, 100)).toBe("translateX(-100px)");
      await until(() => expect(picture().src).toBe(second.src));
      expect(slideOffset()).toBe("");
    });

    it("moves an enlarged picture instead of swiping", async () => {
      await click('[aria-label="Zoom in"]');
      expect(await swipe(200, 100)).toBe("");
      const { scale, x } = placement();
      expect(x).toBeCloseTo(-100 / scale);
      expect(find(".counter").textContent?.trim()).toBe("1 / 2");
    });

    it("enlarges with two fingers and gives up the swipe that the first one began", async () => {
      pointer(picture(), "pointerdown", { ...touch, clientX: 200 });
      pointer(picture(), "pointermove", { ...touch, clientX: 180 });
      expect(slideOffset()).toBe("translateX(-20px)");
      const other = { ...touch, pointerId: 2, isPrimary: false };
      pointer(picture(), "pointerdown", { ...other, clientX: 240 });
      expect(slideOffset()).toBe("");
      pointer(picture(), "pointermove", { ...touch, clientX: 80 });
      pointer(picture(), "pointermove", { ...other, clientX: 340 });
      pointer(picture(), "pointerup", { ...other, clientX: 340 });
      pointer(picture(), "pointerup", { ...touch, clientX: 80 });
      await settle();
      expect(slideOffset()).toBe("");
      // 200 px further apart, at 0.3 for 80 px.
      expect(zoomLevel()).toBe("175%");
      expect(find(".counter").textContent?.trim()).toBe("1 / 2");
      // The fingers are gone, so that the next swipe works again.
      await click('[aria-label="Reset zoom"]');
      await swipe(200, 100);
      await until(() => expect(picture().src).toBe(second.src));
    });

    it("is not half of a double tap after a swipe", async () => {
      await swipe(200, 160);
      picture().dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      await settle();
      expect(zoomLevel()).toBe("100%");
    });
  });

  it("ignores the other direction while one item loads", async () => {
    stubDecoder();
    const next = createDeferred<ImageLightboxItem | null>();
    const previous = vi.fn(async () => first);
    const pending = vi.fn(() => next.promise);
    await open({
      src: "blob:middle",
      title: "Middle",
      gallery: { index: 1, items: [previous, async () => null, pending] },
    });
    find(".next").click();
    find(".previous").click();
    await until(() => expect(pending).toHaveBeenCalledOnce());
    expect(previous).not.toHaveBeenCalled();
    expect(picture().src).toBe("blob:middle");
    next.resolve(second);
    await until(() => expect(picture().src).toBe(second.src));
  });

  it("says when an item cannot be loaded and stays where it is", async () => {
    await open({
      ...first,
      gallery: { index: 0, items: [async () => first, () => Promise.reject(new Error("Gone"))] },
    });
    find(".next").click();
    await until(() => expect(find("[role=alert]").textContent).toBeTruthy());
    expect(picture().src).toBe(first.src);
  });

  it("shows the files of a preview, markdown formatted and everything else as text", async () => {
    stubDecoder();
    const opener = document.getElementById("opener")!;
    const documents = [
      {
        src: "",
        title: "notes.md",
        document: { contents: "# Notes\n\n<img src=x onerror=boom()>" },
      },
      { src: "", title: "server.log", document: { contents: "line one\nline two" } },
    ];
    await open({
      ...first,
      gallery: {
        index: 0,
        filePreview: { initial: first, returnFocusTarget: opener },
        items: [async () => first, ...documents.map((item) => async () => item)],
      },
    });
    find(".next").click();
    await until(() => expect(find(".document h1").textContent).toBe("Notes"));
    expect(missing(".document [onerror]")).toBe(true);
    expect(missing(".zoom-controls")).toBe(true);
    expect(missing(".download")).toBe(true);
    expect(dialogLabel()).toBe("notes.md");
    find(".next").click();
    await until(() => expect(find(".document pre").textContent).toBe("line one\nline two"));
  });
});

describe("videos", () => {
  const clip: ImageLightboxItem = {
    kind: "video",
    src: "https://example.com/demo.mp4?playback=1",
    originalSrc: "https://example.com/demo.mp4",
    title: "Demo clip",
  };

  it("plays, links to the original and keeps the focus in the viewer", async () => {
    await open(clip);
    await until(() => find("a.open-original[href]"));
    const video = find<HTMLVideoElement>("video");
    expect(video.getAttribute("src")).toBe(clip.src);
    expect(video.controls).toBe(true);
    expect(missing(".zoom-controls")).toBe(true);
    expect(fetchImage).not.toHaveBeenCalled();
    const original = find<HTMLAnchorElement>(".open-original");
    expect(original.href).toBe(clip.originalSrc);
    const close = find(".close");
    expect(close.getAttribute("aria-label")).toBe("Close video preview");
    original.focus();
    press("Tab", original);
    expect(document.activeElement).toBe(close);
    close.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true, cancelable: true }),
    );
    expect(document.activeElement).toBe(original);
    await patch({ title: "Renamed video" });
    expect(find("video")).toBe(video);
    expect(video.getAttribute("aria-label")).toBe("Renamed video");
    expect(dialogLabel()).toBe("Video preview: Renamed video");
  });

  it("leaves the arrow keys to the player", async () => {
    await open({ ...clip, gallery: { index: 0, items: [async () => clip, async () => clip] } });
    expect(press("ArrowRight", find("video")).defaultPrevented).toBe(false);
    expect(press("ArrowRight", find(".close")).defaultPrevented).toBe(true);
  });

  it.each(["shown", "failed", "closed"])("handles a late original link: %s", async (outcome) => {
    const original = createDeferred<Blob>();
    fetchImage.mockResolvedValue({ ok: true, blob: () => original.promise });
    await open({
      ...clip,
      originalSrc: "data:image/png;base64,cG5n",
      gallery: { index: 0, items: [async () => null, async () => null] },
    });
    const link = find<HTMLAnchorElement>(".open-original");
    expect(link.getAttribute("aria-disabled")).toBe("true");
    expect(link.hasAttribute("href")).toBe(false);
    expect(link.tabIndex).toBe(-1);
    if (outcome === "failed") {
      original.reject(new Error("Original unavailable"));
      await until(() => expect(missing(".open-original")).toBe(true));
      expect(find("video").isConnected).toBe(true);
      return;
    }
    if (outcome === "closed") {
      await click(".close");
      original.resolve(new Blob(["png"], { type: "image/png" }));
      await settle();
      expect(createObjectUrl).not.toHaveBeenCalled();
      return;
    }
    original.resolve(new Blob(["png"], { type: "image/png" }));
    await until(() =>
      expect(find(".open-original").getAttribute("href")).toBe("blob:lightbox-original"),
    );
    await click(".close");
    await until(() =>
      expect(revokeObjectUrl).toHaveBeenCalledExactlyOnceWith("blob:lightbox-original"),
    );
  });

  it("shows no link for a single video before its original is there", async () => {
    const original = createDeferred<Blob>();
    fetchImage.mockResolvedValue({ ok: true, blob: () => original.promise });
    await open({ ...clip, originalSrc: "data:image/png;base64,cG5n" });
    const video = find("video");
    expect(missing(".open-original")).toBe(true);
    await patch({ title: "Renamed while loading" });
    expect(find("video")).toBe(video);
    expect(video.getAttribute("aria-label")).toBe("Renamed while loading");
    expect(fetchImage).toHaveBeenCalledOnce();
    original.resolve(new Blob(["png"], { type: "image/png" }));
    await until(() =>
      expect(find(".open-original").getAttribute("href")).toBe("blob:lightbox-original"),
    );
  });

  it("drops the original of a video that was replaced", async () => {
    const original = createDeferred<Blob>();
    fetchImage.mockResolvedValue({ ok: true, blob: () => original.promise });
    await open({ ...clip, originalSrc: "data:image/png;base64,cG5n" });
    await patch({ originalSrc: "https://example.com/replacement.mp4" });
    original.resolve(new Blob(["png"], { type: "image/png" }));
    await until(() =>
      expect(find<HTMLAnchorElement>(".open-original").href).toBe(
        "https://example.com/replacement.mp4",
      ),
    );
    expect(createObjectUrl).not.toHaveBeenCalled();
  });

  it("turns a picture into a player and back", async () => {
    await open(PICTURE);
    await loadPicture();
    const image = picture();
    const disconnect = vi.fn();
    const connectVideo = vi.fn(() => disconnect);
    await patch({ kind: "video", connectVideo });
    const video = find("video");
    expect(connectVideo).toHaveBeenCalledExactlyOnceWith(video, expect.any(Function), false);
    expect(image.isConnected).toBe(false);
    image.dispatchEvent(new Event("load"));
    image.dispatchEvent(new Event("error"));
    await settle();
    expect(image.style.transform).toBe("");

    await patch({ kind: "image" });
    expect(disconnect).toHaveBeenCalledOnce();
    expect(video.isConnected).toBe(false);
    await loadPicture();
    expect(find('[aria-label="Zoom in"]').getAttribute("aria-disabled")).toBe("false");
  });

  it("replaces the connection of a player and ends it before closing", async () => {
    const order: string[] = [];
    const connect = (name: string) =>
      vi.fn(() => {
        order.push(`connect ${name}`);
        return () => void order.push(`disconnect ${name}`);
      });
    const connectVideo = connect("one");
    await open({ kind: "video", src: "", title: "Clip", connectVideo });
    const video = find("video");
    await patch({ title: "Renamed" });
    expect(order).toEqual(["connect one"]);
    await patch({ connectVideo: connect("two") });
    expect(find("video")).toBe(video);
    page.closed.mockImplementationOnce(() => order.push("closed") as never);
    await click(".close");
    expect(order).toEqual([
      "connect one",
      "disconnect one",
      "connect two",
      "disconnect two",
      "closed",
    ]);
  });
});

describe("download", () => {
  const clicks = () =>
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

  it.each([
    ["blob:original-svg", "image/svg+xml", "application/octet-stream", "parcel flow.svg"],
    ["blob:safe-png", "image/png", "image/png", "parcel flow.png"],
    ["blob:untrusted-html", "text/html", undefined, undefined],
  ] as const)("saves only bytes that cannot run: %s", async (src, type, savedType, name) => {
    fetchImage.mockResolvedValue({ ok: true, blob: async () => new Blob(["image"], { type }) });
    await open({ src, title: "parcel flow.svg" });
    expect(fetchImage).not.toHaveBeenCalled();
    const saved = clicks();
    await click(".download");
    await until(() => expect(find(".download").hasAttribute("aria-busy")).toBe(false));
    expect(fetchImage).toHaveBeenCalledExactlyOnceWith(src);
    expect(createObjectUrl).toHaveBeenCalledTimes(savedType ? 1 : 0);
    expect(saved).toHaveBeenCalledTimes(savedType ? 1 : 0);
    if (savedType) {
      expect(createObjectUrl.mock.calls[0]?.[0]).toHaveProperty("type", savedType);
      expect(saved.mock.contexts[0]).toHaveProperty("download", name);
    }
  });

  it("reads the original once and keeps the focus meanwhile", async () => {
    const original = createDeferred<Blob>();
    const readOriginalBlob = vi.fn(() => original.promise);
    await open({ ...PICTURE, src: "blob:preview", readOriginalBlob });
    const saved = clicks();
    const download = find(".download");
    download.focus();
    await click(".download");
    await click(".download");
    expect(readOriginalBlob).toHaveBeenCalledOnce();
    expect(download.getAttribute("aria-busy")).toBe("true");
    expect(document.activeElement).toBe(download);
    original.resolve(new Blob(["original"], { type: "image/png" }));
    await until(() => expect(saved).toHaveBeenCalledOnce());
    expect(download.hasAttribute("aria-busy")).toBe(false);
    expect(fetchImage).not.toHaveBeenCalled();
  });

  it.each(["alone", "gallery"])("asks for the original of what it shows: %s", async (source) => {
    const originalSrc = "https://example.com/first.png";
    const next = { src: "https://example.com/next.png", title: "Next" };
    stubDecoder();
    await open({
      ...PICTURE,
      src: "blob:preview",
      originalSrc,
      gallery:
        source === "gallery"
          ? { index: 0, items: [async () => null, async () => next] }
          : undefined,
    });
    if (source === "gallery") {
      find(".next").click();
      await until(() => expect(picture().src).toBe(next.src));
    }
    expect(fetchImage).not.toHaveBeenCalled();
    const saved = clicks();
    await click(".download");
    await until(() => expect(saved).toHaveBeenCalledOnce());
    expect(fetchImage).toHaveBeenCalledExactlyOnceWith(
      source === "gallery" ? next.src : originalSrc,
    );
  });

  it.each(["open", "closed", "reopened"])(
    "reports a failure only in its viewer: %s",
    async (state) => {
      const original = createDeferred<Blob>();
      await open({ ...PICTURE, readOriginalBlob: () => original.promise });
      await click(".download");
      if (state !== "open") {
        await click(".close");
      }
      if (state === "reopened") {
        await open({ ...PICTURE });
        expect(find(".download").getAttribute("aria-busy")).toBeNull();
      }
      original.reject(new Error("Image unavailable"));
      await settle();
      const messages = TestBed.inject(ToastService)
        .entries()
        .map((entry) => entry.options.message);
      expect(messages).toEqual(
        state === "open" ? ["Couldn’t download this image. Try again."] : [],
      );
    },
  );
});

it("uses the dialog element of the app", async () => {
  await open(PICTURE);
  expect(find("openclaw-modal-dialog")).toBeInstanceOf(ModalDialogElement);
});
