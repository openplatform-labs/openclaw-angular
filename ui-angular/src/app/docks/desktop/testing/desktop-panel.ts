import { expectDefined } from "@openclaw/normalization-core";
import { flush } from "../../../shared/content/testing/solid-settle";
import { type SourcePanel, SourcePanelElement } from "./source-panel-element";

// Test support only: takes the place of ui/src/components/desktop/desktop-panel.test-support.ts,
// which draws the panel of Solid. It defines <openclaw-desktop-panel> as a custom element, so a spec
// with a template that contains the panel uses desktop-fixtures.ts instead.

export {
  createConnectionHandle,
  createGatewayClient,
  desktopEnvironment,
} from "./desktop-fixtures";

export function createPanel(): SourcePanel {
  const element = document.createElement("openclaw-desktop-panel");
  if (!(element instanceof SourcePanelElement)) {
    throw new Error("Another module defined the element of the panel.");
  }
  // SAFETY: the element has the inputs from the start, and its component adds the method.
  const panel = element as unknown as SourcePanel;
  panel.sessions = {
    describe: (params, options) =>
      expectDefined(options?.client ?? panel.client, "Desktop fixture Gateway client").request(
        "sessions.describe",
        params,
      ),
  };
  return panel;
}

export function clickPanelButton(panel: HTMLElement, selector = ".desktop-environment button") {
  expectDefined(
    panel.querySelector<HTMLButtonElement>(selector),
    `Desktop element: ${selector}`,
  ).click();
}

export const sizingMenu = (panel: HTMLElement) =>
  expectDefined(panel.querySelector<HTMLSelectElement>(".desktop-sizing"), "Desktop sizing menu");

export function selectSizing(panel: HTMLElement, mode: string): void {
  const menu = sizingMenu(panel);
  menu.value = mode;
  menu.dispatchEvent(new Event("change", { bubbles: true }));
}

export function updatePanel(panel: SourcePanel, changes: Partial<SourcePanel>): void {
  Object.assign(panel, changes);
}

export async function mountPanel(panel: SourcePanel): Promise<void> {
  document.body.append(panel);
  await panel.updateComplete;
  flush();
}

export async function unmountPanel(panel: SourcePanel): Promise<void> {
  panel.remove();
  await Promise.resolve();
  flush();
}
