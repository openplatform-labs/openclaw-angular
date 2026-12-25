import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  type ElementRef,
  inject,
  Injector,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { hasNativeBrowserBridge } from "@ui/app/native-browser-bridge.ts";
import { startBrowser } from "@ui/components/browser/browser-client.ts";
import { bareNameAddress } from "@ui/components/browser/browser-url.ts";
import { strokeIconData } from "@ui/components/icon-data-types.ts";
import { copyToClipboard } from "@ui/lib/clipboard.ts";
import {
  clearCompositionEnd,
  isComposingKeyboardEvent,
  recordCompositionEnd,
} from "@ui/lib/ime.ts";
import { cancelLayout, scheduleLayout } from "@ui/lib/layout-frame.ts";
import { observeFontLoading } from "@ui/lib/reactive/font-loading.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import { generateUUID } from "@ui/lib/uuid.ts";
import {
  createLinkFaviconReader,
  type LinkFaviconFetcher,
  retainLinkFaviconCache,
} from "@ui/pages/chat/link-favicon-cache.ts";
import { useSessionPanelRailStyles } from "../../chat/side-panel/files/side-file-styles";
import { createResizeObserver } from "../../core/adapters/observers";
import { sameScope } from "../../core/adapters/owner-context";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { Menu, type MenuItem } from "../../shared/floating/menu";
import { MenuTrigger } from "../../shared/floating/menu-trigger.directive";
import { IconButton } from "../../shared/ui/icon-button";
import { iconFor } from "../../shared/ui/icons";
import { createAfterRender } from "../terminal/after-render";
import { BROWSER_PANEL } from "./browser-panel";
import { readToolbar } from "./view-model";

const ICONS = {
  arrowRight: iconFor("arrowRight"),
  bot: iconFor("bot"),
  chevronLeft: iconFor("chevronLeft"),
  chevronRight: iconFor("chevronRight"),
  copy: iconFor("copy"),
  download: iconFor("download"),
  externalLink: iconFor("externalLink"),
  globe: iconFor("globe"),
  hand: iconFor("hand"),
  inspect: strokeIconData([["path", { d: "m4 4 7.07 17 2.51-7.39L21 11.07z" }]]),
  loader: iconFor("loader"),
  moreHorizontal: iconFor("moreHorizontal"),
  penLine: iconFor("penLine"),
  plus: iconFor("plus"),
  refresh: iconFor("refresh"),
  x: iconFor("x"),
};

type FaviconSource = {
  readonly url: string;
  readonly supplied: string | undefined;
  readonly fetcher: LinkFaviconFetcher | undefined;
};

function hostnameOf(url: string): string {
  return URL.parse(url)?.hostname ?? "";
}

/** Back, forward, the address, reload, control and the other actions of the browser panel. */
@Component({
  selector: "app-browser-toolbar",
  imports: [IconButton, IconDirective, Menu, MenuTrigger, TranslatePipe],
  templateUrl: "./browser-toolbar.html",
  styleUrls: ["./styles/browser-toolbar.css", "./styles/browser-address.css"],
  // The rail and the rows of the menu are styled by their class names.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "bp-toolbar",
    "[class.session-panel-rail]": "!view().mobile",
    "[attr.data-mobile]": "view().mobile",
    "[attr.data-presentation]": "view().mobile ? null : 'desktop'",
    "(focusout)": "leave($event)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrowserToolbar {
  protected readonly panel = inject(BROWSER_PANEL);
  private readonly afterRender = createAfterRender(inject(Injector));

  protected readonly view = computed(() =>
    readToolbar(this.panel.browser(), this.panel.inputs.mobilePresentation === true),
  );
  protected readonly draft = computed(() => this.panel.browser().urlDraft);
  protected readonly bareAddress = computed(() =>
    this.view().edited ? bareNameAddress(this.draft()) : null,
  );
  protected readonly editing = signal(false);
  protected readonly invalid = signal(false);
  protected readonly icons = ICONS;
  protected readonly hintId = `browser-address-hint-${generateUUID()}`;
  protected readonly recordCompositionEnd = recordCompositionEnd;
  protected readonly clearCompositionEnd = clearCompositionEnd;

  protected readonly shownFavicon = signal<string | undefined>(undefined);
  private readonly faviconSource = computed<FaviconSource>(
    () => ({
      url: this.view().activeUrl,
      supplied: this.view().favicon,
      fetcher: this.panel.inputs.fetchFavicon,
    }),
    { equal: sameScope },
  );
  private readonly address = viewChild.required<ElementRef<HTMLInputElement>>("address");
  private readonly addressText = viewChild.required<ElementRef<HTMLElement>>("addressText");

  /** Read as the menu opens and while it is open. */
  protected readonly menuItems = (): MenuItem[] => {
    const { mode } = this.panel.browser();
    const { activeUrl, hasView, canOpenTab, download, inspectUnavailable } = this.view();
    const active = (item: "annotate" | "inspect") =>
      mode === item ? "bp-toolbar-active" : undefined;
    return [
      ...(canOpenTab ? [{ id: "new", label: t("browser.newBrowserTab"), icon: ICONS.plus }] : []),
      { id: "copy", label: t("browser.copyUrl"), icon: ICONS.copy, disabled: !activeUrl },
      {
        id: "open",
        label: t("browser.openExternal"),
        icon: ICONS.externalLink,
        disabled: !activeUrl,
      },
      ...(download
        ? [
            {
              id: "download",
              label: t(download.pending ? "browser.downloading" : "browser.downloadFile"),
              icon: download.pending ? ICONS.loader : ICONS.download,
              disabled: !download.available,
              attributes: { "aria-busy": download.pending },
            },
          ]
        : []),
      {
        id: "annotate",
        label: t("browser.annotate"),
        icon: ICONS.penLine,
        disabled: !hasView,
        class: active("annotate"),
      },
      {
        id: "inspect",
        label: t("browser.inspect"),
        icon: ICONS.inspect,
        disabled: !hasView || inspectUnavailable,
        title: t(inspectUnavailable ? "browser.inspectUnavailable" : "browser.inspect"),
        class: active("inspect"),
      },
    ];
  };

  constructor() {
    useSessionPanelRailStyles();
    effect((onCleanup) => {
      const fetcher = this.panel.inputs.fetchFavicon;
      if (fetcher) {
        onCleanup(untracked(() => retainLinkFaviconCache(fetcher)));
      }
    });
    effect((onCleanup) => {
      const source = this.faviconSource();
      onCleanup(untracked(() => this.showFavicon(source)) ?? (() => {}));
    });
    // A binding would miss a text that is typed and taken back before the next drawing.
    afterRenderEffect({
      write: () => {
        const browser = this.panel.browser();
        const field = this.address().nativeElement;
        browser.addressInput = field;
        if (field.value !== browser.urlDraft) {
          field.value = browser.urlDraft;
        }
      },
    });
    this.measureAddress();
    inject(DestroyRef).onDestroy(() => {
      const browser = untracked(this.panel.browser);
      browser.addressInput = undefined;
      browser.urlDraftEditing = false;
    });
  }

  /** Draws the icon of the page, or asks for it. The returned function stops the request. */
  private showFavicon({ url, supplied, fetcher }: FaviconSource): (() => void) | undefined {
    this.shownFavicon.set(supplied);
    const hostname = hostnameOf(url);
    if (supplied || !fetcher || !hostname) {
      return undefined;
    }
    let disposed = false;
    const refresh = () => {
      if (!disposed) {
        this.shownFavicon.set(reader.read(hostname, fetcher) || undefined);
      }
    };
    const reader = createLinkFaviconReader(refresh);
    refresh();
    return () => {
      disposed = true;
      reader.dispose();
    };
  }

  /** An address that does not fit fades out at its end. */
  private measureAddress(): void {
    const element = () => this.addressText().nativeElement;
    const schedule = () =>
      scheduleLayout(this, () => {
        const text = element();
        const overflow = text.scrollWidth > text.clientWidth + 1;
        return () => {
          text.dataset["overflow"] = String(overflow);
        };
      });
    createResizeObserver(() => [element()], schedule);
    afterRenderEffect(() => {
      this.draft();
      untracked(schedule);
    });
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => destroyRef.onDestroy(observeFontLoading(document.fonts, schedule)));
    destroyRef.onDestroy(() => cancelLayout(this));
  }

  /** From now on the address follows the page again. */
  protected releaseAddress(): void {
    this.panel.browser().urlDraftEditing = false;
  }

  protected leave(event: FocusEvent): void {
    const { currentTarget, relatedTarget } = event;
    if (
      currentTarget instanceof Node &&
      relatedTarget instanceof Node &&
      currentTarget.contains(relatedTarget)
    ) {
      return;
    }
    this.releaseAddress();
    const browser = this.panel.browser();
    if (!browser.loading) {
      browser.setState("urlDraft", this.view().activeUrl);
    }
  }

  protected go(delta: -1 | 1): void {
    this.releaseAddress();
    this.panel.browser().goHistory(delta);
  }

  protected startEditing(event: FocusEvent): void {
    this.editing.set(true);
    this.panel.browser().urlDraftEditing = true;
    addressOf(event).select();
  }

  protected stopEditing(event: FocusEvent): void {
    clearCompositionEnd(event);
    this.editing.set(false);
    this.invalid.set(false);
  }

  protected edit(event: Event): void {
    this.invalid.set(false);
    const browser = this.panel.browser();
    const { value } = addressOf(event);
    if (
      browser.running === false &&
      !browser.urlDraft.trim() &&
      value.trim() &&
      !browser.host.fixedTab &&
      !browser.host.dashboardTarget &&
      !hasNativeBrowserBridge()
    ) {
      // The browser takes a while to start, and will be needed soon.
      const client = browser.operations.captureClient();
      if (client) {
        void startBrowser(client, "/prewarm").catch(() => {});
      }
    }
    browser.setState("urlDraft", value);
  }

  protected keydown(event: KeyboardEvent): void {
    if (isComposingKeyboardEvent(event)) {
      return;
    }
    const address = addressOf(event);
    if (event.key === "Enter") {
      event.preventDefault();
      if (this.commitAddress()) {
        address.blur();
      }
    } else if (event.key === "Escape") {
      const { activeUrl } = this.view();
      if (this.invalid() || this.draft() !== activeUrl) {
        event.preventDefault();
        this.panel.browser().setState("urlDraft", activeUrl);
        this.invalid.set(false);
        this.afterRender(() => address.select());
      } else {
        address.blur();
      }
    }
  }

  protected goTo(url: string, event: MouseEvent): void {
    this.releaseAddress();
    const browser = this.panel.browser();
    browser.commitUrlDraft(url);
    if (event.currentTarget instanceof HTMLElement) {
      event.currentTarget.blur();
    }
    browser.addressInput?.blur();
  }

  protected load(): void {
    this.releaseAddress();
    const { edited, load } = this.view();
    const browser = this.panel.browser();
    if (edited) {
      if (!this.commitAddress()) {
        browser.addressInput?.focus();
      }
    } else if (load.dismissesPasskey) {
      browser.input.dismissPasskey();
    } else {
      browser.reloadPage();
    }
  }

  protected toggleControl(): void {
    this.releaseAddress();
    this.panel.browser().toggleControl();
  }

  protected run(action: string): void {
    this.releaseAddress();
    const browser = this.panel.browser();
    switch (action) {
      case "new":
        browser.beginNewTab();
        break;
      case "open":
        browser.openExternal();
        break;
      case "download":
        void browser.download.save();
        break;
      case "annotate":
      case "inspect":
        browser.setMode(action);
        break;
      case "copy":
        void copyToClipboard(this.view().activeUrl, () => browser.host.isConnected).then((copied) =>
          showToast({
            severity: copied ? "success" : "error",
            message: t(copied ? "common.copied" : "common.copyFailed"),
          }),
        );
        break;
    }
  }

  private commitAddress(): boolean {
    const committed = this.panel.browser().commitUrlDraft();
    this.invalid.set(!committed);
    return committed;
  }
}

function addressOf(event: Event): HTMLInputElement {
  // SAFETY: only the address field has the handlers that call this.
  return event.currentTarget as HTMLInputElement;
}
