import { computed, DestroyRef, effect, signal, untracked, type Signal } from "@angular/core";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { hasOperatorReadAccess } from "@ui/app/operator-access.ts";
import {
  resolveCanvasIframeUrl,
  resolveEmbedSandbox,
  type EmbedSandboxMode,
} from "@ui/lib/chat/canvas-embed-policy.ts";
import { isLoaderUncarriedFrame } from "@ui/lib/chat/loader-frame.ts";
import type { SidebarContent } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import {
  adapterInjector,
  sameScope,
  type AdapterOptions,
} from "../../../core/adapters/owner-context";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { storeSignal } from "../../../core/state/store-signal";

export type CanvasPreviewSource = {
  content: Extract<SidebarContent, { kind: "canvas" }>;
  title: string;
  canvasPluginSurfaceUrl?: string | null;
  embedSandboxMode?: EmbedSandboxMode;
  allowExternalEmbedUrls?: boolean;
};

export type CanvasPreviewView =
  /** Signed out, stopped, or without read access: show nothing. */
  | { readonly kind: "unavailable" }
  /** The frame is in the surface element. */
  | { readonly kind: "frame" }
  /** The embedding app cannot carry the request of a sandboxed frame: load and show the HTML. */
  | { readonly kind: "loader"; readonly src: string; readonly sandbox: string };

/**
 * A canvas document in a sandboxed frame. The frame is created here, inside the element that
 * `surface` returns, so that `sandbox` is set before anything loads; Angular does not allow a
 * binding for it either. A loaded page survives reconnects and renamed titles, but never a change
 * of client, account or sandbox.
 */
export function createCanvasPreview(
  source: () => CanvasPreviewSource,
  surface: () => HTMLElement | null | undefined,
  options?: AdapterOptions,
): Signal<CanvasPreviewView> {
  const injector = adapterInjector(createCanvasPreview, options);
  const gateway = injector.get(APPLICATION_GATEWAY);
  const snapshot = storeSignal(gateway, () => gateway.snapshot, {
    destroyRef: injector.get(DestroyRef),
  });
  const sandbox = computed(() =>
    resolveEmbedSandbox(source().embedSandboxMode ?? "scripts", source().content.sandbox),
  );
  const url = computed(() => {
    const { content, canvasPluginSurfaceUrl, allowExternalEmbedUrls } = source();
    return resolveCanvasIframeUrl(
      content.entryUrl,
      canvasPluginSurfaceUrl,
      allowExternalEmbedUrls ?? false,
    );
  });
  const needsLoader = computed(() => isLoaderUncarriedFrame(url(), sandbox()));
  const identity = computed(
    () => {
      const { client, phase, hello, lastErrorAuthReason } = snapshot();
      if (
        !client ||
        phase === "stopped" ||
        lastErrorAuthReason ||
        (phase === "connected" && hello && !hasOperatorReadAccess(hello.auth ?? null))
      ) {
        return null;
      }
      return {
        client,
        scope: gatewayPresentationScope(gateway).key,
        sandbox: sandbox(),
        entry: source().content.entryUrl,
        hasUrl: url() !== undefined,
      };
    },
    { equal: sameScope },
  );
  const mounted = signal<{ frame: HTMLIFrameElement; loaded: boolean } | null>(null);

  effect(
    (onCleanup) => {
      const owner = identity();
      const container = surface();
      if (!owner || !container || needsLoader()) {
        return;
      }
      const frame = container.ownerDocument.createElement("iframe");
      frame.setAttribute("sandbox", owner.sandbox);
      frame.className = "chat-tool-card__preview-frame";
      frame.title = untracked(source).title;
      const src = untracked(url);
      if (src) {
        frame.src = src;
      }
      const current = { frame, loaded: false };
      const onLoad = () => {
        current.loaded = true;
      };
      frame.addEventListener("load", onLoad);
      mounted.set(current);
      container.append(frame);
      onCleanup(() => {
        frame.removeEventListener("load", onLoad);
        frame.remove();
        mounted.set(null);
      });
    },
    { injector },
  );
  effect(
    () => {
      const current = mounted();
      const src = url();
      const { title, content } = source();
      const connected = snapshot().phase === "connected";
      if (!current) {
        return;
      }
      current.frame.title = title;
      current.frame.style.height = content.preferredHeight ? `${content.preferredHeight}px` : "";
      // A renewed address of a page that is already loaded would only reset it.
      if (connected && !current.loaded && src && current.frame.getAttribute("src") !== src) {
        current.frame.src = src;
      }
    },
    { injector },
  );

  return computed(() => {
    const src = url();
    if (src && needsLoader()) {
      return { kind: "loader", src, sandbox: sandbox() };
    }
    return identity() ? { kind: "frame" } : { kind: "unavailable" };
  });
}
