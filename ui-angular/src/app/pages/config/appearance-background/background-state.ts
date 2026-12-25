import { afterNextRender, computed, DestroyRef, inject, signal, untracked } from "@angular/core";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import {
  DEFAULT_BACKGROUND_PREFERENCE,
  selectBackgroundSource,
  USER_BACKGROUND_MAX_INPUT_BYTES,
  USER_BACKGROUND_PREFERENCE_KEY,
  type BackgroundPreference,
} from "@openclaw/gateway-protocol/schema/background-preferences";
import type { UsersBackgroundResult } from "@openclaw/gateway-protocol/schema/users-background";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { hasOperatorReadAccess } from "@ui/app/operator-access.ts";
import {
  adoptCommittedBackgroundPreference,
  resolveServerUiPrefWriteStatus,
  retryServerUiPrefWrite,
} from "@ui/app/server-prefs-controls.ts";
import { canSyncAppearancePreference } from "@ui/app/server-prefs-profile-runtime.ts";
import { subscribeServerUiPrefWrites } from "@ui/app/server-prefs.ts";
import { patchSettings } from "@ui/app/settings.ts";
import {
  backgroundImageReadIdentity,
  readBackgroundImage,
} from "@ui/components/session-background-image.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { readBlobAsDataUrl } from "@ui/lib/blob-data-url.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { showToast } from "@ui/lib/toast.ts";
import { createSettledRead } from "../../agents/state/settled-read";

registerEnglishCatalog(registerSettingsEnglish);

type BackgroundSnapshot = Extract<UsersBackgroundResult, { status: "ok" }>;
type BackgroundScope = { client: GatewayBrowserClient; profileId: string };
type Failure = { error: unknown } | undefined;
type BackgroundRead = { completion: Promise<Failure>; retire: () => void };
type MutationKind = "uploading" | "removing";
type Mutation = {
  kind: MutationKind;
  completion: Promise<void>;
  presentation: AbortController;
};

export type BackgroundSourceKind = BackgroundPreference["source"]["kind"];
export type BackgroundMessage = { readonly kind: "error" | "status"; readonly text: string };

const PREVIEW_SETTLE_MS = 1200;
const PREVIEW_KEYS = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);
const IMAGE_TYPES = new Set(["", "image/jpeg", "image/png", "image/webp"]);

async function readFileBase64(file: File): Promise<string> {
  const dataUrl = await readBlobAsDataUrl(file, "Image could not be read");
  return dataUrl.slice(dataUrl.indexOf(",") + 1);
}

/**
 * The picture behind the sessions, as this person chose it: its source, the uploaded image of the
 * profile, and the preview over the whole page while the visibility is being changed. Port of
 * ui/src/pages/config/appearance-background-state.ts; needs an injection context, and ends with it.
 */
export function createAppearanceBackground(
  application: ApplicationContext,
  elements: { host: HTMLElement; fileInput: () => HTMLInputElement | undefined },
) {
  const { host, fileInput } = elements;
  const revision = signal(0);
  const publish = () => untracked(() => revision.update((value) => value + 1));
  const message = signal<BackgroundMessage | null>(null);
  /** The upload or removal that the page shows as running. */
  const saving = signal<Mutation | null>(null);

  let connected = false;
  let imageUrl: string | null = null;
  let metadata: (BackgroundScope & { revision: number; snapshot: BackgroundSnapshot }) | null =
    null;
  let metadataAbort: AbortController | undefined;
  let metadataKey: readonly unknown[] = [];
  let metadataRevision = 0;
  let metadataRead: BackgroundRead | undefined;
  let thumbnailRead: BackgroundRead | undefined;
  let imagePreview: {
    identity: string;
    controller: AbortController;
    retire: () => void;
  } | null = null;
  let mutationScope: (BackgroundScope & { retire: () => void }) | null = null;
  let mutation: Mutation | null = null;

  let previewTimer: ReturnType<typeof setTimeout> | undefined;
  let previewPointer: number | null = null;
  let previewResize: ResizeObserver | null = null;
  let previewSuppressedUntilPointerUp = false;
  let previewOwner: {
    canvas: HTMLElement;
    client: GatewayBrowserClient | null;
    phase: ApplicationContext["gateway"]["snapshot"]["phase"];
    profileId: string | undefined;
    gatewayUrl: string;
  } | null = null;

  const isConnected = () => connected && host.isConnected;
  const busy = () => mutationScope !== null;

  function captureScope(): BackgroundScope | null {
    const { snapshot } = application.gateway;
    return snapshot.phase === "connected" &&
      snapshot.client &&
      snapshot.selfUser?.id &&
      hasOperatorReadAccess(snapshot.hello?.auth ?? null)
      ? { client: snapshot.client, profileId: snapshot.selfUser.id }
      : null;
  }

  function owns(scope: BackgroundScope): boolean {
    const current = captureScope();
    return (
      isConnected() && current?.client === scope.client && current.profileId === scope.profileId
    );
  }

  function readSnapshot(): BackgroundSnapshot | null {
    return metadata && metadata.revision === metadataRevision && owns(metadata)
      ? metadata.snapshot
      : null;
  }

  function readPreference(): BackgroundPreference {
    return application.theme.settings.background ?? DEFAULT_BACKGROUND_PREFERENCE;
  }

  function readWriteStatus() {
    return resolveServerUiPrefWriteStatus(
      "background",
      application.gateway.connection.gatewayUrl,
      captureScope()?.profileId,
    );
  }

  function canUpload(): boolean {
    return Boolean(
      captureScope() && canSyncAppearancePreference(application, "background") === true,
    );
  }

  async function readMetadata() {
    metadataAbort?.abort();
    metadataRead?.retire();
    metadataRead = undefined;
    const scope = captureScope();
    const requestedRevision = metadataRevision;
    if (!scope) {
      metadata = null;
      return;
    }
    const controller = new AbortController();
    metadataAbort = controller;
    const settled = Promise.withResolvers<Failure>();
    metadataRead = { completion: settled.promise, retire: () => settled.resolve(undefined) };
    try {
      const result = await scope.client.request<UsersBackgroundResult>(
        "users.background.get",
        {},
        { signal: controller.signal },
      );
      if (!owns(scope) || controller.signal.aborted) {
        return;
      }
      metadata =
        result.status === "ok" ? { ...scope, revision: requestedRevision, snapshot: result } : null;
      refreshImage();
      publish();
    } catch (error) {
      if (owns(scope) && !controller.signal.aborted) {
        settled.resolve({ error });
      }
    } finally {
      settled.resolve(undefined);
    }
  }

  function releaseImage() {
    imagePreview?.retire();
    imagePreview?.controller.abort();
    imagePreview = null;
    thumbnailRead = undefined;
    if (imageUrl) {
      URL.revokeObjectURL(imageUrl);
    }
    imageUrl = null;
    publish();
  }

  function retireChangedImage() {
    const assetId = readSnapshot()?.asset?.assetId;
    const identity = assetId ? backgroundImageReadIdentity(application, assetId) : null;
    if (imagePreview && imagePreview.identity !== identity) {
      releaseImage();
    }
  }

  /** Reads what the profile has stored, and the picture of it, unless both are known. */
  function refreshImage() {
    if (!isConnected()) {
      return;
    }
    const scope = captureScope();
    const { source } = readPreference();
    const key = [
      scope?.client ?? null,
      scope?.profileId ?? null,
      metadataRevision,
      source.kind === "custom" ? source.assetId : null,
    ];
    if (
      key.length !== metadataKey.length ||
      key.some((value, index) => value !== metadataKey[index])
    ) {
      metadataKey = key;
      void readMetadata();
    }
    retireChangedCanvasPreview();
    retireChangedImage();
    const assetId = readSnapshot()?.asset?.assetId;
    const identity = assetId ? backgroundImageReadIdentity(application, assetId) : null;
    if (assetId && identity && !imagePreview) {
      void readImage(assetId, identity);
    }
  }

  async function readImage(assetId: string, identity: string) {
    const settled = Promise.withResolvers<Failure>();
    const retire = () => settled.resolve(undefined);
    const preview = { identity, controller: new AbortController(), retire };
    imagePreview = preview;
    thumbnailRead = { completion: settled.promise, retire };
    try {
      const url = await readBackgroundImage(application, assetId, {
        signal: preview.controller.signal,
        isCurrent: () =>
          isConnected() && imagePreview === preview && readSnapshot()?.asset?.assetId === assetId,
      });
      if (!isConnected() || imagePreview !== preview) {
        URL.revokeObjectURL(url);
        return;
      }
      imageUrl = url;
      publish();
    } catch {
      if (imagePreview === preview && !preview.controller.signal.aborted) {
        settled.resolve({ error: new Error(t("configView.appearance.background.unavailable")) });
      }
    } finally {
      settled.resolve(undefined);
    }
  }

  function dismissReadStatus() {
    metadataRead?.retire();
    thumbnailRead?.retire();
    metadataRead = undefined;
    thumbnailRead = undefined;
  }

  function dismissMutation() {
    mutation?.presentation.abort();
    mutation = null;
  }

  function retireMutation() {
    mutationScope?.retire();
    mutationScope = null;
    dismissMutation();
    dismissReadStatus();
    publish();
    message.set(null);
  }

  function clearPreviewTimer() {
    if (previewTimer !== undefined) {
      clearTimeout(previewTimer);
      previewTimer = undefined;
    }
  }

  function dismissCanvasPreview() {
    clearPreviewTimer();
    previewSuppressedUntilPointerUp ||= previewPointer !== null;
    previewPointer = null;
    previewResize?.disconnect();
    previewResize = null;
    if (!previewOwner) {
      return;
    }
    previewOwner.canvas.removeAttribute("data-background-preview");
    previewOwner = null;
    host.removeAttribute("data-background-preview");
    for (const edge of ["top", "left", "width", "height"]) {
      host.style.removeProperty(`--settings-background-preview-${edge}`);
    }
    publish();
  }

  function retireChangedCanvasPreview() {
    const { snapshot, connection } = application.gateway;
    if (
      previewOwner &&
      (previewOwner.client !== snapshot.client ||
        previewOwner.phase !== snapshot.phase ||
        previewOwner.profileId !== snapshot.selfUser?.id ||
        previewOwner.gatewayUrl !== connection.gatewayUrl ||
        readPreference().source.kind === "none")
    ) {
      dismissCanvasPreview();
    }
  }

  function showCanvasPreview() {
    if (
      !isConnected() ||
      busy() ||
      previewSuppressedUntilPointerUp ||
      readPreference().source.kind === "none"
    ) {
      return;
    }
    const canvas = host.closest<HTMLElement>(".content");
    if (!canvas) {
      return;
    }
    if (!previewOwner) {
      const bounds = canvas.getBoundingClientRect();
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const place = { top: bounds.top, left: bounds.left + canvas.clientLeft, width, height };
      for (const [edge, value] of Object.entries(place)) {
        host.style.setProperty(`--settings-background-preview-${edge}`, `${value}px`);
      }
      previewResize = new ResizeObserver(() => {
        if (canvas.clientWidth !== width || canvas.clientHeight !== height) {
          dismissCanvasPreview();
        }
      });
      previewResize.observe(canvas);
    }
    clearPreviewTimer();
    const { snapshot, connection } = application.gateway;
    previewOwner = {
      canvas,
      client: snapshot.client,
      phase: snapshot.phase,
      profileId: snapshot.selfUser?.id,
      gatewayUrl: connection.gatewayUrl,
    };
    publish();
    canvas.setAttribute("data-background-preview", "");
    host.setAttribute("data-background-preview", "");
    if (previewPointer === null) {
      previewTimer = setTimeout(dismissCanvasPreview, PREVIEW_SETTLE_MS);
    }
  }

  function startCanvasPreview(event: PointerEvent) {
    const input = event.currentTarget;
    if (
      event.button !== 0 ||
      !event.isPrimary ||
      !(input instanceof HTMLInputElement) ||
      input.disabled
    ) {
      return;
    }
    previewSuppressedUntilPointerUp = false;
    previewPointer = event.pointerId;
    showCanvasPreview();
  }

  function endCanvasPreview(event: PointerEvent) {
    previewSuppressedUntilPointerUp = false;
    if (previewPointer !== event.pointerId) {
      return;
    }
    previewPointer = null;
    if (previewOwner) {
      showCanvasPreview();
    }
  }

  function previewKey(event: KeyboardEvent) {
    if (PREVIEW_KEYS.has(event.key)) {
      previewSuppressedUntilPointerUp = false;
      showCanvasPreview();
    }
  }

  function change(patch: Partial<BackgroundPreference>) {
    if (busy()) {
      return;
    }
    dismissReadStatus();
    patchSettings({ background: { ...readPreference(), ...patch } });
    dismissMutation();
    message.set(null);
    publish();
  }

  const chooseFile = () => fileInput()?.click();

  function selectSource(kind: BackgroundSourceKind) {
    const previous = application.theme.settings.background;
    if (kind !== "custom") {
      change(selectBackgroundSource({ kind }, previous));
      return;
    }
    const asset = readSnapshot()?.asset;
    if (asset) {
      change(selectBackgroundSource({ kind, assetId: asset.assetId }, previous));
    } else {
      chooseFile();
    }
  }

  /** Stores the image, or removes the stored one when there is none given. */
  function mutate(file?: File) {
    const scope = captureScope();
    if (!scope || !canUpload() || busy() || readWriteStatus().status !== "saved") {
      return;
    }
    dismissMutation();
    if (
      file &&
      (!file.size || file.size > USER_BACKGROUND_MAX_INPUT_BYTES || !IMAGE_TYPES.has(file.type))
    ) {
      message.set({ kind: "error", text: t("configView.appearance.background.invalidFile") });
      return;
    }
    dismissReadStatus();
    dismissCanvasPreview();
    const retired = Promise.withResolvers<void>();
    const admitted = { ...scope, retire: () => retired.resolve() };
    mutationScope = admitted;
    message.set(null);
    const started: Mutation = {
      kind: file ? "uploading" : "removing",
      completion: Promise.race([completeMutation(admitted, file), retired.promise]),
      presentation: new AbortController(),
    };
    mutation = started;
    publish();
    void presentMutation(started);
  }

  async function presentMutation(started: Mutation) {
    const { signal: abandoned } = started.presentation;
    saving.set(started);
    try {
      await started.completion;
    } catch (error) {
      if (!abandoned.aborted) {
        showToast({
          severity: "error",
          message: t("configView.appearance.background.saveFailed"),
          description: formatUiError(error),
          signal: abandoned,
        });
      }
    } finally {
      saving.update((current) => (current === started ? null : current));
    }
  }

  async function completeMutation(scope: NonNullable<typeof mutationScope>, file?: File) {
    const isCurrent = () => owns(scope) && mutationScope === scope;
    try {
      const imageBase64 = file ? await readFileBase64(file) : undefined;
      if (!isCurrent()) {
        return;
      }
      const current = await scope.client.request<UsersBackgroundResult>("users.background.get", {});
      if (!isCurrent()) {
        return;
      }
      if (current.status !== "ok") {
        throw new Error(t("configView.appearance.background.profileRequired"));
      }
      const expected = {
        expectedAssetId: current.asset?.assetId ?? null,
        expectedPreference: current.preference,
      };
      const result = await scope.client.request<UsersBackgroundResult>(
        file ? "users.background.upload" : "users.background.remove",
        file ? { ...expected, imageBase64 } : expected,
      );
      if (!isCurrent()) {
        return;
      }
      if (result.status !== "ok") {
        throw new Error(
          t(
            result.status === "conflict"
              ? "configView.appearance.background.conflict"
              : "configView.appearance.background.profileRequired",
          ),
        );
      }
      adoptCommittedBackgroundPreference({
        client: scope.client,
        profileId: scope.profileId,
        scope: application.gateway.connection.gatewayUrl,
        preference: result.preference,
        expectedPreference: current.preference,
        isCurrent,
      });
      metadata = { ...scope, revision: metadataRevision, snapshot: result };
      application.theme.refresh();
    } catch (error) {
      if (isCurrent()) {
        throw error;
      }
    } finally {
      if (isCurrent()) {
        mutationScope = null;
        publish();
      }
    }
  }

  function follow(): () => void {
    connected = true;
    const document = host.ownerDocument;
    const view = document.defaultView ?? window;
    const stops: (() => unknown)[] = [
      application.theme.subscribe(() => {
        retireChangedCanvasPreview();
        refreshImage();
        publish();
      }),
      application.gateway.subscribe(() => {
        if ((mutationScope && !owns(mutationScope)) || (metadata && !owns(metadata))) {
          metadata = null;
          retireMutation();
        }
        retireChangedImage();
        retireChangedCanvasPreview();
        refreshImage();
        publish();
      }),
      application.gateway.subscribeEvents((event) => {
        if (event.event !== "users.prefs.changed" || !isConnected() || !captureScope()) {
          return;
        }
        const keys = asNullableRecord(event.payload)?.["keys"];
        if (Array.isArray(keys) && !keys.includes(USER_BACKGROUND_PREFERENCE_KEY)) {
          return;
        }
        metadataRevision += 1;
        releaseImage();
        refreshImage();
        publish();
      }),
      subscribeServerUiPrefWrites(publish),
      application.router.subscribe(dismissCanvasPreview),
      listen(view, "blur", dismissCanvasPreview),
      listen(view, "resize", dismissCanvasPreview),
      listen(
        document,
        "keydown",
        (event) => {
          if (event.key === "Escape") dismissCanvasPreview();
        },
        true,
      ),
      listen(document, "visibilitychange", () => {
        if (document.visibilityState === "hidden") dismissCanvasPreview();
      }),
      listen(document, "pointerup", endCanvasPreview, true),
      listen(document, "pointercancel", dismissCanvasPreview, true),
    ];
    refreshImage();
    publish();
    return () => stops.forEach((stop) => stop());
  }

  let unfollow: (() => void) | undefined;
  afterNextRender(() => (unfollow = follow()));
  inject(DestroyRef).onDestroy(() => {
    connected = false;
    unfollow?.();
    metadataAbort?.abort();
    dismissCanvasPreview();
    retireMutation();
    releaseImage();
  });

  const metadataOutcome = createSettledRead(() => {
    revision();
    return metadataRead?.completion;
  });
  const thumbnailOutcome = createSettledRead(() => {
    revision();
    return thumbnailRead?.completion;
  });

  const status = computed((): BackgroundMessage | null => {
    revision();
    const own = message();
    if (own) {
      return own;
    }
    const written = readWriteStatus();
    if (written.status === "error" && canUpload()) {
      return {
        kind: "error",
        text: written.error ?? t("configView.appearance.background.saveFailed"),
      };
    }
    if (written.status === "pending") {
      return { kind: "status", text: t("common.saving") };
    }
    const failure = metadataOutcome().value ?? thumbnailOutcome().value;
    if (failure) {
      return { kind: "error", text: formatUiError(failure.error) };
    }
    const running = saving();
    return running && running === mutation
      ? { kind: "status", text: t(`configView.appearance.background.${running.kind}`) }
      : null;
  });

  return {
    view: computed(() => {
      revision();
      const written = readWriteStatus();
      return {
        preference: readPreference(),
        imageUrl,
        hasImage: Boolean(readSnapshot()?.asset),
        busy: saving() !== null,
        uploadAllowed: canUpload() && written.status === "saved",
        scopeHint: t(
          `configView.appearance.background.${
            !application.gateway.snapshot.selfUser?.id
              ? "browserOnly"
              : canUpload()
                ? "private"
                : "readOnly"
          }`,
        ),
        message: status(),
        /** A preference that the gateway did not store can be sent again. */
        retryable: !message() && written.status === "error" && canUpload(),
      };
    }),
    /** Null while the page itself is not covered by the preview. */
    preview: computed(() => {
      revision();
      return previewOwner ? readPreference() : null;
    }),
    selectSource,
    change,
    chooseFile,
    mutate,
    retry() {
      retryServerUiPrefWrite(
        "background",
        application.gateway.connection.gatewayUrl,
        captureScope()?.profileId,
      );
      publish();
    },
    startCanvasPreview,
    endCanvasPreview,
    showCanvasPreview,
    dismissCanvasPreview,
    previewKey,
  };
}

export type BackgroundViewState = ReturnType<ReturnType<typeof createAppearanceBackground>["view"]>;
