import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { type BoardReport, parseBoardReport } from "@openclaw-src/boards/board-report.ts";
import { registerBoardDocumentEnglish } from "@ui/i18n/locales/en-board-document.ts";
import type { BoardWidget } from "@ui/lib/board/types.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { BoardWidgetError } from "../cell/widget-error";
import { ReportChart } from "./report-chart";

registerEnglishCatalog(registerBoardDocumentEnglish);

/**
 * The widget `session:report`: text, figures, tables, charts and links as data, without any code of
 * the agent. The data is checked first, and shown as text only.
 *
 * Port of ui/src/lib/board/widgets/report.tsx.
 */
@Component({
  selector: "openclaw-report-widget",
  imports: [BoardWidgetError, ReportChart, TranslatePipe],
  templateUrl: "./report-widget.html",
  styleUrl: "./report-widget.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReportWidget {
  readonly widget = input<BoardWidget>();

  protected readonly content = computed(
    (): { readonly report?: BoardReport; readonly error?: unknown } => {
      try {
        return { report: parseBoardReport(this.widget()?.props) };
      } catch (error) {
        return { error };
      }
    },
    {
      equal: (previous, next) =>
        previous.report !== undefined &&
        next.report !== undefined &&
        JSON.stringify(previous.report) === JSON.stringify(next.report),
    },
  );
}
