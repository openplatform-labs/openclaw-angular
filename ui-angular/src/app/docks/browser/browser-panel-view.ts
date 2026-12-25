import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from "@angular/core";
import { browserPanelHostedTabs } from "@ui/components/browser/browser-panel-tabs.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { generateUUID } from "@ui/lib/uuid.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { DockPanel } from "../../shared/panel/dock";
import { PanelHeader } from "../../shared/panel/panel-header";
import {
  type PanelTab,
  PanelTabFocus,
  PanelTabIcon,
  PanelTabStrip,
} from "../../shared/panel/tab-strip";
import { Button } from "../../shared/ui/button";
import { ErrorDetails } from "../../shared/ui/error-details";
import { InlineAlert } from "../../shared/ui/inline-alert";
import { BrowserAnnotateBar } from "./browser-annotate-bar";
import { BrowserDockActions } from "./browser-dock-actions";
import { BROWSER_PANEL, browserTabIcon } from "./browser-panel";
import { BrowserSignInBar } from "./browser-sign-in-bar";
import { BrowserToolbar } from "./browser-toolbar";
import { BrowserViewport } from "./browser-viewport";
import { readNote, readSignIn } from "./view-model";

type BrowserTab = PanelTab & { readonly favicon?: string };

/**
 * Everything that a browser panel shows while it is open: tabs, the bar with the address, notes,
 * and the page. BrowserPanelHost has the state behind it, as BROWSER_PANEL.
 */
@Component({
  selector: "app-browser-panel-view",
  imports: [
    BrowserAnnotateBar,
    BrowserDockActions,
    BrowserSignInBar,
    BrowserToolbar,
    BrowserViewport,
    Button,
    DockPanel,
    ErrorDetails,
    IconDirective,
    InlineAlert,
    PanelHeader,
    PanelTabIcon,
    PanelTabStrip,
    TranslatePipe,
  ],
  templateUrl: "./browser-panel-view.html",
  styleUrl: "./styles/browser-panel.css",
  // The header and the notes are elements of shared components.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrowserPanelView {
  protected readonly panel = inject(BROWSER_PANEL);
  protected readonly panelId = `browser-tab-panel-${generateUUID()}`;
  protected readonly tabFocus = new PanelTabFocus();
  /** The terminal lies between this dock and the edge of the window. */
  protected readonly outerDocks = ["terminal"];

  protected readonly showsTabs = computed(() => {
    const { inputs } = this.panel;
    const { host, tabs } = this.panel.browser();
    return !host.fixedTab && (!inputs.embedded || (!inputs.tabsInHeader && tabs.length > 0));
  });
  protected readonly tabs = computed((): BrowserTab[] => {
    const { tabs, muteTab } = this.panel.browser();
    const activate = (id: string) =>
      void this.panel.browser().selectTab(id, undefined, { focusBrowserTab: true });
    return browserPanelHostedTabs(tabs, document, activate, muteTab).map((tab, index) => {
      const native = tabs[index]?.kind === "native";
      return {
        id: tab.id,
        domId: `${this.panelId}-tab-${tab.id}`,
        label: tab.label,
        title: `${t(native ? "browser.nativeTab" : "browser.remoteTab")}: ${tab.url}`,
        icon: browserTabIcon(tabs[index]),
        favicon: tab.favicon,
        closeLabel: `${t("browser.closeTab")}: ${tab.label}`,
        audio: tab.audio,
        onActivate: tab.onActivate,
      };
    });
  });
  protected readonly signIn = computed(() => readSignIn(this.panel.browser()));
  protected readonly note = computed(() =>
    readNote(this.panel.browser(), this.panel.inputs.mobilePresentation === true),
  );
}
