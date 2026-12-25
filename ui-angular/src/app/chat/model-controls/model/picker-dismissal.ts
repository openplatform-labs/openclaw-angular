import { DestroyRef, DOCUMENT, inject } from "@angular/core";
import { registryFor } from "@ui/components/overlay-registry.ts";
import { consumeTooltipEscape } from "@ui/components/tooltip-owner.ts";
import { focusComposerInput } from "@ui/lib/composer-input.ts";
import { listen } from "@ui/lib/reactive/listener.ts";

/** On these screens a picker of the composer opens above the whole composer. */
export const COMPACT_PICKER_QUERY =
  "(max-width: 640px), (max-width: 932px) and (max-height: 500px) and (orientation: landscape)";

type InvocationMenu = {
  /** The element of the menus, while one of them is open. */
  readonly element: () => HTMLElement | null | undefined;
  readonly textarea: () => HTMLTextAreaElement | null;
  readonly dismiss: (reason: "outside" | "escape") => void;
};

const documents = new WeakMap<Document, { menus: Set<InvocationMenu>; stop: () => void }>();

function connect(document: Document, menus: ReadonlySet<InvocationMenu>): () => void {
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  listen(
    document,
    "pointerdown",
    (event) => {
      const path = event.composedPath();
      for (const menu of [...menus]) {
        const element = menu.element();
        if (element?.isConnected && !path.includes(element)) {
          menu.dismiss("outside");
        }
      }
    },
    options,
  );
  const onKeydown = (event: Event) => {
    if (
      !(event instanceof KeyboardEvent) ||
      event.isComposing ||
      event.keyCode === 229 ||
      event.defaultPrevented ||
      consumeTooltipEscape(event, document) ||
      event.key !== "Escape" ||
      event
        .composedPath()
        .some((node) => node instanceof Element && node.matches(".shell-nav[aria-modal='true']")) ||
      // An open picker or dialog comes first.
      registryFor(document).stack.at(-1)?.open
    ) {
      return;
    }
    const menu = [...menus].find((entry) => entry.element()?.isConnected);
    if (!menu) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    menu.dismiss("escape");
    focusComposerInput(menu.textarea(), { preventScroll: true });
  };
  if (document.defaultView) {
    listen(document.defaultView, "keydown", onKeydown, options);
  }
  return () => controller.abort();
}

/**
 * Closes the menus of the composer (commands, mentions, emoji) when the person presses outside or
 * uses Escape. All composers of a document share the listeners.
 *
 * Port of the dismissal in ui/src/pages/chat/components/chat-picker-overlay.ts. Call it in an
 * injection context.
 */
export function connectInvocationMenus(menu: InvocationMenu): void {
  const document = inject(DOCUMENT);
  let shared = documents.get(document);
  if (!shared) {
    const menus = new Set<InvocationMenu>();
    shared = { menus, stop: connect(document, menus) };
    documents.set(document, shared);
  }
  const { menus, stop } = shared;
  menus.add(menu);
  inject(DestroyRef).onDestroy(() => {
    menus.delete(menu);
    if (menus.size === 0) {
      documents.delete(document);
      stop();
    }
  });
}
