import { isRecord } from "@openclaw/normalization-core/record-coerce";
import { dispatchWidgetPrompt } from "@ui/components/mcp-app-security.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { postWidgetTheme, registerWidgetThemeFrame } from "@ui/lib/widget-theme.ts";

const SIZE = "openclaw:widget-size";
const PROMPT_OFFER = "openclaw:widget-prompt-offer";
const PROMPT = "openclaw:widget-prompt";
const PROMPT_HOST_READY = "openclaw:widget-prompt-host-ready";
const CHAT_HOST = "openclaw:widget-chat-host";
const MIN_HEIGHT = 48;
const MAX_HEIGHT = 8000;

type FrameHost = {
  /** The page in the frame says how high it is. */
  readonly resize: (height: number) => void;
  /** Whether the person may send a message from the page in the frame right now. */
  readonly promptAllowed: () => boolean;
};

const hosts = new WeakMap<HTMLIFrameElement, FrameHost>();
/** The frames that have loaded a page, which may send messages. */
const loadedFrames = new Set<HTMLIFrameElement>();
const everLoaded = new WeakSet<HTMLIFrameElement>();
const promptFrames = new WeakSet<HTMLIFrameElement>();
const adoptedFrames = new WeakSet<HTMLIFrameElement>();
const pendingPorts = new WeakMap<object, MessagePort>();
const offeredSources = new WeakSet<object>();
const sizeWindows = new WeakSet<Window>();
const offerWindows = new WeakSet<Window>();

function adoptPromptPort(frame: HTMLIFrameElement): void {
  const source = frame.contentWindow;
  if (adoptedFrames.has(frame) || !promptFrames.has(frame) || !source) {
    return;
  }
  const port = pendingPorts.get(source);
  if (!port) {
    return;
  }
  adoptedFrames.add(frame);
  pendingPorts.delete(source);
  listen(port, "message", ({ data }) => {
    if (isRecord(data) && data["type"] === PROMPT && hosts.get(frame)?.promptAllowed()) {
      void dispatchWidgetPrompt(frame, data["prompt"], frame.getAttribute("src") ?? "");
    }
  });
  port.start();
  port.postMessage({ type: PROMPT_HOST_READY });
}

function listenForSizes(): void {
  if (sizeWindows.has(window)) {
    return;
  }
  sizeWindows.add(window);
  listen(window, "message", (event) => {
    const data: unknown = event.data;
    if (!isRecord(data) || data["type"] !== SIZE) {
      return;
    }
    const { height } = data;
    if (typeof height !== "number" || !Number.isFinite(height)) {
      return;
    }
    for (const frame of loadedFrames) {
      if (!frame.isConnected) {
        loadedFrames.delete(frame);
      } else if (frame.contentWindow === event.source) {
        hosts.get(frame)?.resize(Math.min(Math.max(Math.trunc(height), MIN_HEIGHT), MAX_HEIGHT));
        return;
      }
    }
  });
}

/** A page offers its port once, before anything else in it runs. Later offers are refused. */
function listenForPromptOffers(): void {
  if (offerWindows.has(window)) {
    return;
  }
  offerWindows.add(window);
  listen(window, "message", (event) => {
    const data: unknown = event.data;
    if (!isRecord(data) || data["type"] !== PROMPT_OFFER) {
      return;
    }
    const { source } = event;
    const port = event.ports[0];
    // Only a sandboxed page has no origin of its own.
    if (!source || !port || event.origin !== "null") {
      return;
    }
    if (offeredSources.has(source)) {
      port.close();
      return;
    }
    offeredSources.add(source);
    pendingPorts.set(source, port);
    for (const frame of loadedFrames) {
      if (frame.contentWindow === source) {
        adoptPromptPort(frame);
        return;
      }
    }
  });
}

/** Gives a sandboxed frame of the transcript its theme, its height and its way into the chat. */
export function hostWidgetFrame(
  frame: HTMLIFrameElement,
  options: FrameHost & { readonly promptCapable: boolean },
): { loaded: () => void; release: () => void } {
  listenForSizes();
  if (options.promptCapable) {
    listenForPromptOffers();
  }
  hosts.set(frame, options);
  const releaseTheme = registerWidgetThemeFrame(frame, "*");
  return {
    loaded: () => {
      everLoaded.add(frame);
      loadedFrames.add(frame);
      if (options.promptCapable) {
        promptFrames.add(frame);
        adoptPromptPort(frame);
      }
      postWidgetTheme(frame);
      frame.contentWindow?.postMessage({ type: CHAT_HOST }, "*");
    },
    release: () => {
      releaseTheme();
      loadedFrames.delete(frame);
      hosts.delete(frame);
    },
  };
}

/** The page in the frame has its port, and a new address would take it away. */
export const hasPromptPort = (frame: HTMLIFrameElement): boolean => adoptedFrames.has(frame);

export const hasLoadedPage = (frame: HTMLIFrameElement): boolean => everLoaded.has(frame);
