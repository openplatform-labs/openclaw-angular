import { signal, type Signal, type WritableSignal } from "@angular/core";
import type {
  CanvasDocumentViewResult,
  SessionsFilesAssetsResult,
  SessionsFilesPreviewResult,
} from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { EmbedSandboxMode } from "@ui/lib/chat/canvas-embed-policy.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { WidgetSandboxHost } from "@ui/lib/widget-sandbox-host.ts";
import { prepareHtmlPreviewAssets } from "@ui/pages/chat/components/chat-html-preview-assets.ts";
import { readGatewayDocumentAssets } from "@ui/pages/chat/components/chat-html-preview-gateway-assets.ts";
import type { SessionFileSource } from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { prepareHtmlPreviewLinks } from "./html-preview-links";
import { derivedRemoteSandboxOrigin } from "./sandbox-origin";

/** What one Gateway answer allows to be shown. `release` returns its preview grant, once. */
export type PreparedHtmlPreview = {
  client: GatewayBrowserClient;
  html: string;
  sessionFileSource?: SessionFileSource;
  assetBaseUrl?: string;
  document: CanvasDocumentViewResult;
  /** Present when the page has its own Content-Security-Policy. */
  csp?: SessionsFilesPreviewResult;
  url: string;
  origin: string;
  isCurrent: () => boolean;
  release: () => void;
};

export type HtmlPreviewFrameFailure = { error: unknown; unreachable: boolean };

export type HtmlPreviewFrame = {
  /** The page has a policy that the preview cannot honour; its raw HTML is shown instead. */
  readonly cspUnsupported: boolean;
  /** Linked files that could not be included. */
  readonly omittedAssets: Signal<number>;
  /** Hide the loading state once true. */
  readonly rendered: Signal<boolean>;
};

/**
 * The capabilities of the outer frame. It never runs the document: it loads the sandbox shell of
 * another origin, which embeds the document with fewer rights. Do not extend this list.
 */
const FRAME_SANDBOX = "allow-scripts allow-same-origin allow-forms";

let frameGeneration = 0;

/** One frame for one prepared preview in one sandbox mode. It is not reused after a failure. */
export class HtmlPreviewFrameHost implements HtmlPreviewFrame {
  readonly #failure = signal<HtmlPreviewFrameFailure | null>(null);
  readonly #rendered = signal(false);
  readonly #omittedAssets: WritableSignal<number>;
  readonly #documentKey = String(++frameGeneration);
  #transport: WidgetSandboxHost | undefined;
  #retired = false;

  readonly failure = this.#failure.asReadonly();
  readonly rendered = this.#rendered.asReadonly();
  readonly omittedAssets: Signal<number>;
  readonly cspUnsupported: boolean;

  constructor(
    private readonly preview: PreparedHtmlPreview,
    private readonly mode: EmbedSandboxMode,
    private readonly isCurrentMode: () => boolean,
  ) {
    this.#omittedAssets = signal(preview.csp?.omitted ?? 0);
    this.omittedAssets = this.#omittedAssets.asReadonly();
    this.cspUnsupported = preview.csp?.status === "unsupported";
  }

  /** Creates the frame in `container`. `remove` also ends its transport. */
  mount(container: HTMLElement): { frame: HTMLIFrameElement; remove: () => void } {
    const { preview } = this;
    const frame = container.ownerDocument.createElement("iframe");
    // Set before the frame has a source or a parent, so that no document loads without them.
    frame.setAttribute("sandbox", FRAME_SANDBOX);
    frame.setAttribute("referrerpolicy", "origin");
    frame.style.visibility = "hidden";
    frame.src = preview.url;
    container.append(frame);

    const allowScripts = this.mode !== "strict";
    const transport = new WidgetSandboxHost({
      frame,
      sandboxUrl: preview.url,
      sandboxOrigin: preview.origin,
      sandboxShellHtml: preview.csp?.sandboxPath ? undefined : preview.document.sandboxShellHtml,
      documentKey: this.#documentKey,
      allowScripts,
      loadDocument: (abort) => this.#loadDocument(allowScripts, abort),
      onLoaded: () => {},
      onRendered: () => {
        if (this.#isCurrent()) {
          frame.style.visibility = "";
          this.#rendered.set(true);
        }
      },
      onError: (error) => this.#fail(error, false),
      onReadyTimeout: () =>
        this.#fail(
          new Error(t("board.widget.sandboxUnavailable")),
          derivedRemoteSandboxOrigin(
            preview.csp?.sandboxPath ? preview.csp : preview.document,
            preview.origin,
          ),
        ),
    });
    this.#transport = transport;
    const stops = [
      listen(frame, "error", () =>
        this.#fail(new Error(t("board.widget.sandboxUnavailable")), false),
      ),
      listen(window, "message", (event) => {
        if (!(event instanceof MessageEvent) || event.source !== frame.contentWindow) {
          return;
        }
        // The preview offers no widget capabilities, so nothing may keep a channel to this page.
        for (const port of event.ports) {
          port.close();
        }
        if (this.#isCurrent() && event.origin === new URL(frame.src).origin) {
          transport.handleMessage(event);
        }
      }),
    ];
    return {
      frame,
      remove: () => {
        for (const stop of stops) {
          stop();
        }
        this.retire();
        frame.remove();
      },
    };
  }

  /** Ends the transport and returns the preview grant. */
  retire(): void {
    if (!this.#retired) {
      this.#retired = true;
      this.#transport?.dispose();
      this.preview.release();
    }
  }

  #isCurrent(): boolean {
    return !this.#retired && this.preview.isCurrent() && this.isCurrentMode();
  }

  #fail(error: unknown, unreachable: boolean): void {
    if (this.#isCurrent()) {
      this.retire();
      this.#failure.set({ error, unreachable });
    }
  }

  async #loadDocument(allowScripts: boolean, abort: AbortSignal): Promise<string> {
    const ensureCurrent = () => {
      if (!this.#isCurrent() || abort.aborted) {
        throw new DOMException("Preview changed", "AbortError");
      }
    };
    ensureCurrent();
    const { client, sessionFileSource, assetBaseUrl, document, csp, html } = this.preview;
    if (csp) {
      return prepareHtmlPreviewLinks(csp.status === "ready" ? csp.html : html, allowScripts);
    }
    const content = prepareHtmlPreviewLinks(document.html, allowScripts);
    const readAssets = sessionFileSource
      ? (refs: string[]) =>
          client.request<SessionsFilesAssetsResult>("sessions.files.assets", {
            ...sessionFileSource,
            refs,
          })
      : assetBaseUrl
        ? (refs: string[]) => readGatewayDocumentAssets(assetBaseUrl, refs, abort)
        : undefined;
    if (!readAssets) {
      return content;
    }
    const prepared = await prepareHtmlPreviewAssets(content, allowScripts, (refs) => {
      ensureCurrent();
      return readAssets(refs);
    });
    ensureCurrent();
    this.#omittedAssets.set(prepared.omitted);
    return prepared.html;
  }
}
