import { DestroyRef, effect, signal, untracked } from "@angular/core";
import {
  MARKDOWN_LINK_DISPLAY_TARGET_SELECTOR,
  registerSessionTitleTarget,
} from "@ui/components/markdown-link-display.ts";
import type { ChatRowDisplay } from "@ui/lib/chat/row-display-facts.ts";
import type { MarkdownContent } from "@ui/lib/markdown-content.ts";
import { MarkdownDomReconciler, type MarkdownDomMedia } from "@ui/lib/markdown-dom-reconciler.ts";
import { adapterInjector, type AdapterOptions } from "../../core/adapters/owner-context";

const PREVIEW_INTERVAL_MS = 50;

type StreamedMarkdown = {
  messageKey: string;
  source: string;
  parts:
    | readonly [MarkdownContent, MarkdownContent]
    | (() => readonly [MarkdownContent, MarkdownContent]);
  deferFormatting?: boolean;
};

export type MarkdownContentValue = MarkdownContent | StreamedMarkdown;

export type MarkdownRefValue = {
  /** Pass only content from the markdown modules: it is inserted as it is. */
  content: MarkdownContentValue;
  media?: MarkdownDomMedia;
  incremental?: boolean;
  prepareContent?: (content: MarkdownContent) => MarkdownContent;
  connected?: boolean;
  onUpdate?: () => void;
};

function isStreamed(content: MarkdownContentValue): content is StreamedMarkdown {
  return typeof content !== "string" && !("fragment" in content);
}

/**
 * Angular version of ui/src/components/markdown-dom-ref.ts. Keeps the element passed to the
 * returned function in step with `read`, which may read signals. Nodes that did not change stay,
 * and with them selection and decorations. The content is removed with the injection context.
 */
export function createMarkdownRef(
  read: () => MarkdownRefValue,
  display?: (() => ChatRowDisplay | undefined) | null,
  options?: AdapterOptions,
): (element: ParentNode) => void {
  const injector = adapterInjector(createMarkdownRef, options);
  const owner = signal<MarkdownDomReconciler | undefined>(undefined);
  const retry = signal(0);
  let destroyed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pendingPreview = false;
  const cancel = () => {
    clearTimeout(timer);
    timer = undefined;
    pendingPreview = false;
  };

  const apply = (
    reconciler: MarkdownDomReconciler,
    value: MarkdownRefValue,
    parts: readonly [MarkdownContent, MarkdownContent] | undefined,
  ) => {
    const { content, media } = value;
    if (!isStreamed(content)) {
      cancel();
      reconciler.updateHtml(
        value.prepareContent ? value.prepareContent(content) : content,
        media,
        value.incremental,
      );
    } else if (!parts) {
      reconciler.preview(content.source);
      pendingPreview = true;
      return;
    } else {
      cancel();
      reconciler.update(content.messageKey, content.source, parts, media);
      if (content.deferFormatting && !media) {
        timer = setTimeout(() => {
          timer = undefined;
          if (pendingPreview) {
            pendingPreview = false;
            retry.update((previous) => previous + 1);
          }
        }, PREVIEW_INTERVAL_MS);
      }
    }
    value.onUpdate?.();
  };

  effect(
    () => {
      retry();
      const reconciler = owner();
      const value = read();
      if (!reconciler) {
        return;
      }
      const { content, media } = value;
      let parts: readonly [MarkdownContent, MarkdownContent] | undefined;
      if (isStreamed(content)) {
        // Within the interval, appended text is shown unformatted instead of parsed again.
        const preview =
          content.deferFormatting &&
          !media &&
          timer !== undefined &&
          reconciler.canPreview(content.messageKey, content.source);
        if (!preview) {
          parts = typeof content.parts === "function" ? content.parts() : content.parts;
        }
      }
      untracked(() => {
        reconciler.setConnected(value.connected ?? true);
        apply(reconciler, value, parts);
      });
    },
    { injector },
  );
  injector.get(DestroyRef).onDestroy(() => {
    destroyed = true;
    cancel();
    untracked(owner)?.dispose();
  });

  return (element) => {
    if (destroyed) {
      return;
    }
    untracked(() => {
      cancel();
      owner()?.dispose();
      owner.set(
        new MarkdownDomReconciler(
          element,
          display
            ? (target, label) => registerSessionTitleTarget(target, label, display())
            : registerSessionTitleTarget,
          display ? MARKDOWN_LINK_DISPLAY_TARGET_SELECTOR : undefined,
        ),
      );
    });
  };
}
