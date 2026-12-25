import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  signal,
  viewChildren,
} from "@angular/core";
import { isIconName } from "@ui/components/icon-data.ts";
import { registerLinkReaderEnglish } from "@ui/i18n/locales/en-link-reader.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { SidebarPanelHostDirective } from "../../../chat/side-panel/region/panel-host";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { createMediaQuery } from "../../../shared/content/platform";
import { DockPanel } from "../../../shared/panel/dock";
import { PanelEmptyState } from "../../../shared/panel/empty-state";
import { PanelHeader } from "../../../shared/panel/panel-header";
import { type PanelTab, PanelTabFocus, PanelTabStrip } from "../../../shared/panel/tab-strip";
import { Button } from "../../../shared/ui/button";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { LinkReaderContent } from "../content/link-reader-content";
import { READER_SCROLL_PORT_REF, ReaderScrollPort } from "../scroll-ports";
import { ReaderAddressForm } from "./address-form";
import { connectLinkReaderPanel, type LinkReaderPanelElement } from "./link-reader-panel";
import type { LinkReaderPanelInputs } from "./panel-inputs";
import { ReaderLoading } from "./reader-loading";

registerEnglishCatalog(registerLinkReaderEnglish);

/** The input of the component that draws the panel. */
export type LinkReaderPanelComponentInputs = {
  readonly inputs: LinkReaderPanelInputs;
  readonly mounted?: (element: LinkReaderPanelElement) => () => void;
};

/**
 * The panel that reads links, as a dock of the shell or embedded in a chat pane:
 *
 *     <openclaw-link-reader-panel [inputs]="inputs" [mounted]="mounted" />
 *
 * `inputs` can be an object with getters that read signals. The element has the members of
 * LinkReaderPanelElement, through which the shell and the chat pane use it. Its code is large, so
 * load it with `app-shell-link-reader` or `provideChatLinkReaderPanel()`.
 */
@Component({
  selector: "openclaw-link-reader-panel",
  imports: [
    Button,
    DockPanel,
    IconButton,
    IconDirective,
    InlineAlert,
    LinkReaderContent,
    PanelEmptyState,
    PanelHeader,
    PanelTabStrip,
    ReaderAddressForm,
    ReaderLoading,
    ReaderScrollPort,
    TranslatePipe,
  ],
  templateUrl: "./link-reader-panel-host.html",
  styleUrl: "./styles/link-reader-panel.css",
  hostDirectives: [SidebarPanelHostDirective],
  providers: [
    {
      provide: READER_SCROLL_PORT_REF,
      useFactory: (host: LinkReaderPanelHost) => host.scrollPortRef,
      deps: [LinkReaderPanelHost],
    },
  ],
  host: {
    "[attr.embedded]": "view().embedded ? '' : null",
    "[attr.data-sidebar-panel-host]": "view().embedded ? '' : null",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LinkReaderPanelHost {
  readonly inputs = input<LinkReaderPanelInputs>({});
  readonly mounted = input<LinkReaderPanelComponentInputs["mounted"]>();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly panel = connectLinkReaderPanel({
    element: this.element,
    inputs: () => this.inputs(),
    mounted: (element) => this.mounted()?.(element),
  });
  readonly scrollPortRef = this.panel.scrollPortRef;
  protected readonly view = this.panel.view;
  protected readonly actions = this.panel.actions;
  protected readonly tabFocus = new PanelTabFocus();
  protected readonly icons = {
    close: iconFor("x"),
    link: iconFor("link"),
    external: iconFor("externalLink"),
  };
  /** Has no room beside the page, so the dock covers it. */
  protected readonly phone = createMediaQuery("(max-width: 768px)");
  /** From the right edge of the window. */
  protected readonly outerDocks = ["terminal", "browser", "desktop"];

  protected readonly tabs = computed(() =>
    this.view().tabs.map(({ id, label, icon, loading }): PanelTab => ({
      id,
      label,
      title: label,
      icon: iconFor(isIconName(icon) ? icon : "link"),
      className: loading ? "is-connecting" : "",
      domId: this.tabDomId(id),
      closeLabel: t("linkReader.closeTab", { title: label }),
    })),
  );

  private readonly scrollers = viewChildren<ReaderScrollPort, ElementRef<HTMLElement>>(
    ReaderScrollPort,
    { read: ElementRef },
  );

  /** The address form had the focus when its link was opened, which takes the form away. */
  private readonly leftAddress = signal(false);

  constructor() {
    afterRenderEffect(() => {
      if (this.leftAddress()) {
        this.leftAddress.set(false);
        if (document.activeElement === document.body) {
          this.shownScroller()?.focus({ preventScroll: true });
        }
      }
    });
    // The page is behind the panel then, and so is the link that opened it.
    const coversPage = computed(() => {
      const { embedded, shown } = this.view();
      return shown && !embedded && this.phone();
    });
    afterRenderEffect(() => {
      const shown = this.shownScroller();
      if (coversPage() && shown && !this.element.contains(document.activeElement)) {
        shown.focus({ preventScroll: true });
      }
    });
  }

  private shownScroller(): HTMLElement | undefined {
    return this.scrollers().find(({ nativeElement }) => !nativeElement.hidden)?.nativeElement;
  }

  protected openAddress(event: Event): void {
    const { currentTarget: form } = event;
    this.leftAddress.set(form instanceof Element && form.contains(document.activeElement));
    this.actions.commitUrl(event);
  }

  /** The button keeps the focus while it tries again. */
  protected retry(event: Event): void {
    const button = event.currentTarget;
    this.actions.refresh(button instanceof HTMLButtonElement ? button : undefined);
  }

  protected tabDomId(id: string): string {
    return `${id}-label`;
  }
}
