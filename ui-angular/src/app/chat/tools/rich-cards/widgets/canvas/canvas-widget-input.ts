import { observeWindowMessage } from "@ui/lib/reactive/window-message.ts";
import { generateUUID } from "@ui/lib/uuid.ts";
import { buildWidgetInputShell, parseWidgetInputDocument } from "@ui/lib/widget-input-document.ts";
import { postWidgetTheme, registerWidgetThemeFrame } from "@ui/lib/widget-theme.ts";
import runtimeUrl from "../../../../../../../../ui/src/lib/widget-input-runtime.js" with { loader: "file" };

const MIN_HEIGHT = 48;
const MAX_HEIGHT = 8000;

/**
 * Substitute for ui/src/components/canvas-widget-input.ts, which finds its script with a Vite-only
 * URL. Here the script is a file of the build. It must stay one: the policy of the gateway allows
 * scripts from its own address only, so that `data:` and `blob:` would not run.
 */
export function createCanvasWidgetInput(options: {
  currentFrame: () => HTMLIFrameElement | undefined;
  activeHtml: () => string | undefined;
  onHeight: (height: number) => void;
}) {
  let ready = false;
  let renderedHtml = "";
  let releaseMessages: (() => void) | undefined;
  let releaseTheme: (() => void) | undefined;

  function sync(documentVisible: boolean): void {
    const frame = options.currentFrame();
    if (!frame?.isConnected || !frame.contentWindow) {
      return;
    }
    releaseMessages ??= observeWindowMessage(window, frame.contentWindow, handleMessage);
    const html = options.activeHtml();
    if (!ready || !documentVisible || html === undefined || html === renderedHtml) {
      return;
    }
    frame.contentWindow.postMessage(
      {
        type: "openclaw:widget-input",
        nodes: parseWidgetInputDocument(html),
        reset: !html.startsWith(renderedHtml),
      },
      "*",
    );
    renderedHtml = html;
  }

  function handleMessage(event: Event): void {
    const frame = options.currentFrame();
    if (
      !(event instanceof MessageEvent) ||
      !frame?.isConnected ||
      event.source !== frame.contentWindow ||
      event.origin !== "null"
    ) {
      return;
    }
    if (event.data?.type === "openclaw:widget-input-ready") {
      ready = true;
      releaseTheme ??= registerWidgetThemeFrame(frame, "*");
      postWidgetTheme(frame);
      sync(document.visibilityState !== "hidden");
    } else if (
      event.data?.type === "openclaw:widget-size" &&
      typeof event.data.height === "number" &&
      Number.isFinite(event.data.height) &&
      event.data.height > 0
    ) {
      options.onHeight(
        Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.trunc(event.data.height))),
      );
    }
  }

  return {
    sync,
    createShell: () =>
      buildWidgetInputShell(generateUUID(), new URL(runtimeUrl, import.meta.url).href),
    clear() {
      ready = false;
      renderedHtml = "";
      releaseMessages?.();
      releaseMessages = undefined;
      releaseTheme?.();
      releaseTheme = undefined;
    },
  };
}
