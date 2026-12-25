import { registerCodeBlocksEnglish } from "@ui/i18n/locales/en-code-blocks.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { MarkdownViewElement } from "./markdown-view-element";
import { loadMarkdownView, type ReleaseView } from "./markdown-views";
import { MermaidDiagram } from "./mermaid-diagram";

registerEnglishCatalog(registerCodeBlocksEnglish);

const MERMAID_TAG = "openclaw-mermaid";

/**
 * Shows the code block of the message until the registered view takes over. If the view cannot be
 * loaded, the block stays, with the reason and a button that tries again.
 */
export class MermaidElement extends MarkdownViewElement {
  #source = "";
  #diagram: MermaidDiagram | undefined;
  #codeBlock: readonly Node[] = [];
  #failed = false;

  get source(): string {
    return this.#source;
  }

  set source(source: string) {
    this.#source = source;
    this.#diagram?.setSource(source);
    for (const node of this.#codeBlock) {
      const code = node instanceof Element && node.querySelector("pre code");
      if (code) {
        code.textContent = source;
      }
    }
  }

  /** Takes what the renderer of markdown has made of the fence. */
  adopt(codeBlock: readonly Node[], source: string): void {
    this.#codeBlock = codeBlock;
    this.#source = source;
    this.replaceChildren(...codeBlock);
  }

  protected async mountView(isCurrent: () => boolean): Promise<ReleaseView | undefined> {
    if (!this.#failed) {
      this.replaceChildren(...this.#codeBlock);
    }
    try {
      const view = await loadMarkdownView("mermaid");
      if (!isCurrent()) {
        return undefined;
      }
      const focused = this.#hasFocus();
      this.#failed = false;
      this.replaceChildren();
      const diagram = new MermaidDiagram(this, this.#source, view.renderer);
      this.#diagram = diagram;
      const unmount = view.mount(this, diagram);
      if (focused) {
        this.querySelector("button")?.focus({ preventScroll: true });
      }
      return () => {
        this.#diagram = undefined;
        unmount();
        diagram.destroy();
      };
    } catch (error) {
      this.#diagram?.destroy();
      this.#diagram = undefined;
      if (isCurrent()) {
        console.error("[markdown] The diagram view could not be shown.", error);
        this.#showFailure();
      }
      return undefined;
    }
  }

  #hasFocus(): boolean {
    return this.contains(this.ownerDocument.activeElement);
  }

  #showFailure(): void {
    const focused = this.#hasFocus();
    this.#failed = true;
    const status = this.ownerDocument.createElement("p");
    status.className = "status";
    status.setAttribute("role", "status");
    status.textContent = t("chat.mermaid.rendererError");
    const retry = this.ownerDocument.createElement("button");
    retry.type = "button";
    retry.className = "retry";
    retry.textContent = t("common.retry");
    retry.addEventListener("click", () => this.remountView());
    this.replaceChildren(status, retry, ...this.#codeBlock);
    if (focused) {
      retry.focus({ preventScroll: true });
    }
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "openclaw-mermaid": MermaidElement;
  }
}

if (!customElements.get(MERMAID_TAG)) {
  customElements.define(MERMAID_TAG, MermaidElement);
}

/**
 * Substitute for ui/src/components/markdown-mermaid.tsx: turns rendered mermaid fences into
 * diagram elements. The registered "mermaid" view draws them.
 */
export function mountMermaidBlocks(root: Element): boolean {
  let mounted = false;
  const blocks = root.matches(".markdown-mermaid")
    ? [root]
    : root.querySelectorAll(".markdown-mermaid");
  for (const block of blocks) {
    if (block.querySelector(MERMAID_TAG)) {
      continue;
    }
    const code = block.querySelector("pre code");
    if (!code) {
      continue;
    }
    const diagram = new MermaidElement();
    diagram.adopt([...block.childNodes], code.textContent ?? "");
    block.replaceChildren(diagram);
    mounted = true;
  }
  return mounted;
}
