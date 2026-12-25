import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { presentMcpAppInSidebar } from "@ui/components/mcp-app-sidebar.ts";
import { registerMcpAppUnmountTarget } from "@ui/components/mcp-app-unmount.ts";
import { registerMcpAppEnglish } from "@ui/i18n/locales/en-mcp-app.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";
import { flag } from "../../carbon/carbon-element";
import { Button } from "../../ui/button";
import { McpAppConfirmation } from "./mcp-app-confirmation";
import { MCP_APP_VIEW_OWNER } from "./mcp-app-view-owner";
import { defineViewProperties, type McpAppViewElement, type McpAppViewProps } from "./view-element";

registerEnglishCatalog(registerMcpAppEnglish);

/**
 * A running MCP app: its frame, what it asks the person, and its end, errors and full screen. The
 * element has the members of McpAppViewElement in ui/src, which the side panel and the boards call.
 * The rules are those of ui/src/components/mcp-app-view-owner.ts.
 *
 * Its code loads with MCP_APP_VIEW, so show it with `<app-lazy-mcp-app-view>`.
 */
@Component({
  selector: "mcp-app-view",
  imports: [Button, McpAppConfirmation, TranslatePipe],
  templateUrl: "./mcp-app-view.html",
  styleUrl: "./mcp-app-view.css",
  host: {
    "[attr.fill-container]": 'current.fillContainer() ? "" : null',
    "[attr.display-mode]": "current.displayMode()",
  },
  // The owner creates the frame, and the boards and the side panel style the element by its tag.
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class McpAppView {
  readonly sessionKey = input("");
  readonly agentId = input("");
  readonly viewId = input("");
  readonly height = input(600);
  readonly fillContainer = input(false, { transform: flag });
  readonly surface = input<McpAppViewProps["surface"]>("conversation");
  readonly title = input("");
  readonly deepLink = input<string>();
  /** Starts the app again after its session ended. */
  readonly onRelaunch = input<McpAppViewProps["onRelaunch"]>();
  readonly onHeightChange = input<McpAppViewProps["onHeightChange"]>();
  readonly relaunching = input(false, { transform: flag });
  readonly displayMode = input<McpAppViewProps["displayMode"]>("inline");
  /** The side panel shows the app, which then needs no button to leave the full screen. */
  readonly sidebar = input(false, { transform: flag });

  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly mount = viewChild.required<ElementRef<HTMLDivElement>>("mount");

  readonly element: McpAppViewElement;
  protected readonly current;
  protected readonly owner;
  protected readonly state;
  protected readonly connected;
  protected readonly relaunch = computed(() =>
    this.state().inactive === "ended" ? this.current.onRelaunch() : undefined,
  );
  protected readonly failure = computed(() => {
    const { inactive, error } = this.state();
    return inactive !== "ended" && error
      ? t("mcpApp.unavailable", {
          error: formatUiError(error, t("mcpApp.errors.requestFailed")),
        })
      : undefined;
  });

  constructor() {
    const context = inject(APPLICATION_CONTEXT);
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    this.current = defineViewProperties(host, this, () => this.owner.inputChanged());
    this.element = this.defineMembers(host);
    this.connected = storeSignal(
      context.gateway,
      () => context.gateway.snapshot.phase === "connected",
      { equal: Object.is },
    );

    const revision = signal(0);
    const owner = inject(MCP_APP_VIEW_OWNER)(
      this.element,
      context,
      (callback) => this.afterRender(callback),
      () => revision.update((value) => value + 1),
    );
    this.owner = owner;
    this.state = computed(() => (revision(), owner.read()));

    const unregister = registerMcpAppUnmountTarget(this.element);
    this.afterRender(() => {
      owner.setMount(this.mount().nativeElement);
      owner.start();
    });
    this.destroyRef.onDestroy(() => {
      unregister();
      owner.dispose();
    });
  }

  protected retry(): void {
    void this.owner.setup(this.owner.currentBinding());
  }

  private defineMembers(host: HTMLElement): McpAppViewElement {
    Object.defineProperties(host, {
      updateComplete: {
        configurable: true,
        get: () =>
          new Promise<boolean>((resolve) => {
            const rendered = this.afterRender(() => resolve(true));
            if (!rendered) resolve(false);
          }),
      },
      teardown: { configurable: true, value: () => this.owner.teardown() },
      restartAfterTeardown: {
        configurable: true,
        value: () => this.owner.restartAfterTeardown(),
      },
      presentInSidebar: {
        configurable: true,
        value: (target: HTMLElement) => presentMcpAppInSidebar(this.element, target),
      },
    });
    // SAFETY: with the properties of defineViewProperties, these are all the members of the type.
    return host as McpAppViewElement;
  }

  /** False when the view is gone, and the callback will not run. */
  private afterRender(callback: () => void): boolean {
    if (this.destroyRef.destroyed) {
      return false;
    }
    afterNextRender({ mixedReadWrite: callback }, { injector: this.injector });
    return true;
  }
}
