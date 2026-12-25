import { listen } from "@ui/lib/reactive/listener.ts";

export type SessionSelection = {
  readonly selectedKeys: () => ReadonlySet<string>;
  readonly clear: () => void;
};

/** The row view puts the session key here. */
export const SESSION_ROW_ATTRIBUTE = "data-session-key";
/** The link of a row that is not nested below another one. Only those can be selected. */
export const SELECTABLE_SESSION_LINK_ATTRIBUTE = "data-session-select";

const OVERLAY = '[role="menu"], [role="dialog"], [role="alertdialog"], dialog[open]';

/**
 * Clears the multiple selection of sessions on Escape and on a click elsewhere. Menus and dialogs
 * act on the selection, so clicks in them keep it.
 */
export function dismissSelectionOutside(
  host: HTMLElement,
  { selectedKeys, clear }: SessionSelection,
): () => void {
  const document = host.ownerDocument;
  const pointed = (event: MouseEvent) => {
    if (selectedKeys().size === 0) {
      return;
    }
    const path = event.composedPath();
    const elements = path.filter((node) => node instanceof HTMLElement);
    if (elements.some(isOverlay)) {
      return;
    }
    const extending = event.type === "click" && (event.altKey || event.shiftKey);
    const keeps = (element: HTMLElement) =>
      selectedKeys().has(element.getAttribute(SESSION_ROW_ATTRIBUTE) ?? "") ||
      (extending && element.hasAttribute(SELECTABLE_SESSION_LINK_ATTRIBUTE));
    if (!path.includes(host) || !elements.some(keeps)) {
      clear();
    }
  };
  const stops = [
    listen(document, "click", pointed, true),
    listen(document, "contextmenu", pointed, true),
    listen(document, "keydown", (event) => {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        !event.isComposing &&
        selectedKeys().size > 0
      ) {
        clear();
      }
    }),
  ];
  return () => stops.forEach((stop) => stop());
}

function isOverlay(element: HTMLElement): boolean {
  return (
    element.matches(OVERLAY) ||
    (element.hasAttribute("popover") && element.matches(":popover-open"))
  );
}
