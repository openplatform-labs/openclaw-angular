import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, input, type TemplateRef } from "@angular/core";
import { registerChatToolLabelsEnglish } from "@ui/i18n/locales/en-chat-tool-labels.ts";
import type { SessionSplitDiffRow } from "@ui/lib/chat/session-diff-split.ts";
import type { DiffLine } from "@ui/lib/chat/tool-call-diff.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { DiffFoldPlaceholder, DiffFoldToggle, DiffLineText } from "../../tools/cards/diff-block";
import type { DiffPresentation } from "../../tools/cards/diff-presentation";

registerEnglishCatalog(registerChatToolLabelsEnglish);

@Component({
  selector: "[appSplitSide]",
  imports: [DiffFoldToggle, DiffLineText],
  template: `<span class="session-diff-split__gutter">
      @if (line(); as line) {
        <app-diff-fold-toggle [line]="line" [presentation]="presentation()" />{{
          line.lineNo ?? ""
        }}
      }</span
    ><span class="session-diff-split__sign">{{
      line() ? (side() === "left" ? "-" : "+") : ""
    }}</span>
    @if (line(); as line) {
      <span
        class="session-diff-split__text"
        [appDiffLineText]="line"
        [presentation]="presentation()"
      ></span>
    } @else {
      <span class="session-diff-split__text"></span>
    }`,
  host: {
    class: "session-diff-split__side",
    "[class.session-diff-split__side--left]": 'side() === "left"',
    "[class.session-diff-split__side--right]": 'side() === "right"',
    "[class.session-diff-split__side--filled]": "line() !== undefined",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SplitSide {
  readonly side = input.required<"left" | "right">({ alias: "appSplitSide" });
  readonly line = input.required<DiffLine | undefined>();
  readonly presentation = input.required<DiffPresentation>();
}

/** The changes of a file with the lines before on the left and those after on the right. */
@Component({
  selector: "app-session-split-diff",
  imports: [
    DiffFoldPlaceholder,
    DiffFoldToggle,
    DiffLineText,
    NgTemplateOutlet,
    SplitSide,
    TranslatePipe,
  ],
  template: `
    <div
      class="session-diff-split code-highlight"
      role="figure"
      [attr.aria-label]="'chat.toolCards.fileChanges' | t"
    >
      @for (row of presentation().visibility().rows; track firstLine(row)) {
        @if (row.kind === "pair") {
          <div class="session-diff-split__row session-diff-split__row--pair">
            <div appSplitSide="left" [line]="row.left" [presentation]="presentation()"></div>
            <div appSplitSide="right" [line]="row.right" [presentation]="presentation()"></div>
          </div>
        } @else if (row.line.kind === "skip") {
          <div class="session-diff-split__row session-diff-split__row--skip">
            <ng-container
              [ngTemplateOutlet]="renderSkip()"
              [ngTemplateOutletContext]="{ $implicit: row.line }"
            />
          </div>
        } @else {
          <div class="session-diff-split__row session-diff-split__row--context">
            <span class="session-diff-split__gutter"
              ><app-diff-fold-toggle [line]="row.line" [presentation]="presentation()" />{{
                row.line.lineNo ?? ""
              }}</span
            >
            <span class="session-diff-split__sign"></span>
            <span
              class="session-diff-split__text"
              [appDiffLineText]="row.line"
              [presentation]="presentation()"
            ></span>
          </div>
        }
        @if (presentation().visibility().rowPlaceholders.get(row); as fold) {
          <app-diff-fold-placeholder [fold]="fold" [presentation]="presentation()" />
        }
      }
    </div>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionSplitDiff {
  readonly presentation = input.required<DiffPresentation>();
  readonly renderSkip = input.required<TemplateRef<{ $implicit: DiffLine }>>();

  /** Rows are made anew when another file opens. Their lines stay. */
  protected readonly firstLine = (row: SessionSplitDiffRow) =>
    row.kind === "pair" ? (row.left ?? row.right) : row.line;
}
