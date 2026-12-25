import { DestroyRef, inject, signal } from "@angular/core";
import { widgetInspectionAnchor } from "@ui/components/canvas-widget-inspection.ts";
import { registerChatToolWidgetsEnglish } from "@ui/i18n/locales/en-chat-tool-widgets.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  WIDGET_COMMENT_INTENT,
  type WidgetCommentIntent,
} from "@ui/pages/chat/components/widget-comment-intent.ts";
import { ToastService } from "../../../../core/toasts/toast.service";
import type { CanvasWidgetElement } from "./canvas/canvas-widget-view";

registerEnglishCatalog(registerChatToolWidgetsEnglish);

/**
 * The pen of a widget: the person picks a part of it, and the composer opens a comment on that part
 * (`WIDGET_COMMENT_INTENT`). Port of ui/src/pages/chat/components/widget-comment-interaction.ts.
 */
export function createWidgetCommentInteraction(options: {
  readonly source: () => CanvasWidgetElement | undefined;
  readonly title: () => string;
  readonly enabled: () => boolean;
  readonly panel: () => HTMLElement | undefined;
  readonly pen: () => HTMLButtonElement | undefined;
}) {
  const toasts = inject(ToastService);
  const inspecting = signal(false);
  const outline = signal<DOMRect | undefined>(undefined);
  let stopInspection: (() => void) | undefined;
  let editor: AbortController | undefined;

  const focusPen = () => options.pen()?.focus({ preventScroll: true });
  const reset = () => {
    stopInspection?.();
    editor?.abort();
    editor = undefined;
  };
  inject(DestroyRef).onDestroy(reset);

  /** A box in the frame, measured from the panel around it, which may be scaled. */
  function outlineOf(frame: HTMLIFrameElement, rect: DOMRect): DOMRect | undefined {
    const panel = options.panel();
    if (!panel) {
      return undefined;
    }
    const box = widgetInspectionAnchor(frame, rect);
    const panelBox = panel.getBoundingClientRect();
    const scaleX = panelBox.width / panel.offsetWidth || 1;
    const scaleY = panelBox.height / panel.offsetHeight || 1;
    return new DOMRect(
      (box.left - panelBox.left) / scaleX,
      (box.top - panelBox.top) / scaleY,
      box.width / scaleX,
      box.height / scaleY,
    );
  }

  function toggle(): void {
    if (stopInspection) {
      stopInspection();
      return;
    }
    const source = options.source();
    if (!source) {
      return;
    }
    editor?.abort();
    const listeners = new AbortController();
    const stop = source.startInspection((event) => {
      if (event.kind === "cancel") {
        listeners.abort();
        stopInspection = undefined;
        inspecting.set(false);
        outline.set(undefined);
        if (document.activeElement === source.previewFrame) {
          focusPen();
        }
        return;
      }
      if (event.kind === "hover") {
        const { previewFrame } = source;
        outline.set(previewFrame && event.rect ? outlineOf(previewFrame, event.rect) : undefined);
        return;
      }
      const anchor = widgetInspectionAnchor(event.frame, event.rect);
      stopInspection?.();
      const owner = new AbortController();
      editor = owner;
      const panel = options.panel();
      const detail: WidgetCommentIntent = {
        text: `${options.title()} — ${event.label}`,
        anchor,
        signal: owner.signal,
        current: () =>
          panel?.isConnected === true &&
          source.presentationActive &&
          options.source() === source &&
          source.previewFrame === event.frame &&
          options.enabled(),
        onCancel: focusPen,
      };
      const unanswered = panel?.dispatchEvent(
        new CustomEvent(WIDGET_COMMENT_INTENT, { detail, bubbles: true, cancelable: true }),
      );
      if (unanswered !== false) {
        owner.abort();
        focusPen();
      }
    });
    if (!stop) {
      toasts.show({ severity: "error", message: t("chat.toolCards.widgetInspectUnavailable") });
      return;
    }
    stopInspection = stop;
    inspecting.set(true);
    listen(
      document,
      "pointerdown",
      ({ target }) => {
        if (!(target instanceof Node && options.pen()?.contains(target))) {
          stop();
        }
      },
      { capture: true, signal: listeners.signal },
    );
    listen(
      document,
      "keydown",
      (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          stop();
          focusPen();
        }
      },
      { signal: listeners.signal },
    );
  }

  return {
    inspecting: inspecting.asReadonly(),
    /** The part under the pointer. */
    outline: outline.asReadonly(),
    toggle,
    reset,
  };
}
