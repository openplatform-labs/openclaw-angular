import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  type OnInit,
  inject,
  Injector,
  runInInjectionContext,
  type TemplateRef,
} from "@angular/core";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { registerChatToolLabelsEnglish } from "@ui/i18n/locales/en-chat-tool-labels.ts";
import type { ToolCardOutcome } from "@ui/lib/chat/chat-types.ts";
import type { DiffCodeFold } from "@ui/lib/chat/session-diff-folds.ts";
import type { DiffFilePaths, DiffLine } from "@ui/lib/chat/tool-call-diff.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { createDiffPresentation, type DiffPresentation } from "./diff-presentation";
import { DiffStatChips } from "./diff-stat-chips";
import { useToolCardStyles } from "./tool-card-styles";

registerEnglishCatalog(registerChatToolLabelsEnglish);
registerEnglishCatalog(registerChatSessionOptionalEnglish);

/** `<span appDiffLineText class="chat-diff__text" …></span>`: a line with its coloured parts. */
@Component({
  selector: "[appDiffLineText]",
  // One line: white space between the parts would show up in the code.
  template: `@if (tokens(); as tokens) {
      @for (token of tokens; track $index) {
        <span [class]="token.classes || null">{{ token.text }}</span>
      }
    } @else {
      <ng-container>{{ line().text }}</ng-container>
    }`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DiffLineText {
  readonly line = input.required<DiffLine>({ alias: "appDiffLineText" });
  readonly presentation = input.required<DiffPresentation>();
  protected readonly tokens = computed(() => this.presentation().tokens(this.line()));
}

/** Opens and closes the region of code that starts at a line. Nothing at other lines. */
@Component({
  selector: "app-diff-fold-toggle",
  imports: [IconDirective],
  template: `
    @if (fold(); as fold) {
      <button
        type="button"
        class="session-diff__code-toggle"
        [attr.aria-label]="label()"
        [attr.aria-expanded]="!folded()"
        (click)="presentation().toggle(fold)"
      >
        <svg [appIcon]="folded() ? right : down"></svg>
      </button>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DiffFoldToggle {
  readonly line = input.required<DiffLine>();
  readonly presentation = input.required<DiffPresentation>();
  protected readonly right = iconFor("chevronRight");
  protected readonly down = iconFor("chevronDown");
  protected readonly fold = computed(() =>
    this.presentation().visibility().starts.get(this.line()),
  );
  protected readonly folded = computed(() => {
    const fold = this.fold();
    return Boolean(fold && this.presentation().closed().has(fold.key));
  });
  protected readonly label = computed(() =>
    t(this.folded() ? "chat.sessionDiff.expandCodeRegion" : "chat.sessionDiff.collapseCodeRegion", {
      line: String(this.line().lineNo ?? ""),
    }),
  );
}

/** The row that stands for a closed region. */
@Component({
  selector: "app-diff-fold-placeholder",
  imports: [DiffStatChips, IconDirective],
  template: `
    <button
      type="button"
      class="session-diff__code-placeholder"
      (click)="presentation().toggle(fold())"
    >
      <svg [appIcon]="chevron"></svg>
      <span>{{ label() }}</span>
      <app-diff-stat-chips [stat]="{ added: fold().added, removed: fold().removed }" />
    </button>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DiffFoldPlaceholder {
  readonly fold = input.required<DiffCodeFold>();
  readonly presentation = input.required<DiffPresentation>();
  protected readonly chevron = iconFor("chevronRight");
  protected readonly label = computed(() =>
    t("chat.sessionDiff.foldedLines", { count: String(this.fold().count) }),
  );
}

/**
 * The changes of a file, one line below the other. Without `presentation` it prepares them itself
 * and has no folding, as in a tool card.
 */
@Component({
  selector: "app-diff-block",
  imports: [DiffFoldPlaceholder, DiffFoldToggle, DiffLineText, NgTemplateOutlet],
  template: `
    <div class="chat-diff code-highlight" role="figure" [attr.aria-label]="label()">
      @for (line of view.visibility().lines; track line) {
        <div
          [class]="
            line.kind === 'ctx' ? 'chat-diff__row' : 'chat-diff__row chat-diff__row--' + line.kind
          "
        >
          @if (hasLineNumbers()) {
            <span class="chat-diff__gutter">
              @if (presentation() && line.kind !== "skip") {
                <app-diff-fold-toggle [line]="line" [presentation]="view" />
              }
              {{ line.kind === "skip" ? "" : (line.lineNo ?? "") }}
            </span>
          }
          <span class="chat-diff__sign">{{
            line.kind === "add" ? "+" : line.kind === "del" ? "-" : ""
          }}</span>
          @if (line.kind !== "skip") {
            <span class="chat-diff__text" [appDiffLineText]="line" [presentation]="view"></span>
          } @else if (renderSkip(); as template) {
            <span class="chat-diff__text"
              ><ng-container
                [ngTemplateOutlet]="template"
                [ngTemplateOutletContext]="{ $implicit: line }"
            /></span>
          } @else {
            <span class="chat-diff__text">{{ line.text || "⋯" }}</span>
          }
        </div>
        @if (view.visibility().placeholders.get(line); as fold) {
          <app-diff-fold-placeholder [fold]="fold" [presentation]="view" />
        }
      }
    </div>
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DiffBlock implements OnInit {
  private readonly injector = inject(Injector);

  readonly lines = input.required<readonly DiffLine[]>();
  readonly outcome = input<ToolCardOutcome>("succeeded");
  readonly file = input<DiffFilePaths>({ path: "" });
  /** Draws a gap between two parts. The line is the context of the template. */
  readonly renderSkip = input<TemplateRef<{ $implicit: DiffLine }>>();
  /** From `createDiffPresentation()`, for a view that controls the folding. Fixed at the start. */
  readonly presentation = input<DiffPresentation>();

  protected view!: DiffPresentation;
  protected readonly hasLineNumbers = computed(() =>
    this.lines().some((line) => line.lineNo !== undefined),
  );
  protected readonly label = computed(() =>
    t(
      this.outcome() === "succeeded"
        ? "chat.toolCards.fileChanges"
        : "chat.toolCards.attemptedChanges",
    ),
  );

  constructor() {
    useToolCardStyles();
  }

  ngOnInit(): void {
    const { lines, file } = this;
    this.view =
      this.presentation() ??
      runInInjectionContext(this.injector, () =>
        createDiffPresentation({
          get lines() {
            return lines();
          },
          get file() {
            return file();
          },
        }),
      );
  }
}
