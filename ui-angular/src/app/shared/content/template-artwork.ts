import { MarkdownViewElement } from "./markdown-view-element";
import { loadMarkdownView, type ReleaseView } from "./markdown-views";

const TEMPLATE_ARTWORK_TAG = "openclaw-template-artwork";

/**
 * Substitute for ui/src/components/template-reference-artwork.tsx, which markdown.ts loads for
 * links to templates. The registered "templateArtwork" view draws the icon; without one the link
 * keeps its text only.
 */
class TemplateArtworkElement extends MarkdownViewElement {
  protected async mountView(isCurrent: () => boolean): Promise<ReleaseView | undefined> {
    let view;
    try {
      view = await loadMarkdownView("templateArtwork");
    } catch (error) {
      console.error("[markdown] The template artwork could not be shown.", error);
      return undefined;
    }
    return isCurrent() ? view(this, this.dataset["templatePackage"] ?? "") : undefined;
  }
}

if (!customElements.get(TEMPLATE_ARTWORK_TAG)) {
  customElements.define(TEMPLATE_ARTWORK_TAG, TemplateArtworkElement);
}
