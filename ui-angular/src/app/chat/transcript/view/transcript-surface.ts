import { computed, DestroyRef, effect, signal, untracked } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { routeIdFromPath } from "@ui/app-route-paths.ts";
import { handleMarkdownCodeBlockClick } from "@ui/components/markdown-code-blocks.ts";
import {
  markdownFileLinkFromEvent,
  markdownFileLinkFromKeyboardEvent,
} from "@ui/components/markdown-file-links.ts";
import {
  markdownSessionLinkFromEvent,
  markdownSessionLinkFromKeyboardEvent,
} from "@ui/components/markdown-session-links.ts";
import { handleMarkdownTableInteraction } from "@ui/components/markdown-tables.ts";
import {
  anchorFromNavigationEvent,
  shouldHandleNavigationClick,
} from "@ui/lib/navigation-click.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { watchChatSearchHighlight } from "@ui/pages/chat/components/chat-search-highlight.ts";
import {
  getTranscriptState,
  handleTranscriptContextMenu,
  handleTranscriptCopy,
  handleTranscriptPointerUp,
  handleTranscriptSelectionMouseDown,
  registerTranscriptElement,
  type ChatThreadProps,
} from "@ui/pages/chat/components/chat-thread-interactions.ts";
import {
  WIDGET_COMMENT_INTENT,
  type WidgetCommentIntent,
} from "@ui/pages/chat/components/widget-comment-intent.ts";
import { retainLinkFaviconCache } from "@ui/pages/chat/link-favicon-cache.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";
import { markdownBlocksRef } from "../../../shared/content/markdown-blocks-ref";
import type { Transcript } from "../engine/transcript";
import type { TranscriptProps } from "../engine/transcript-props";
import type { TranscriptView } from "./transcript-view";

/** A link to a template was pointed at, focused or clicked. */
export type TemplateReferenceIntent = {
  anchor: HTMLAnchorElement;
  client: GatewayBrowserClient;
  sessionKey: string;
  type: string;
};

/** `LinkReaderPrefetchOwner` of ui/src/components/link-reader-prefetch-owner.ts. */
export type LinkPreviewLoader = {
  update(root: HTMLElement, sessionKey: string, presented: boolean, connected: boolean): void;
  disconnect(): void;
};

export type TranscriptSurfaceOptions = AdapterOptions & {
  transcript: Transcript;
  view: Pick<TranscriptView, "presented" | "session" | "body">;
  props: () => TranscriptProps;
  /** Shows a card for a template link. Without it such a link is a normal link. */
  onTemplateReference?: (intent: TemplateReferenceIntent | null) => void;
  /** Loads the previews of links on screen before the reader points at them. */
  createLinkPreviews?: () => LinkPreviewLoader;
};

/** What the reader does with the content of the transcript. */
export interface TranscriptSurface {
  /**
   * Call it with the scrolling element when it is rendered. It has the class `chat-thread`,
   * `tabindex="0"` and `role="log"`. The result releases it; destroying the view does too.
   */
  connect(element: HTMLElement): () => void;
}

const plainKey = (event: KeyboardEvent) =>
  !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
const activates = (event: KeyboardEvent) =>
  !event.defaultPrevented && !event.isComposing && (event.key === "Enter" || event.key === " ");

/**
 * Links, selection, copying, the message menu and history paging of the transcript. Angular
 * version of the event handling in ui/src/pages/chat/components/chat-thread-view.tsx.
 */
export function createTranscriptSurface(options: TranscriptSurfaceOptions): TranscriptSurface {
  const injector = adapterInjector(createTranscriptSurface, options);
  const { transcript, view } = options;
  const props = computed(options.props);
  const read = () => untracked(props);
  const root = signal<HTMLElement | undefined>(undefined);
  let release: (() => void) | undefined;
  let destroyed = false;
  const session = () => untracked(view.session);
  const messageElements = () => session()?.messageElements.elements.values() ?? [];
  // ui/src builds this type from .tsx files, so here it accepts everything.
  const interactionProps = (): ChatThreadProps => read();

  const templateReference = (event: Event): boolean => {
    const { gatewayClient: client, applicationContext, sessionKey } = read();
    const anchor = anchorFromNavigationEvent(event);
    if (
      !options.onTemplateReference ||
      !anchor?.matches("a.markdown-template-link") ||
      !client ||
      !applicationContext
    ) {
      return false;
    }
    if (event.type === "click") {
      event.preventDefault();
    }
    options.onTemplateReference({ anchor, client, sessionKey, type: event.type });
    return true;
  };
  const managedArtifact = (event: Event): boolean => {
    const anchor = anchorFromNavigationEvent(event);
    if (
      !anchor ||
      anchor.hasAttribute("download") ||
      !read().onOpenManagedArtifact?.(anchor.href)
    ) {
      return false;
    }
    event.preventDefault();
    return true;
  };
  const cronRun = (event: Event): boolean => {
    const anchor = anchorFromNavigationEvent(event);
    const { onNavigate } = read();
    if (!onNavigate || !anchor?.hasAttribute("data-cron-run-link")) {
      return false;
    }
    event.preventDefault();
    onNavigate("cron", { search: anchor.search });
    return true;
  };
  const pluginPage = (event: MouseEvent) => {
    const anchor = anchorFromNavigationEvent(event);
    const { onNavigate, basePath } = read();
    if (
      !onNavigate ||
      !anchor ||
      anchor.hasAttribute("download") ||
      (anchor.target && anchor.target !== "_self")
    ) {
      return;
    }
    const url = URL.parse(anchor.href, window.location.href);
    if (
      url?.origin === window.location.origin &&
      routeIdFromPath(url.pathname, basePath) === "plugin"
    ) {
      event.preventDefault();
      onNavigate("plugin", { pathname: url.pathname, search: url.search, hash: url.hash });
    }
  };

  const keyDown = (event: KeyboardEvent) => {
    if (activates(event) && ((plainKey(event) && managedArtifact(event)) || cronRun(event))) {
      return;
    }
    const { onOpenWorkspaceFile, onOpenSessionLink, basePath } = read();
    const file = markdownFileLinkFromKeyboardEvent(event);
    if (file) {
      onOpenWorkspaceFile?.(file);
      return;
    }
    const target = markdownSessionLinkFromKeyboardEvent(event, basePath);
    if (target) {
      onOpenSessionLink?.(target);
      return;
    }
    transcript.history?.intent(event);
  };
  const click = (event: MouseEvent) => {
    handleMarkdownCodeBlockClick(event);
    handleMarkdownTableInteraction(event);
    const navigation = shouldHandleNavigationClick(event);
    if (navigation && (templateReference(event) || managedArtifact(event) || cronRun(event))) {
      return;
    }
    const { onOpenWorkspaceFile, onOpenSessionLink, basePath } = read();
    const file = markdownFileLinkFromEvent(event);
    if (file) {
      onOpenWorkspaceFile?.(file);
      return;
    }
    const target = markdownSessionLinkFromEvent(event, basePath);
    if (target && navigation) {
      event.preventDefault();
      onOpenSessionLink?.(target);
    } else if (navigation) {
      pluginPage(event);
    }
  };
  const widgetComment = (event: Event) => {
    const { onAddToChat } = read();
    if (!(event instanceof CustomEvent) || !untracked(view.presented) || !onAddToChat) {
      return;
    }
    const widget: WidgetCommentIntent = event.detail;
    event.stopPropagation();
    event.preventDefault();
    onAddToChat({ text: widget.text, start: 0, end: widget.text.length }, widget.anchor, widget);
  };

  const listenTo = (element: HTMLElement): (() => void) => {
    const listeners = new AbortController();
    const { signal: abort } = listeners;
    const on = { signal: abort };
    let stopSelection: (() => void) | undefined;
    const historyIntent = (event: Event) => transcript.history?.intent(event);
    for (const type of ["wheel", "touchstart", "touchmove"]) {
      listen(element, type, historyIntent, { passive: true, signal: abort });
    }
    listen(element, "touchend", historyIntent, on);
    listen(element, "touchcancel", historyIntent, on);
    listen(element, "pointerover", templateReference, on);
    listen(
      element,
      "focusin",
      (event) => {
        templateReference(event);
        session()?.handleFocusIn(event);
      },
      on,
    );
    listen(element, "focusout", (event) => session()?.handleFocusOut(event), on);
    listen(element, "keydown", keyDown, on);
    listen(element, "click", click, on);
    listen(
      element,
      "mousedown",
      (event) => {
        stopSelection?.();
        stopSelection = handleTranscriptSelectionMouseDown(event);
      },
      on,
    );
    listen(
      element,
      "pointerdown",
      (event) => {
        if (event.button === 2 && event.target instanceof Element) {
          event.target.setPointerCapture(event.pointerId);
        }
      },
      on,
    );
    listen(element, "copy", handleTranscriptCopy, on);
    listen(
      element,
      "contextmenu",
      (event) => handleTranscriptContextMenu(event, interactionProps(), messageElements()),
      on,
    );
    listen(
      element,
      "pointerup",
      (event) => handleTranscriptPointerUp(event, interactionProps(), messageElements()),
      on,
    );
    listen(element, WIDGET_COMMENT_INTENT, widgetComment, on);
    return () => {
      stopSelection?.();
      listeners.abort();
    };
  };

  const paneId = computed(() => props().paneId);
  const onScreen = computed(() => (view.presented() ? root() : undefined));
  effect(
    (onCleanup) => {
      const element = root();
      if (element) {
        onCleanup(registerTranscriptElement(paneId(), element));
      }
    },
    { injector },
  );
  effect(
    (onCleanup) => {
      const element = onScreen();
      if (element) {
        const { search } = getTranscriptState(paneId());
        const stop = untracked(() => watchChatSearchHighlight(element, search));
        onCleanup(() => {
          stop();
          options.onTemplateReference?.(null);
        });
      }
    },
    { injector },
  );
  const faviconFetcher = computed(() => props().fetchLinkFavicon);
  effect(
    (onCleanup) => {
      const fetcher = faviconFetcher();
      if (fetcher) {
        onCleanup(retainLinkFaviconCache(fetcher));
      }
    },
    { injector },
  );

  const markdown = markdownBlocksRef(
    () => props().transcriptVisible ?? true,
    (links) => read().onWorkspaceFileLinks?.(links),
    () => props().workspaceFileLinkScope,
    { injector },
  );
  const linkPreviews = options.createLinkPreviews?.();
  if (linkPreviews) {
    effect(
      () => {
        const element = root();
        const { sessionKey, gatewayClient } = props();
        const body = view.body();
        const placeholder = body.kind === "loading" && body.skeleton !== undefined;
        const active = view.presented() && !placeholder;
        const connected = Boolean(gatewayClient?.connected);
        untracked(() => {
          if (element) {
            linkPreviews.update(element, sessionKey, active, connected);
          } else {
            linkPreviews.disconnect();
          }
        });
      },
      { injector },
    );
  }

  injector.get(DestroyRef).onDestroy(() => {
    destroyed = true;
    linkPreviews?.disconnect();
    release?.();
  });

  return {
    connect(element) {
      release?.();
      if (destroyed) {
        return () => undefined;
      }
      const stop = listenTo(element);
      root.set(element);
      markdown(element);
      const releaseElement = () => {
        if (release !== releaseElement) {
          return;
        }
        release = undefined;
        stop();
        root.set(undefined);
      };
      release = releaseElement;
      return releaseElement;
    },
  };
}
