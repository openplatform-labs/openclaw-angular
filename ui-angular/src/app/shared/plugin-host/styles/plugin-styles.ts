import styles from "./plugin-views.css" with { loader: "text" };

let element: HTMLStyleElement | undefined;

/**
 * Puts the styles that plugins expect on the page, with the first thing that a plugin shows. They
 * stay from then on. They go first, so that a stylesheet of a plugin wins with the same selector.
 */
export function loadPluginStyles(): void {
  if (element?.isConnected) {
    return;
  }
  element = document.createElement("style");
  element.dataset["pluginStyles"] = "";
  element.textContent = styles;
  document.head.prepend(element);
}
