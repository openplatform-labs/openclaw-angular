import { createEnvironmentInjector, EnvironmentInjector } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import type { ImageLightboxItem } from "@ui/components/image-lightbox.types.ts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  createLightboxGallery,
  type LightboxGallery,
  type LightboxSelection,
} from "./lightbox-gallery";

// The cases of ui/src/components/image-lightbox-gallery.test.ts.

function imageItem(title: string) {
  return { src: `https://example.com/${title}.png`, title, release: vi.fn() };
}

let decode: ReturnType<typeof vi.fn<() => Promise<void>>>;
let gallery: LightboxGallery;
let destroy: () => void;

function expectSelection(current: ImageLightboxItem, fields: Partial<LightboxSelection>) {
  expect(gallery.peek().current).toBe(current);
  expect(gallery.peek()).toMatchObject(fields);
  expect(gallery.state()).toBe(gallery.peek());
}

beforeEach(() => {
  decode = vi.fn(async () => {});
  vi.stubGlobal(
    "Image",
    class {
      src = "";
      decode = decode;
    },
  );
  const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  let destroyed = false;
  destroy = () => {
    if (!destroyed) {
      destroyed = true;
      injector.destroy();
    }
  };
  gallery = injector.runInContext(() => createLightboxGallery());
});

afterEach(() => {
  destroy();
  vi.unstubAllGlobals();
});

it.each(["upgrade reset", "upgrade evict", "neighbor reset", "return pending", "return settled"])(
  "releases late items without replacing a newer selection: %s",
  async (action) => {
    const initial = imageItem("preview");
    const late = imageItem("original");
    const replacement = imageItem("replacement");
    const beyond = imageItem("beyond");
    const pending = createDeferred<ImageLightboxItem | null>();
    const load = vi.fn(() => pending.promise);
    const moving = action === "neighbor reset";
    const returning = action.startsWith("return");
    const preview = moving ? initial : { ...initial, loadDisplayImage: load };
    gallery.reset(
      {
        index: 0,
        items: [async () => preview, moving ? load : async () => replacement, async () => beyond],
      },
      preview,
    );
    const navigation = moving ? gallery.move(1) : undefined;
    await vi.waitFor(() => expect(load).toHaveBeenCalledOnce());
    if (moving) {
      expect(gallery.peek()).toMatchObject({ current: initial, busy: true });
    }
    if (returning) {
      expect(await gallery.move(1)).toBe(true);
      const back = action === "return pending" ? gallery.move(-1) : undefined;
      pending.resolve(late);
      if (back) {
        expect(await back).toBe(true);
      } else {
        await vi.waitFor(() => expect(decode).toHaveBeenCalledTimes(2));
        expectSelection(replacement, { index: 1 });
        expect(await gallery.move(-1)).toBe(true);
      }
      expect(gallery.peek().current).toBe(late);
      expect(load).toHaveBeenCalledOnce();
      return;
    }
    if (action === "upgrade evict") {
      expect(await gallery.move(1)).toBe(true);
      expect(await gallery.move(1)).toBe(true);
    } else {
      gallery.reset(undefined, replacement);
    }
    pending.resolve(late);
    if (navigation) {
      expect(await navigation).toBe(false);
    }
    await vi.waitFor(() => expect(late.release).toHaveBeenCalledOnce());
    expectSelection(action === "upgrade evict" ? beyond : replacement, {
      busy: false,
      failed: false,
    });
    destroy();
    await Promise.resolve();
    expect(late.release).toHaveBeenCalledOnce();
    expect(initial.release).not.toHaveBeenCalled();
    if (moving) {
      expect(replacement.release).not.toHaveBeenCalled();
    }
  },
);

it("asks a failed neighbour again and keeps the selection meanwhile", async () => {
  const initial = imageItem("initial");
  const broken = imageItem("broken");
  const recovered = imageItem("recovered");
  const load = vi
    .fn<() => Promise<ImageLightboxItem | null>>()
    .mockResolvedValueOnce(broken)
    .mockRejectedValueOnce(new Error("Image temporarily unavailable"))
    .mockResolvedValue(recovered);
  decode.mockRejectedValueOnce(new Error("Image decode failed"));
  gallery.reset({ index: 0, items: [async () => initial, load] }, initial);
  expect(load).not.toHaveBeenCalled();
  expect(await gallery.move(1)).toBe(false);
  expect(broken.release).toHaveBeenCalledOnce();
  expectSelection(initial, { failed: true });
  expect(await gallery.move(1)).toBe(false);
  expectSelection(initial, { index: 0, failed: true, busy: false });
  expect(await gallery.move(1)).toBe(true);
  expectSelection(recovered, { index: 1, failed: false });
  destroy();
  await vi.waitFor(() => expect(recovered.release).toHaveBeenCalledOnce());
  expect(broken.release).toHaveBeenCalledOnce();
  expect(initial.release).not.toHaveBeenCalled();
});

it("loads what is selected, reuses neighbours and releases the others", async () => {
  const images = ["previous", "initial", "next", "beyond", "farthest"].map(imageItem);
  const loads = images.map((item) => vi.fn(async () => item));
  const initial = images[1]!;
  gallery.reset({ index: 1, items: loads }, initial);
  await Promise.resolve();
  expect(loads.map((load) => load.mock.calls.length)).toEqual([0, 0, 0, 0, 0]);
  expect(decode).not.toHaveBeenCalled();
  for (const index of [2, 1, 2, 3, 2, 1]) {
    expect(await gallery.move(index - gallery.peek().index)).toBe(true);
    if (index === 1) {
      expect(gallery.peek().current?.src).toBe(initial.src);
    } else {
      expect(gallery.peek().current).toBe(images[index]);
    }
    expect(initial.release).not.toHaveBeenCalled();
  }
  expect(loads.map((load) => load.mock.calls.length)).toEqual([0, 1, 1, 1, 0]);
  await Promise.resolve();
  expect(images[3]!.release).toHaveBeenCalledOnce();
  destroy();
  await Promise.resolve();
  expect(images.map((image) => image.release.mock.calls.length)).toEqual([0, 1, 1, 1, 0]);
});
