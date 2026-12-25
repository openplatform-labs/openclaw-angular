import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import { normalizeAgentLabel } from "@ui/lib/agents/display.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { observeResize } from "../../core/adapters/observers";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { storeSignal } from "../../core/state/store-signal";
import { PanelEmptyState } from "../../shared/panel/empty-state";
import { PanelLoadingSkeleton } from "../../shared/panel/loading-skeleton";
import { Button } from "../../shared/ui/button";
import { ErrorDetails } from "../../shared/ui/error-details";
import { iconFor } from "../../shared/ui/icons";
import { TerminalRef } from "../terminal/terminal-ref.directive";
import { BrowserInspectTooltip } from "./browser-inspect-tooltip";
import { BrowserNativeStage } from "./browser-native-stage";
import { BROWSER_PANEL } from "./browser-panel";
import { BrowserSelect } from "./browser-select";
import { readContent } from "./view-model";

/**
 * The page, or why there is none. A page of the agent's browser is a picture with an invisible text
 * field on top, whose clicks, keys and texts go to the page. A page of a native app is its own view
 * above this element. The element itself scrolls, and takes keys while no field is needed.
 */
@Component({
  selector: "app-browser-viewport",
  imports: [
    BrowserInspectTooltip,
    BrowserNativeStage,
    BrowserSelect,
    Button,
    ErrorDetails,
    PanelEmptyState,
    PanelLoadingSkeleton,
    TerminalRef,
    TranslatePipe,
  ],
  templateUrl: "./browser-viewport.html",
  styleUrl: "./styles/browser-viewport.css",
  // The owner puts pictures of the native view into the stage itself.
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "bp-viewport",
    role: "tabpanel",
    "aria-hidden": "false",
    tabindex: "0",
    "[attr.aria-busy]": "panel.browser().loading",
    "(keydown)": "remoteInput()?.handleViewportKeydown($event)",
    "(paste)": "remoteInput()?.handleViewportPaste($event)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrowserViewport {
  protected readonly panel = inject(BROWSER_PANEL);
  private readonly context = inject(APPLICATION_CONTEXT, { optional: true });
  private readonly agents =
    this.context?.agents &&
    storeSignal(this.context.agents, () => this.context?.agents.state.agentsList);
  private readonly identities =
    this.context?.agentIdentity &&
    storeSignal(this.context.agentIdentity, () => this.context?.agentIdentity);

  protected readonly icons = { globe: iconFor("globe"), refresh: iconFor("refresh") };
  protected readonly mobile = computed(() => this.panel.inputs.mobilePresentation === true);
  protected readonly content = computed(() =>
    readContent(this.panel.browser(), { mobile: this.mobile(), emptyText: () => this.emptyText() }),
  );
  /** At most one. A list, so that another list of options is another element. */
  protected readonly selectMenus = computed(() => {
    const { selectMenu } = this.panel.browser();
    return selectMenu ? [selectMenu] : [];
  });
  protected readonly inspected = computed(() => {
    const { mode, inspected: node, inspectPointer: pointer } = this.panel.browser();
    return mode === "inspect" && node && pointer ? { node, pointer } : null;
  });

  protected readonly adopt = {
    stage: (element: HTMLElement | undefined) => this.adoptElement("stage", element),
    overlay: (element: HTMLElement | undefined) => this.adoptElement("overlay", element),
    input: (element: HTMLElement | undefined) => this.adoptElement("input", element),
  };

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    const browser = untracked(this.panel.browser);
    browser.input.elements.viewport = element;
    destroyRef.onDestroy(() => {
      browser.input.elements = {};
    });
    afterNextRender(() => {
      const releases = [
        this.context?.gateway?.subscribeEvents(browser.handleGatewayEvent),
        // SAFETY: a "wheel" event is a WheelEvent. Not passive, because the page scrolls instead.
        listen(element, "wheel", (event) => this.remoteInput()?.handleWheel(event as WheelEvent), {
          passive: false,
        }),
      ];
      if (typeof ResizeObserver === "function") {
        releases.push(
          observeResize([element], ([entry]) => {
            if (entry) {
              browser.handleViewportResize(entry.contentRect.width, entry.contentRect.height);
            }
          }),
        );
      }
      destroyRef.onDestroy(() => releases.forEach((release) => release?.()));
    });
  }

  protected input() {
    return this.panel.browser().input;
  }

  /** The view of a native app takes its input itself. */
  protected remoteInput() {
    const browser = this.panel.browser();
    return browser.native.activeTab ? undefined : browser.input;
  }

  protected type(event: Event): void {
    // SAFETY: a text field sends its "input" events as InputEvent.
    this.input().handleTextInput(event as InputEvent);
  }

  /** The click decides where the focus goes. */
  protected keepFocus(event: MouseEvent): void {
    if (event.button === 0) {
      event.preventDefault();
    }
  }

  protected run(action: "retry" | "start"): void {
    const browser = this.panel.browser();
    void (action === "retry" ? browser.retryEmptyError() : browser.startBrowserNow());
  }

  private emptyText(): string {
    const id = this.panel.inputs.agentId?.trim();
    if (!id) {
      return t("chat.sidePanel.browserEmpty");
    }
    const agent = this.agents?.()?.agents.find((entry) => entry.id === id);
    return t("browser.sharedWithAgent", {
      agent: normalizeAgentLabel(agent ?? { id }, this.identities?.()?.get(id)),
    });
  }

  private adoptElement(name: "stage" | "overlay" | "input", element: HTMLElement | undefined) {
    const { elements } = this.input();
    if (element) {
      Object.assign(elements, { [name]: element });
    } else {
      delete elements[name];
    }
  }
}
