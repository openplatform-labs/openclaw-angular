import { signal, type DestroyRef, type Signal } from "@angular/core";
import { formatComposerSessionLink } from "@ui/lib/chat/composer-session-link.ts";
import { focusComposerInput, readComposerEditor } from "@ui/lib/composer-input.ts";
import { cancelLayout, scheduleLayout } from "@ui/lib/layout-frame.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import {
  readSessionDragData,
  readSessionDragTitle,
  sessionDragActive,
} from "@ui/lib/sessions/drag.ts";
import type { ChatPaneElement } from "@ui/pages/chat/chat-pane-elements.ts";
import { resolveSplitDropZone, type SplitDropZone } from "@ui/pages/chat/split-drop-zone.ts";

export type DropIndicator = {
  readonly pane: ChatPaneElement;
  readonly paneId: string;
  /** Set while the session is held over a composer, which takes it as a reference. */
  readonly composer?: Element | null;
  readonly x: number;
  readonly y: number;
};

export type ChatPageDropIndicator = {
  readonly indicator: Signal<DropIndicator | null>;
  clear(): void;
};

type DropIndicatorOptions = {
  basePath: () => string;
  sessionSplitAvailable: () => boolean;
  applySessionDrop: (sessionKey: string, paneId: string, zone: SplitDropZone) => void;
};

/** Sessions that are dragged from the sidebar onto a pane or into its composer. */
export function createChatPageDropIndicator(
  host: HTMLElement,
  options: DropIndicatorOptions,
  destroyRef: DestroyRef,
): ChatPageDropIndicator {
  const indicator = signal<DropIndicator | null>(null);
  /** Names this page to the shared layout frame. */
  const layoutOwner = {};
  let entered: EventTarget | null = null;

  const clear = () => {
    entered = null;
    cancelLayout(layoutOwner);
    indicator.set(null);
  };

  const preview = (target: DropIndicator) =>
    scheduleLayout(layoutOwner, () => () => {
      if (host.isConnected && (target.composer || options.sessionSplitAvailable())) {
        indicator.set(target);
      }
    });

  const appendReference = (input: HTMLTextAreaElement, key: string, transfer: DataTransfer) => {
    const end = input.value.length;
    const title = readSessionDragTitle(transfer);
    const reference = title ? formatComposerSessionLink(title, key, options.basePath()) : key;
    const text = `${/\S$/u.test(input.value) ? " " : ""}${reference} `;
    focusComposerInput(input, { preventScroll: true });
    const editor = readComposerEditor(input);
    if (editor) {
      editor.replace(text, end, end);
      return;
    }
    input.setSelectionRange(end, end);
    if (!input.ownerDocument.execCommand("insertText", false, text)) {
      input.setRangeText(text, end, end, "end");
      input.dispatchEvent(
        new InputEvent("input", { bubbles: true, inputType: "insertFromDrop", data: text }),
      );
    }
  };

  /** `capture`: before the composer's own file drop sees the event. */
  const drag = (event: DragEvent, capture = false) => {
    const transfer = event.dataTransfer;
    if (!transfer || !sessionDragActive(transfer)) {
      return;
    }
    const over = event.type === "dragover";
    const target = event.target instanceof Element ? event.target : null;
    const pane = target?.closest<ChatPaneElement>("openclaw-chat-pane, [data-unbound-pane-id]");
    const composer = capture ? target?.closest(".agent-chat__input--chat") : undefined;
    const input = composer ? pane?.composerElement : undefined;
    if (capture) {
      if (!input || !composer?.contains(input)) {
        return;
      }
      event.stopPropagation();
    } else if (!options.sessionSplitAvailable()) {
      if (over) {
        clear();
      }
      return;
    }
    event.preventDefault();
    const editable = !input?.disabled && !input?.readOnly;
    if (over || capture) {
      transfer.dropEffect = editable ? "copy" : "none";
    }
    const paneId = pane?.paneId ?? pane?.dataset["unboundPaneId"];
    const { clientX: x, clientY: y } = event;
    if (pane && host.contains(pane) && editable) {
      if (over && paneId) {
        preview({ pane, paneId, x, y, composer });
        return;
      }
      const key = !over && readSessionDragData(transfer);
      if (key && input) {
        appendReference(input, key, transfer);
      } else if (key && paneId) {
        options.applySessionDrop(
          key,
          paneId,
          resolveSplitDropZone(pane.getBoundingClientRect(), x, y),
        );
      }
    }
    clear();
  };

  const composerDrag = (event: DragEvent) => drag(event, true);
  const paneDrag = (event: DragEvent) => drag(event);
  const stops = [
    listen(host, "dragover", composerDrag, true),
    listen(host, "drop", composerDrag, true),
    listen(host, "dragover", paneDrag),
    listen(
      host,
      "dragenter",
      (event) => {
        entered = event.target;
      },
      true,
    ),
    listen(
      host,
      "dragleave",
      (event) => {
        if (event.target === entered) {
          clear();
        }
      },
      true,
    ),
    listen(host, "drop", paneDrag),
    listen(window, "dragend", clear),
  ];
  destroyRef.onDestroy(() => {
    for (const stop of stops) {
      stop();
    }
    clear();
  });
  return { indicator: indicator.asReadonly(), clear };
}
