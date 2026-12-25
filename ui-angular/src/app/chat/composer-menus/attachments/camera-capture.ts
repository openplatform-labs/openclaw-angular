import {
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
  type Signal,
} from "@angular/core";
import { registerChatCameraEnglish } from "@ui/i18n/locales/en-chat-camera.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { useNativeAttachmentCapture } from "@ui/pages/chat/components/chat-attachment-picker-policy.ts";
import type { IconName } from "../../../shared/ui/icons";

registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerChatCameraEnglish);

export type CameraStage = "closed" | "requesting" | "live" | "capturing" | "review" | "error";

export type CameraError =
  | "insecure"
  | "unsupported"
  | "permissionDenied"
  | "notFound"
  | "unavailable"
  | "stopped"
  | "captureFailed";

/** Read when the dialog opens. The photo goes to the draft that was current then. */
export interface CameraTargets {
  readonly capture: ((file: File) => void) | undefined;
  /** Opens the field for a picture. */
  readonly upload: (() => void) | undefined;
  /** Opens the camera of the device through a file field. */
  readonly nativeCapture: (() => void) | undefined;
}

export interface CameraAction {
  readonly label: string;
  readonly icon?: IconName;
  readonly disabled: boolean;
  run(): void;
}

export interface CameraView {
  readonly stage: Exclude<CameraStage, "closed">;
  readonly title: string;
  readonly hint: string;
  /** Asks for the camera or prepares the photo. */
  readonly busy: boolean;
  readonly notice:
    | { readonly role: "status"; readonly text: string }
    | { readonly role: "alert"; readonly title: string; readonly text: string }
    | null;
  /** An object URL, revoked with the photo. Null while the video shows. */
  readonly photoUrl: string | null;
  /** Empty when there is nothing to choose. */
  readonly cameras: readonly {
    readonly id: string;
    readonly label: string;
    readonly selected: boolean;
  }[];
  readonly canChooseCamera: boolean;
  /** The other ways to a picture. */
  readonly alternatives: readonly CameraAction[];
  /** Cancels, or takes the photo again. */
  readonly secondary: CameraAction;
  readonly primary: CameraAction;
}

export interface CameraCapture {
  readonly view: Signal<CameraView | null>;
  /** Asks for the camera, or opens the field of the device on Android. */
  show(): void;
  close(): void;
  chooseCamera(id: string): void;
  /** Sets the element of the preview. Call the result when it goes away. */
  attachVideo(video: HTMLVideoElement): () => void;
}

const errorOf = (error: unknown): CameraError => {
  const name = error instanceof DOMException || error instanceof Error ? error.name : "";
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return "permissionDenied";
    case "NotFoundError":
    case "OverconstrainedError":
      return "notFound";
    default:
      return "unavailable";
  }
};

const isLive = (video: HTMLVideoElement) => video.videoWidth > 0 && video.videoHeight > 0;

/**
 * Takes a photo with the camera of the computer. The camera runs only while its preview shows: a
 * photo, an error, another draft, another page and `disabled` stop it.
 *
 * Port of ui/src/pages/chat/components/chat-camera-capture.tsx without its dialog. Create it in an
 * injection context.
 */
export function createCameraCapture(options: {
  readonly disabled: Signal<boolean>;
  /** Aborted with the draft. Another signal belongs to another draft. */
  readonly readSignal: Signal<AbortSignal | undefined>;
  readonly targets: () => CameraTargets;
}): CameraCapture {
  const { disabled, readSignal, targets } = options;
  const stage = signal<CameraStage>("closed");
  const error = signal<CameraError>("unavailable");
  const photoUrl = signal<string | null>(null);
  const cameras = signal<readonly MediaDeviceInfo[]>([]);
  const cameraId = signal("");
  const videoReady = signal(false);
  const open = signal<{
    readonly signal: AbortSignal | undefined;
    readonly targets: CameraTargets;
    release(): void;
  } | null>(null);
  const video = signal<HTMLVideoElement | undefined>(undefined);

  let generation = 0;
  let stream: MediaStream | undefined;
  let photo: File | undefined;
  let releaseTrack: (() => void) | undefined;

  const isCurrent = (value: number) =>
    untracked(() => {
      const scope = open();
      return (
        value === generation &&
        scope !== null &&
        !disabled() &&
        scope.signal === readSignal() &&
        !scope.signal?.aborted
      );
    });
  const stopCamera = () => {
    releaseTrack?.();
    releaseTrack = undefined;
    stream?.getTracks().forEach((track) => track.stop());
    stream = undefined;
    const element = untracked(video);
    if (element) {
      element.srcObject = null;
    }
  };
  const clearPhoto = () => {
    const url = untracked(photoUrl);
    if (url !== null) {
      URL.revokeObjectURL(url);
      photoUrl.set(null);
    }
    photo = undefined;
  };
  const close = () => {
    generation += 1;
    stopCamera();
    clearPhoto();
    untracked(open)?.release();
    open.set(null);
    videoReady.set(false);
    stage.set("closed");
  };
  const fail = (reason: CameraError) => {
    generation += 1;
    stopCamera();
    videoReady.set(false);
    error.set(reason);
    stage.set("error");
  };

  const listCameras = async (value: number) => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      if (isCurrent(value)) {
        cameras.set(devices.filter((device) => device.kind === "videoinput"));
      }
    } catch {
      // Without the list there is only no choice of a camera.
    }
  };
  /** The preview is on screen a moment after the dialog opened, and again after a photo. */
  const play = async (value: number, element: HTMLVideoElement) => {
    const source = stream;
    if (!source || !isCurrent(value) || element.srcObject === source) {
      return;
    }
    try {
      element.srcObject = source;
      await element.play();
      if (isCurrent(value)) {
        videoReady.set(isLive(element));
        stage.set("live");
      }
    } catch (cause) {
      if (isCurrent(value)) {
        fail(errorOf(cause));
      }
    }
  };
  const start = async (id: string) => {
    if (!isCurrent(generation)) {
      return;
    }
    const value = ++generation;
    stopCamera();
    clearPhoto();
    videoReady.set(false);
    stage.set("requesting");
    cameraId.set(id);
    if (!globalThis.isSecureContext) {
      fail("insecure");
      return;
    }
    // Missing in old browsers, although the types say that it is there.
    const devices: MediaDevices | undefined = navigator.mediaDevices;
    if (typeof devices?.getUserMedia !== "function") {
      fail("unsupported");
      return;
    }
    try {
      const next = await devices.getUserMedia({
        audio: false,
        video: id ? { deviceId: { exact: id } } : { facingMode: { ideal: "environment" } },
      });
      if (!isCurrent(value)) {
        next.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = next;
      const track = next.getVideoTracks()[0];
      if (!track || track.readyState === "ended") {
        fail("stopped");
        return;
      }
      releaseTrack = listen(
        track,
        "ended",
        () => {
          if (isCurrent(value) && stream === next) {
            fail("stopped");
          }
        },
        { once: true },
      );
      cameraId.update((current) => track.getSettings().deviceId ?? current);
      void listCameras(value);
      const element = untracked(video);
      if (element) {
        await play(value, element);
      }
    } catch (cause) {
      if (isCurrent(value)) {
        fail(errorOf(cause));
      }
    }
  };

  const capture = async () => {
    const value = generation;
    const element = untracked(video);
    if (!isCurrent(value) || untracked(stage) !== "live" || !element || !isLive(element)) {
      return;
    }
    stage.set("capturing");
    videoReady.set(false);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = element.videoWidth;
      canvas.height = element.videoHeight;
      const context = canvas.getContext("2d");
      if (!context) {
        throw new Error("Canvas unavailable");
      }
      context.drawImage(element, 0, 0);
      stopCamera();
      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, "image/jpeg", 0.92);
      });
      canvas.width = canvas.height = 0;
      if (!isCurrent(value)) {
        return;
      }
      if (!blob) {
        throw new Error("Image encoding failed");
      }
      photo = new File(
        [blob],
        `camera-${Date.now()}.${blob.type === "image/png" ? "png" : "jpg"}`,
        {
          type: blob.type,
        },
      );
      photoUrl.set(URL.createObjectURL(blob));
      stage.set("review");
    } catch {
      if (isCurrent(value)) {
        fail("captureFailed");
      }
    }
  };
  const keepPhoto = () => {
    const file = photo;
    if (!isCurrent(generation) || untracked(stage) !== "review" || !file) {
      return;
    }
    const target = untracked(open)?.targets.capture;
    close();
    target?.(file);
  };
  const leaveFor = (kind: "upload" | "nativeCapture") => {
    if (!isCurrent(generation) || (kind === "nativeCapture" && untracked(stage) !== "error")) {
      return;
    }
    const target = untracked(open)?.targets[kind];
    close();
    target?.();
  };

  effect(() => {
    const scope = open();
    if (scope && (disabled() || readSignal() !== scope.signal)) {
      untracked(close);
    }
  });
  const stopPage = listen(window, "pagehide", close);
  inject(DestroyRef).onDestroy(() => {
    stopPage();
    close();
  });

  const view = computed((): CameraView | null => {
    const current = stage();
    if (current === "closed") {
      return null;
    }
    const reviewing = current === "review";
    const failed = current === "error";
    const hasNative = Boolean(open()?.targets.nativeCapture);
    const cannotPreview = failed && (error() === "insecure" || error() === "unsupported");
    const nativeInstead = cannotPreview && hasNative;
    const busy = current === "requesting" || current === "capturing";
    const list = reviewing || failed || cameras().length < 2 ? [] : cameras();
    const native: CameraAction = {
      label: t("chat.camera.useNativeCamera"),
      disabled: false,
      run: () => leaveFor("nativeCapture"),
    };
    return {
      stage: current,
      title: t("chat.camera.title"),
      hint: t(reviewing ? "chat.camera.reviewHint" : "chat.camera.previewHint"),
      busy,
      notice: failed
        ? {
            role: "alert",
            title: t(nativeInstead ? "chat.camera.previewUnavailable" : "chat.camera.errorTitle"),
            text: t(`chat.camera.${error()}`),
          }
        : busy
          ? {
              role: "status",
              text: t(current === "capturing" ? "chat.camera.capturing" : "chat.camera.requesting"),
            }
          : null,
      photoUrl: photoUrl(),
      cameras: list.map((camera, index) => ({
        id: camera.deviceId,
        label: camera.label || t("chat.composer.cameraFallback", { number: String(index + 1) }),
        selected: camera.deviceId === cameraId(),
      })),
      canChooseCamera: current === "live",
      alternatives: [
        {
          label: t("chat.camera.upload"),
          icon: "image",
          disabled: false,
          run: () => leaveFor("upload"),
        },
        ...(failed && !nativeInstead && hasNative ? [{ ...native, icon: "camera" as const }] : []),
      ],
      secondary: reviewing
        ? {
            label: t("chat.camera.retake"),
            disabled: false,
            run: () => void start(untracked(cameraId)),
          }
        : { label: t("common.cancel"), disabled: false, run: close },
      primary: reviewing
        ? { label: t("chat.camera.usePhoto"), disabled: false, run: keepPhoto }
        : nativeInstead
          ? native
          : failed
            ? {
                label: t("chat.camera.retry"),
                disabled: false,
                run: () => void start(untracked(cameraId)),
              }
            : {
                label: t("chat.camera.capture"),
                disabled: current !== "live" || !videoReady(),
                run: () => void capture(),
              },
    };
  });

  return {
    view,
    show: () =>
      untracked(() => {
        const draft = readSignal();
        if (disabled() || draft?.aborted || open()) {
          return;
        }
        const current = targets();
        if (current.nativeCapture && useNativeAttachmentCapture()) {
          current.nativeCapture();
          return;
        }
        open.set({
          signal: draft,
          targets: current,
          release: draft ? listen(draft, "abort", close, { once: true }) : () => undefined,
        });
        cameras.set([]);
        void start("");
      }),
    close: () => untracked(close),
    chooseCamera: (id) => {
      if (isCurrent(generation) && untracked(stage) === "live") {
        void start(id);
      }
    },
    attachVideo(element) {
      video.set(element);
      const stopLoaded = listen(element, "loadeddata", () => {
        if (element.srcObject === stream && isCurrent(generation)) {
          videoReady.set(isLive(element));
        }
      });
      void play(generation, element);
      return () => {
        stopLoaded();
        element.srcObject = null;
        if (untracked(video) === element) {
          video.set(undefined);
        }
      };
    },
  };
}
