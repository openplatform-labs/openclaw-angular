import { computed, DestroyRef, effect, signal, untracked, type Signal } from "@angular/core";
import type {
  CanvasDocumentViewResult,
  SessionsFilesPreviewResult,
} from "@openclaw/gateway-protocol";
import { resolveSandboxHostUrl } from "@ui/components/sandbox-host.ts";
import { registerBoardEnglish } from "@ui/i18n/locales/en-board.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerFilePreviewEnglish } from "@ui/i18n/locales/en-file-preview.ts";
import type { EmbedSandboxMode } from "@ui/lib/chat/canvas-embed-policy.ts";
import { getCanvasWidgetFrameConnectionGeneration } from "@ui/lib/chat/canvas-widget-frame-generation.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { WIDGET_LOAD_TIMEOUT_MS } from "@ui/lib/widget-sandbox-host.ts";
import { inspectHtmlPreviewSource } from "@ui/pages/chat/components/chat-html-preview-assets.ts";
import type { SessionFileSource } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import {
  adapterInjector,
  sameScope,
  type AdapterOptions,
} from "../../../core/adapters/owner-context";
import { APPLICATION_GATEWAY } from "../../../core/gateway/gateway.service";
import { storeSignal } from "../../../core/state/store-signal";
import {
  HtmlPreviewFrameHost,
  type HtmlPreviewFrame,
  type PreparedHtmlPreview,
} from "./html-preview-frame";

registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerFilePreviewEnglish);
registerEnglishCatalog(registerBoardEnglish);

export type HtmlPreviewSource = {
  html: string;
  /** Identifies the file or attachment, so that equal HTML of another file is loaded again. */
  sourceIdentity: string;
  title: string;
  embedSandboxMode: EmbedSandboxMode;
  /** Reads linked files through this session. */
  sessionFileSource?: SessionFileSource;
  /** Reads linked files next to this Gateway document. */
  assetBaseUrl?: string;
};

export type HtmlPreviewView =
  | { readonly kind: "loading" }
  /** `unreachable` asks for the sandbox routing help (board.widget.sandboxUnreachableHint). */
  | { readonly kind: "error"; readonly message: string; readonly unreachable: boolean }
  /** Show the surface, and the loading state over it until `frame.rendered`. */
  | { readonly kind: "frame"; readonly frame: HtmlPreviewFrame };

export type HtmlPreview = {
  readonly view: Signal<HtmlPreviewView>;
  retry(): void;
};

type Prepared =
  { status: "ready"; preview: PreparedHtmlPreview } | { status: "failed"; error: unknown };

/**
 * Shows untrusted HTML in the Gateway's sandbox host, on an origin of its own. The preview creates
 * the frame itself, inside the element that `surface` returns while the view kind is "frame": keep
 * that element empty, and never render the HTML in this document.
 */
export function createHtmlPreview(
  source: () => HtmlPreviewSource,
  surface: () => HTMLElement | undefined,
  options?: AdapterOptions,
): HtmlPreview {
  const injector = adapterInjector(createHtmlPreview, options);
  const gateway = injector.get(APPLICATION_GATEWAY);
  const readConnection = () => ({
    client: gateway.snapshot.client,
    connected: gateway.snapshot.phase === "connected",
    generation: getCanvasWidgetFrameConnectionGeneration(),
  });
  const connection = storeSignal(gateway, readConnection, {
    equal: sameScope,
    destroyRef: injector.get(DestroyRef),
  });
  const attempt = signal(0);
  const current = computed(source);
  const mode = computed(() => current().embedSandboxMode);
  const facts = computed(() => inspectHtmlPreviewSource(current().html, mode() !== "strict"));
  const input = computed(
    () => {
      const { html, sourceIdentity, sessionFileSource, assetBaseUrl } = current();
      const { hasAuthoredCsp, hasRelativeAssets } = facts();
      return {
        ...connection(),
        html,
        sourceIdentity,
        assetBaseUrl,
        sessionKey: sessionFileSource?.sessionKey,
        agentId: sessionFileSource?.agentId,
        path: sessionFileSource?.path,
        messageEntryId: sessionFileSource?.messageEntryId,
        attempt: attempt(),
        // The Gateway prepares a page with its own policy for one mode.
        cspMode: hasAuthoredCsp ? mode() : undefined,
        cspNeedsAssets: hasAuthoredCsp && hasRelativeAssets,
      };
    },
    { equal: sameScope },
  );
  type Input = ReturnType<typeof input>;
  const prepared = signal<{ input: Input; result: Prepared } | null>(null);

  const prepare = async (
    bound: Input,
    client: NonNullable<Input["client"]>,
    isBound: () => boolean,
    grant: { previewId?: string; release: () => void },
  ): Promise<PreparedHtmlPreview | null> => {
    const { html, assetBaseUrl } = bound;
    const { sessionFileSource } = untracked(current);
    // Compared with the live values, because a change reaches the effect only later.
    const isCurrent = () => {
      const live = readConnection();
      return (
        isBound() &&
        untracked(input) === bound &&
        live.connected &&
        live.client === client &&
        live.generation === bound.generation
      );
    };
    try {
      await Promise.resolve();
      if (!isCurrent()) {
        return null;
      }
      const document = await client.request<CanvasDocumentViewResult>(
        "canvas.document.preview",
        { html },
        { timeoutMs: WIDGET_LOAD_TIMEOUT_MS },
      );
      if (!isCurrent()) {
        return null;
      }
      let csp: SessionsFilesPreviewResult | undefined;
      if (bound.cspMode !== undefined) {
        csp = sessionFileSource
          ? await client.request<SessionsFilesPreviewResult>("sessions.files.preview", {
              ...sessionFileSource,
              html,
              allowScripts: bound.cspMode !== "strict",
            })
          : { status: bound.cspNeedsAssets ? "unsupported" : "ready", html, omitted: 0 };
        grant.previewId = csp.previewId;
        if (!isCurrent()) {
          grant.release();
          return null;
        }
      }
      const url = resolveSandboxHostUrl(
        csp?.sandboxPath ?? document.sandboxUrl,
        document.sandboxPort,
        csp?.sandboxPath ? csp.sandboxOrigin : document.sandboxOrigin,
        gateway.connection.gatewayUrl,
        window.location.origin,
        undefined,
        csp?.sandboxPath,
      );
      return {
        client,
        html,
        sessionFileSource,
        assetBaseUrl,
        document,
        csp,
        url,
        origin: new URL(url).origin,
        isCurrent,
        release: grant.release,
      };
    } catch (error) {
      grant.release();
      if (isCurrent()) {
        throw error;
      }
      return null;
    }
  };

  effect(
    (onCleanup) => {
      const bound = input();
      const { client } = bound;
      if (!client || !bound.connected) {
        return;
      }
      let active = true;
      const sessionFileSource = untracked(current).sessionFileSource;
      const grant = {
        previewId: undefined as string | undefined,
        release() {
          const previewId = grant.previewId;
          grant.previewId = undefined;
          if (previewId && sessionFileSource) {
            void client
              .request("sessions.files.preview.release", { ...sessionFileSource, previewId })
              .catch(() => {});
          }
        },
      };
      onCleanup(() => {
        active = false;
        grant.release();
      });
      const settle = (result: Prepared) => {
        if (active) {
          prepared.set({ input: bound, result });
        }
      };
      void prepare(bound, client, () => active, grant).then(
        (preview) => preview && settle({ status: "ready", preview }),
        (error: unknown) => settle({ status: "failed", error }),
      );
    },
    { injector },
  );

  const result = computed(() => {
    const held = prepared();
    return held?.input === input() ? held.result : null;
  });
  const frame = computed(() => {
    const value = result();
    const frameMode = mode();
    return value?.status === "ready"
      ? new HtmlPreviewFrameHost(
          value.preview,
          frameMode,
          () => untracked(current).embedSandboxMode === frameMode,
        )
      : undefined;
  });
  const mounted = signal<HTMLIFrameElement | null>(null);
  effect(
    (onCleanup) => {
      const host = frame();
      const container = surface();
      if (!host || !container || host.failure()) {
        return;
      }
      const { frame: element, remove } = untracked(() => host.mount(container));
      mounted.set(element);
      onCleanup(() => {
        remove();
        mounted.set(null);
      });
    },
    { injector },
  );
  effect(
    () => {
      const element = mounted();
      if (element) {
        element.title = current().title;
      }
    },
    { injector },
  );

  return {
    view: computed((): HtmlPreviewView => {
      const { client, connected } = input();
      if (!client || !connected) {
        return {
          kind: "error",
          message: t("chat.attachments.previewUnavailable"),
          unreachable: false,
        };
      }
      const value = result();
      if (value?.status === "failed") {
        return { kind: "error", message: formatUiError(value.error), unreachable: false };
      }
      const host = frame();
      if (!host) {
        return { kind: "loading" };
      }
      const failure = host.failure();
      return failure
        ? {
            kind: "error",
            message: formatUiError(failure.error),
            unreachable: failure.unreachable,
          }
        : { kind: "frame", frame: host };
    }),
    retry() {
      attempt.update((value) => value + 1);
    },
  };
}
