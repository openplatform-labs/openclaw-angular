import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { MarkdownRenderOptions } from "@ui/components/markdown-render-options.ts";
import { registerSkillWorkshopEnglish } from "@ui/i18n/locales/en-skill-workshop.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { MarkdownView } from "../../../shared/content-views/markdown-view";
import { diffLines, instructionsBody } from "../state/instructions";

registerEnglishCatalog(registerSkillWorkshopEnglish);

const DOCUMENT_OPTIONS: MarkdownRenderOptions = { mode: "document" };

/** The text of a skill or of one of its files, formatted when it is markdown. */
@Component({
  selector: "app-workshop-text",
  imports: [MarkdownView],
  template: `
    @if (markdown()) {
      <app-markdown-view class="sw-markdown" [source]="source()" [options]="options" />
    } @else {
      <pre class="sw-file">{{ source() }}</pre>
    }
  `,
  styleUrl: "../styles/content.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopText {
  readonly source = input.required<string>();
  readonly path = input("SKILL.md");

  protected readonly options = DOCUMENT_OPTIONS;
  protected readonly markdown = computed(() => this.path().endsWith(".md"));
}

/** What changed between two texts, line by line. Says so when nothing did, or when it is too much. */
@Component({
  selector: "app-workshop-diff",
  imports: [TranslatePipe, WorkshopText],
  template: `
    @if (changed(); as lines) {
      <div class="sw-diff">
        <div class="sw-diff__legend" aria-hidden="true">
          <span class="sw-diff__key sw-diff__key--remove">{{ beforeLabel() }}</span>
          <span class="sw-diff__key sw-diff__key--add">{{ afterLabel() }}</span>
        </div>
        <div class="sw-diff__lines">
          @for (line of lines; track $index) {
            <div [class]="'sw-diff__line sw-diff__line--' + line.kind">
              <span class="sw-diff__sign" aria-hidden="true">{{ signs[line.kind] }}</span>
              @switch (line.kind) {
                @case ("remove") {
                  <del class="sw-diff__text">{{ line.text }}</del>
                }
                @case ("add") {
                  <ins class="sw-diff__text">{{ line.text }}</ins>
                }
                @default {
                  <span class="sw-diff__text">{{ line.text }}</span>
                }
              }
            </div>
          }
        </div>
      </div>
    } @else {
      <div class="sw-well">
        <p class="sw-diff__same">
          {{
            lines() === null
              ? (tooLargeText() ?? ("skillWorkshop.viewer.diffTooLarge" | t))
              : ("skillWorkshop.viewer.noDiff" | t)
          }}
        </p>
        <app-workshop-text [source]="fallback()" />
      </div>
    }
  `,
  styleUrls: ["../styles/content.css", "../styles/diff.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopDiff {
  readonly before = input.required<string>();
  readonly after = input.required<string>();
  readonly beforeLabel = input.required<string>();
  readonly afterLabel = input.required<string>();
  readonly tooLargeText = input<string>();
  /** The text that is shown when there are no lines to compare. */
  readonly fallbackSide = input<"before" | "after">("before");

  protected readonly signs = { add: "+", remove: "−", same: "" } as const;
  protected readonly lines = computed(() => diffLines(this.before(), this.after()));
  protected readonly changed = computed(() => {
    const lines = this.lines();
    return lines?.some((line) => line.kind !== "same") ? lines : null;
  });
  protected readonly fallback = computed(() =>
    instructionsBody(this.fallbackSide() === "after" ? this.after() : this.before()),
  );
}

/** Instructions as they are, or a saved version of them beside those of today. */
@Component({
  selector: "app-workshop-version-content",
  imports: [TranslatePipe, WorkshopDiff, WorkshopText],
  template: `
    @let today = current();
    @if (today === undefined) {
      <div class="sw-well"><app-workshop-text [source]="body()" /></div>
    } @else {
      <app-workshop-diff
        [before]="content()"
        [after]="today"
        [beforeLabel]="'skillWorkshop.viewer.diffVersion' | t"
        [afterLabel]="'skillWorkshop.viewer.diffCurrent' | t"
      />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopVersionContent {
  readonly content = input.required<string>();
  /** The instructions of today. Without them there is nothing to compare. */
  readonly current = input<string>();

  protected readonly body = computed(() => instructionsBody(this.content()));
}
