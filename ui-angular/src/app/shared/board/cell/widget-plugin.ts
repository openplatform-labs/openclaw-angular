import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import type { BoardGetParams } from "@openclaw/gateway-protocol";
import { registerBoardDocumentEnglish } from "@ui/i18n/locales/en-board-document.ts";
import { registerBoardEnglish } from "@ui/i18n/locales/en-board.ts";
import type { BoardWidget } from "@ui/lib/board/types.ts";
import { pluginIdForWidgetKind } from "@ui/lib/board/widgets/index.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CUSTOM_UI_DISABLED, PluginUiDisabled } from "../../plugin-host/manager/plugin-ui-disabled";
import { PluginView } from "../../plugin-host/view/plugin-view";
import { Button } from "../../ui/button";
import { injectBoardApplication } from "../application";
import { CoreBoardWidget, type CoreBoardWidgetContribution } from "./core-board-widget";
import { BoardWidgetError } from "./widget-error";

registerEnglishCatalog(registerBoardDocumentEnglish);
registerEnglishCatalog(registerBoardEnglish);

/**
 * A widget of a plugin without a page of its own: one of ours, what the plugin registered in this
 * application, or why there is nothing to see. The gateway has to list the kind of the widget:
 * what a plugin registers alone is not enough.
 *
 * Port of `Plugin` in ui/src/components/board/board-widget-cell.solid.tsx.
 */
@Component({
  selector: "app-board-widget-plugin",
  imports: [
    BoardWidgetError,
    Button,
    CoreBoardWidget,
    PluginUiDisabled,
    PluginView,
    TranslatePipe,
  ],
  template: `
    @if (contribution(); as core) {
      <app-core-board-widget
        [contribution]="core"
        [widget]="widget()"
        [session]="session()"
        [active]="contentActive()"
      />
    } @else if (native()) {
      <openclaw-plugin-view
        kind="widgets"
        [contributionKey]="key()"
        [props]="viewProps()"
        [presented]="active()"
      />
    } @else if (loading()) {
      <p class="board-widget__plugin-loading">{{ "board.widget.pluginLoading" | t }}</p>
    } @else if (runtimeError(); as failure) {
      <app-board-widget-error retryable [error]="failure.message" (retry)="refresh()" />
    } @else {
      <div class="board-widget__disabled-plugin" data-test-id="board-disabled-plugin">
        @if (disabled()) {
          <app-plugin-ui-disabled [pluginId]="pluginId()" />
        } @else {
          <strong>{{ "board.widget.disabledPlugin" | t: { pluginId: pluginId() } }}</strong>
        }
        <button
          appButton
          type="button"
          kind="tertiary"
          size="sm"
          [disabled]="busy()"
          (click)="remove.emit()"
        >
          {{ "board.widget.remove" | t }}
        </button>
      </div>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoardWidgetPlugin {
  readonly widget = input.required<BoardWidget>();
  /** Set when the widget is one of ours. */
  readonly contribution = input.required<CoreBoardWidgetContribution | null>();
  readonly session = input.required<BoardGetParams>();
  readonly active = input.required<boolean>();
  /** One of ours may start: a long report waits until it comes near. */
  readonly contentActive = input.required<boolean>();
  readonly canMutate = input.required<boolean>();
  readonly canGrant = input.required<boolean>();
  /** The board cannot be changed now. */
  readonly busy = input.required<boolean>();
  readonly remove = output();

  private readonly application = injectBoardApplication();
  private readonly plugins = this.application.plugins;

  protected readonly pluginId = computed(() => pluginIdForWidgetKind(this.widget().pluginKind));
  protected readonly key = computed(
    () => `${this.pluginId()}/${this.widget().pluginKind?.slice(this.pluginId().length + 1)}`,
  );
  private readonly advertised = computed(() =>
    (this.application.gateway()?.hello?.controlUiWidgetKinds ?? []).some(
      ({ kind, pluginId }) => kind === this.widget().pluginKind && pluginId === this.pluginId(),
    ),
  );
  protected readonly native = computed(
    () =>
      this.advertised() &&
      this.plugins()
        ?.registrations("widgets")
        .some(({ key }) => key === this.key()),
  );
  protected readonly loading = computed(
    () =>
      (this.application.context !== undefined &&
        this.application.gateway()?.phase !== "connected") ||
      this.plugins()?.isLoading(this.pluginId()),
  );
  protected readonly disabled = computed(() =>
    this.plugins()?.errors.some(
      ({ code, pluginId }) => pluginId === this.pluginId() && code === CUSTOM_UI_DISABLED,
    ),
  );
  protected readonly runtimeError = computed(() =>
    !this.disabled() && this.advertised()
      ? this.plugins()?.errors.find(
          ({ pluginId }) => pluginId === this.pluginId() || pluginId === "host",
        )
      : undefined,
  );
  protected readonly viewProps = computed(() => {
    const { name, props } = this.widget();
    return {
      ...this.session(),
      widget: { name, props },
      canMutate: this.canMutate(),
      canGrant: this.canGrant(),
    };
  });

  protected refresh(): void {
    void this.plugins()?.refresh();
  }
}
