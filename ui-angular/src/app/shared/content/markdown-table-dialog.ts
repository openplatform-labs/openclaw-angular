import {
  getRenderedMarkdownMathSource,
  rememberRenderedMarkdownMathSource,
} from "@ui/components/markdown-math-element.ts";
import { t } from "@ui/i18n/index.ts";
import { anchorFromNavigationEvent } from "@ui/lib/navigation-click.ts";
import { listen } from "@ui/lib/reactive/listener.ts";

/** What a table dialog shows. The view supplies the modal, its close control and focus. */
export type ExpandedMarkdownTable = {
  label: string;
  closeLabel: string;
  /** Holds the copied table. Following a link in it closes the dialog. */
  content: HTMLElement;
  /** Attach the dialog inside this element, so its click handling covers the copied links. */
  owner: HTMLElement;
  /** Receives focus when the dialog closes. */
  returnFocus: HTMLElement;
  /** Call for every dismissal. It removes the dialog through the function the view returned. */
  close: () => void;
};

/** The view-independent part of ui/src/components/markdown-table-dialog.ts. */
export function expandMarkdownTable(
  table: HTMLTableElement,
  trigger: HTMLElement,
  owner: HTMLElement,
  close: () => void,
  stopListeners: Array<() => void>,
): ExpandedMarkdownTable {
  const dismissLink = (event: Event) => {
    const anchor = anchorFromNavigationEvent(event);
    if (!anchor || (event instanceof KeyboardEvent && event.key !== "Enter" && event.key !== " ")) {
      return;
    }
    setTimeout(() => {
      if (
        event.type === "click" ||
        event.defaultPrevented ||
        (event instanceof MouseEvent && event.button === 1 && anchor.hasAttribute("href"))
      ) {
        close();
      }
    }, 0);
  };
  const content = document.createElement("div");
  content.className = "markdown-table-dialog chat-text";
  const sourceStyle = getComputedStyle(table);
  content.dir = sourceStyle.direction;
  for (const event of ["click", "auxclick", "keydown"]) {
    stopListeners.push(listen(content, event, dismissLink));
  }
  const clone = document.importNode(table, true);
  clone.classList.toggle(
    "hex-palette",
    sourceStyle.getPropertyValue("--hex-palette").trim() !== "none",
  );
  const originals = table.getElementsByTagName("openclaw-markdown-math");
  const copies = clone.getElementsByTagName("openclaw-markdown-math");
  for (let index = 0; index < originals.length; index += 1) {
    const source = getRenderedMarkdownMathSource(originals[index]!);
    if (source) {
      rememberRenderedMarkdownMathSource(copies[index]!, source);
    }
  }
  content.append(clone);
  return {
    label: t("common.expandedTable"),
    closeLabel: t("common.closeTable"),
    content,
    owner,
    returnFocus: trigger,
    close,
  };
}
