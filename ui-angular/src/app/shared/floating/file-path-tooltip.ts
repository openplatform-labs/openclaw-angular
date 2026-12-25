import { renderMarkdownFileTooltip } from "@ui/components/markdown-file-tooltip.ts";
import { retainShadowStyles } from "@ui/components/solid/shadow-styles.ts";
import styles from "@ui/styles/markdown-file-tooltip.css";

/** A path with a button that copies it. Loaded with the first path that is pointed at. */
export function renderFilePath(slot: HTMLElement, path: string): () => void {
  const releaseStyles = retainShadowStyles(document, [styles]);
  const stop = renderMarkdownFileTooltip(slot, path);
  return () => {
    stop();
    releaseStyles();
  };
}
