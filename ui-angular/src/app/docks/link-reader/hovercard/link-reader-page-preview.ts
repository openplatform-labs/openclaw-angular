/** Substitute for ui/src/components/link-reader-page-preview.tsx: the card of any other page. */
import type { ControlUiLinkPreview } from "@openclaw-src/gateway/control-ui-contract.js";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { createPreviewRenderer } from "./link-reader-preview-root";
import { PageCard, pageTitle, type PageCardView } from "./page-card";

const renderPage = createPreviewRenderer<PageCardView>(PageCard, pageTitle);

export function renderPagePreview(
  card: HTMLDivElement,
  href: string,
  fallbackTitle: string,
  preview: ControlUiLinkPreview,
  failedImages: ReadonlySet<string>,
  failed: (src: string) => void,
  position: () => void,
): void {
  renderPage(card, { href, fallbackTitle, preview, failedImages, failed, position }, position);
}

export type PageActivation = {
  anchor: HTMLAnchorElement;
  href: string;
  client: GatewayBrowserClient;
  generation: number;
  recoveryScope: string;
  controller: AbortController;
  preview: ControlUiLinkPreview;
  failedImages: Set<string>;
};
