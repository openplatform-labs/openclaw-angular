import type { Provider } from "@angular/core";
import { isIconName } from "@ui/components/icon-data.ts";
import { resolveLinkReaderTarget } from "@ui/components/link-reader-target.ts";
import { lazyPaneView } from "../../chat/side-panel/region/sidebar-panel";
import { PANE_PANEL_VIEWS, type PanePanelViewSource } from "../../pages/chat/panels/panel-views";
import { lazyComponent } from "../../shared/content-views/lazy-component";
import { iconFor } from "../../shared/ui/icons";
import type { LinkReaderPanelElement } from "./panel/link-reader-panel";
import { paneLinkReaderInputs } from "./registration";

/** The header of a pane draws the data of an icon. The panel makes an element of it, as in ui/src. */
export function withIconData(panel: LinkReaderPanelElement): () => void {
  const read = Object.getOwnPropertyDescriptor(panel, "hostedTabs");
  const tabs = (): LinkReaderPanelElement["hostedTabs"] => read?.get?.call(panel) ?? [];
  Object.defineProperty(panel, "hostedTabs", {
    configurable: true,
    get: () =>
      tabs().map((tab) => {
        const name = resolveLinkReaderTarget(tab.url ?? "", panel.readers)?.reader.icon;
        return { ...tab, icon: iconFor(isIconName(name) ? name : "link") };
      }),
  });
  return () => read && Object.defineProperty(panel, "hostedTabs", read);
}

/**
 * Hands the link reader to the chat panes, which load its code when they first show it. Import it
 * from this file: index.ts also has the panel itself, which would then load together with the page.
 */
export function provideChatLinkReaderPanel(): Provider {
  const panel = lazyComponent(() =>
    import("./panel/link-reader-panel-host").then((module) => module.LinkReaderPanelHost),
  );
  const source: PanePanelViewSource = {
    slot: "link-reader",
    view: (data) =>
      lazyPaneView(panel, { inputs: paneLinkReaderInputs(data), mounted: withIconData }),
  };
  return { provide: PANE_PANEL_VIEWS, multi: true, useValue: source };
}
