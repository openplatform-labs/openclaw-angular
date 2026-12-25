export const PLUGIN_VIEW_TAG = "openclaw-plugin-view";

export type PluginViewController = {
  connect(): void;
  disconnect(): void;
  focus(options?: FocusOptions): boolean;
};

/**
 * The element behind PluginView. A plugin may move its container or take it off the page, and only
 * the element learns of that. Code that gives the focus to a view calls focus() of the element.
 */
export class PluginViewElement extends HTMLElement {
  controller: PluginViewController | undefined;

  override focus(options?: FocusOptions): void {
    if (!this.controller?.focus(options)) {
      super.focus(options);
    }
  }

  connectedCallback(): void {
    this.controller?.connect();
  }

  disconnectedCallback(): void {
    this.controller?.disconnect();
  }
}

if (!customElements.get(PLUGIN_VIEW_TAG)) {
  customElements.define(PLUGIN_VIEW_TAG, PluginViewElement);
}
