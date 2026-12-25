import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
} from "@angular/core";
import type { BoardGetParams } from "@openclaw/gateway-protocol";
import { registerBoardDocumentEnglish } from "@ui/i18n/locales/en-board-document.ts";
import type { BoardWidget } from "@ui/lib/board/types.ts";
import type { getPluginWidgetKindContribution } from "@ui/lib/board/widgets/index.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { ChatImportBoundary } from "../../../chat/tools/cards/chat-import-boundary";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { type LazyComponent, lazyComponent } from "../../content-views/lazy-component";

registerEnglishCatalog(registerBoardDocumentEnglish);

export type CoreBoardWidgetContribution = NonNullable<
  ReturnType<typeof getPluginWidgetKindContribution>
>;

const CORE_BOARD_WIDGETS: Record<CoreBoardWidgetContribution["kind"], LazyComponent<unknown>> = {
  "session:progress": lazyComponent(
    async () => (await import("../widgets/session-progress-widget")).SessionProgressWidget,
  ),
  "session:report": lazyComponent(
    async () => (await import("../widgets/report-widget")).ReportWidget,
  ),
  "session:website": lazyComponent(
    async () => (await import("../widgets/website-widget")).WebsiteWidget,
  ),
  "browser:dashboard": lazyComponent(
    async () => (await import("../widgets/browser-dashboard-widget")).BrowserDashboardWidget,
  ),
};

/**
 * One of our own widgets. Its code loads when the widget is seen for the first time, and it stays
 * after that. Port of ui/src/components/board/core-board-widget.tsx.
 */
@Component({
  selector: "app-core-board-widget",
  imports: [ChatImportBoundary, TranslatePipe],
  template: `
    @if (activated() && (active() || !source().failure())) {
      <ng-template #loading>
        <p class="board-widget__plugin-loading">{{ "board.widget.pluginLoading" | t }}</p>
      </ng-template>
      <app-chat-import-boundary
        [source]="source()"
        [inputs]="inputs()"
        [fallback]="loading"
        [subtitle]="contribution().label"
      />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoreBoardWidget {
  readonly contribution = input.required<CoreBoardWidgetContribution>();
  readonly widget = input.required<BoardWidget>();
  readonly session = input.required<BoardGetParams>();
  readonly active = input.required<boolean>();

  protected readonly activated = linkedSignal<boolean, boolean>({
    source: this.active,
    computation: (active, previous) => active || (previous?.value ?? false),
  });
  protected readonly source = computed(() => CORE_BOARD_WIDGETS[this.contribution().kind]);
  protected readonly inputs = computed(() => {
    const widget = this.widget();
    switch (this.contribution().kind) {
      case "session:report":
        return { widget };
      case "session:website":
        return { widget, active: this.active() };
      default:
        return { widget, session: this.session(), active: this.active() };
    }
  });
}
