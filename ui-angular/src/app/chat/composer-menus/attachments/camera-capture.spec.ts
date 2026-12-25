import { runInInjectionContext, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { createPageInjector } from "../../../core/adapters/testing/gateway-fixture";
import { createCameraCapture } from "./camera-capture";

// Port of ui/src/pages/chat/components/chat-camera-capture.test.ts.

function media(deviceId = "front") {
  const track = Object.assign(new EventTarget(), {
    readyState: "live",
    getSettings: () => ({ deviceId }),
    stop: vi.fn(() => {
      track.readyState = "ended";
    }),
  });
  return { track, stream: { getTracks: () => [track], getVideoTracks: () => [track] } };
}
type CameraStream = ReturnType<typeof media>["stream"];

describe("composer camera capture", () => {
  const restorers: (() => void)[] = [];
  let getUserMedia: Mock<(constraints: MediaStreamConstraints) => Promise<CameraStream>>;
  let enumerateDevices: Mock;
  let play: Mock<() => Promise<void>>;
  const createObjectURL = vi.fn(() => "blob:camera-test");
  const revokeObjectURL = vi.fn();

  function replaceProperty(target: object, key: PropertyKey, value: unknown) {
    const original = Object.getOwnPropertyDescriptor(target, key);
    Object.defineProperty(target, key, { configurable: true, value });
    restorers.push(() =>
      original ? Object.defineProperty(target, key, original) : Reflect.deleteProperty(target, key),
    );
  }

  beforeEach(() => {
    vi.stubGlobal("isSecureContext", true);
    replaceProperty(URL, "createObjectURL", createObjectURL);
    replaceProperty(URL, "revokeObjectURL", revokeObjectURL);
    getUserMedia = vi.fn<(constraints: MediaStreamConstraints) => Promise<CameraStream>>();
    enumerateDevices = vi.fn(async () => []);
    replaceProperty(navigator, "mediaDevices", { getUserMedia, enumerateDevices });
    play = vi.fn(async () => undefined);
  });

  afterEach(() => {
    for (const restore of restorers.splice(0).toReversed()) {
      restore();
    }
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  function setup() {
    const disabled = signal(false);
    const readSignal = signal<AbortSignal | undefined>(new AbortController().signal);
    const targets = { capture: vi.fn(), upload: vi.fn(), nativeCapture: vi.fn() };
    const injector = createPageInjector();
    const camera = runInInjectionContext(injector, () =>
      createCameraCapture({ disabled, readSignal, targets: () => targets }),
    );
    const createVideo = () => {
      const element = document.createElement("video");
      element.play = play;
      let source: unknown = null;
      Object.defineProperties(element, {
        videoWidth: { value: 640 },
        videoHeight: { value: 480 },
        srcObject: {
          get: () => source,
          set: (next: unknown) => {
            source = next;
          },
        },
      });
      return element;
    };
    let video: HTMLVideoElement | undefined;
    let detach: (() => void) | undefined;
    /** Renders as the view does: the video is there until the photo shows. */
    const settle = async () => {
      for (let turn = 0; turn < 12; turn++) {
        TestBed.tick();
        const view = camera.view();
        if (view && view.photoUrl === null && !video) {
          video = createVideo();
          detach = camera.attachVideo(video);
        } else if (video && (!view || view.photoUrl !== null)) {
          detach?.();
          video = undefined;
        }
        await Promise.resolve();
      }
    };
    const press = async (label: string) => {
      const view = camera.view();
      const action = [
        ...(view?.alternatives ?? []),
        ...(view ? [view.secondary, view.primary] : []),
      ].find((entry) => entry.label === label);
      expect(action).toMatchObject({ label, disabled: false });
      action?.run();
      await settle();
    };
    return {
      camera,
      disabled,
      readSignal,
      targets,
      injector,
      settle,
      press,
      video: () => video,
      show: async () => {
        camera.show();
        await settle();
      },
    };
  }

  function encodeFrames() {
    replaceProperty(HTMLCanvasElement.prototype, "getContext", () => ({ drawImage: vi.fn() }));
    return vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) => {
      callback(new Blob(["camera frame"], { type: "image/jpeg" }));
    });
  }

  it.each(["cancel", "abort", "retarget", "disable", "destroy", "pagehide"] as const)(
    "requests the camera on demand and releases it on %s",
    async (action) => {
      const page = setup();
      const scope = new AbortController();
      page.readSignal.set(scope.signal);
      const capture = media();
      getUserMedia.mockResolvedValue(capture.stream);
      expect(getUserMedia).not.toHaveBeenCalled();
      page.camera.show();
      expect(getUserMedia).toHaveBeenCalledWith({
        audio: false,
        video: { facingMode: { ideal: "environment" } },
      });
      page.camera.show();
      expect(getUserMedia).toHaveBeenCalledOnce();
      expect(page.camera.view()).toMatchObject({ stage: "requesting", busy: true });
      await page.settle();
      expect(page.camera.view()).toMatchObject({
        stage: "live",
        primary: { label: "Capture", disabled: false },
      });
      const actions = {
        cancel: () => page.camera.view()?.secondary.run(),
        abort: () => scope.abort(),
        retarget: () => page.readSignal.set(new AbortController().signal),
        disable: () => page.disabled.set(true),
        destroy: () => page.injector.destroy(),
        pagehide: () => window.dispatchEvent(new Event("pagehide")),
      };
      actions[action]();
      await page.settle();
      expect(capture.track.stop).toHaveBeenCalledOnce();
      expect(page.targets.capture).not.toHaveBeenCalled();
      expect(page.camera.view()).toBeNull();
    },
  );

  it("disposes a late permission grant without replacing a reopened preview", async () => {
    const oldCamera = media("old");
    const newCamera = media("new");
    const pending = Promise.withResolvers<CameraStream>();
    getUserMedia.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(newCamera.stream);
    const page = setup();
    await page.show();
    await page.press("Cancel");
    await page.show();
    pending.resolve(oldCamera.stream);
    await page.settle();
    expect(oldCamera.track.stop).toHaveBeenCalledOnce();
    expect(newCamera.track.stop).not.toHaveBeenCalled();
    expect(page.video()?.srcObject).toBe(newCamera.stream);
  });

  it.each([
    [
      "NotFoundError",
      "Couldn’t find a camera to use. Check that your camera is connected, or select Upload photo.",
      "Upload photo",
    ],
    [
      "SecurityError",
      "Couldn’t access your camera. Check camera access in your browser and system settings, then try again.",
      "Use device camera",
    ],
    [
      "NotReadableError",
      "Couldn’t start the camera preview. Try again or select Upload photo.",
      "Use device camera",
    ],
  ])("reports %s and offers explicit recovery (%s, %s)", async (name, copy, action) => {
    getUserMedia.mockRejectedValue(new DOMException("camera error", name));
    const page = setup();
    await page.show();
    expect(page.camera.view()).toMatchObject({
      notice: { role: "alert", text: copy },
      primary: { label: "Try again", disabled: false },
    });
    await page.press(action);
    const target = action === "Upload photo" ? page.targets.upload : page.targets.nativeCapture;
    expect(target).toHaveBeenCalledOnce();
    expect(page.camera.view()).toBeNull();
  });

  it("does not open a native picker for a replaced draft", async () => {
    vi.stubGlobal("isSecureContext", false);
    const page = setup();
    await page.show();
    const view = page.camera.view();
    expect(view?.primary.label).toBe("Use device camera");
    page.readSignal.set(new AbortController().signal);
    view?.primary.run();
    expect(page.targets.nativeCapture).not.toHaveBeenCalled();
    await page.settle();
    expect(page.camera.view()).toBeNull();
  });

  it("opens the camera of an Android phone at once", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Android Chrome/153.0.0.0 Mobile Safari/537.36",
    );
    const page = setup();
    await page.show();
    expect(page.targets.nativeCapture).toHaveBeenCalledOnce();
    expect(page.camera.view()).toBeNull();
    page.disabled.set(true);
    await page.show();
    expect(page.targets.nativeCapture).toHaveBeenCalledOnce();
  });

  it("keeps a stopped-camera error when an old play promise finishes", async () => {
    const playing = Promise.withResolvers<void>();
    play.mockReturnValue(playing.promise);
    const capture = media();
    getUserMedia.mockResolvedValue(capture.stream);
    const page = setup();
    await page.show();
    capture.track.dispatchEvent(new Event("ended"));
    playing.resolve();
    await page.settle();
    expect(page.camera.view()?.notice).toMatchObject({
      role: "alert",
      text: "The camera feed isn’t available. Try again or select Upload photo.",
    });
    expect(capture.track.stop).toHaveBeenCalledOnce();
  });

  it("switches cameras only after stopping the previous stream", async () => {
    const front = media("front");
    const back = media("back");
    enumerateDevices.mockResolvedValue([
      { kind: "videoinput", deviceId: "front", label: "Front camera" },
      { kind: "videoinput", deviceId: "back", label: "" },
      { kind: "audioinput", deviceId: "mic", label: "Microphone" },
    ]);
    getUserMedia.mockResolvedValueOnce(front.stream).mockImplementationOnce(async () => {
      expect(front.track.stop).toHaveBeenCalledOnce();
      return back.stream;
    });
    const page = setup();
    await page.show();
    expect(page.camera.view()?.cameras).toEqual([
      { id: "front", label: "Front camera", selected: true },
      { id: "back", label: "Camera 2", selected: false },
    ]);
    page.camera.chooseCamera("back");
    await page.settle();
    expect(getUserMedia).toHaveBeenLastCalledWith({
      audio: false,
      video: { deviceId: { exact: "back" } },
    });
    expect(page.video()?.srcObject).toBe(back.stream);
  });

  it("revokes retaken previews and publishes the confirmed JPEG", async () => {
    encodeFrames();
    getUserMedia.mockResolvedValueOnce(media().stream).mockResolvedValueOnce(media().stream);
    const page = setup();
    await page.show();
    await page.press("Capture");
    expect(page.camera.view()?.photoUrl).toBe("blob:camera-test");
    await page.press("Retake");
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:camera-test");
    await page.press("Capture");
    await page.press("Use photo");
    expect(page.targets.capture).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        type: "image/jpeg",
        name: expect.stringMatching(/^camera-\d+\.jpg$/),
      }),
    );
    expect(revokeObjectURL).toHaveBeenCalledTimes(2);
  });

  it("ignores image encoding that finishes after the draft is replaced", async () => {
    let finish: BlobCallback | undefined;
    encodeFrames().mockImplementation((callback) => {
      finish = callback;
    });
    const capture = media();
    getUserMedia.mockResolvedValue(capture.stream);
    const page = setup();
    await page.show();
    await page.press("Capture");
    expect(capture.track.stop).toHaveBeenCalledOnce();
    page.readSignal.set(new AbortController().signal);
    finish?.(new Blob(["late"], { type: "image/jpeg" }));
    await page.settle();
    expect(page.targets.capture).not.toHaveBeenCalled();
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(page.camera.view()).toBeNull();
  });
});
