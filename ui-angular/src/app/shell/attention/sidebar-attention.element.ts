export const SIDEBAR_ATTENTION_TAG = "openclaw-sidebar-attention";

/**
 * The element behind SidebarAttention. dismissNavigationTransientSurfaces() of ui/src finds it by
 * its tag and closes the inbox.
 */
export class SidebarAttentionElement extends HTMLElement {
  controller: { dismiss(): boolean } | undefined;

  /** Returns whether the inbox was open. */
  readonly dismissPanel = (): boolean => this.controller?.dismiss() ?? false;

  disconnectedCallback(): void {
    // Moving the element within the page also disconnects it for a moment.
    queueMicrotask(() => {
      if (!this.isConnected) {
        this.dismissPanel();
      }
    });
  }
}

if (!customElements.get(SIDEBAR_ATTENTION_TAG)) {
  customElements.define(SIDEBAR_ATTENTION_TAG, SidebarAttentionElement);
}
