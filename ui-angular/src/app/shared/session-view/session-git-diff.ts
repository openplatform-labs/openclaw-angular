import { NgTemplateOutlet } from "@angular/common";
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from "@angular/core";
import { TranslatePipe } from "../../core/i18n/translate.pipe";

export type GitDiffCounts = { additions?: number; deletions?: number };
export type GitDiffClassPrefix = "session-hovercard" | "chat-pr" | "activity-feed";

/** `+12 −3`. The view around it styles the classes with its prefix. */
@Component({
  selector: "app-git-diff-values",
  template: `
    @if (additions(); as text) {
      <span [class]="classPrefix() + '__additions'">+{{ text }}</span>
    }
    @if (spaced()) {
      {{ " " }}
    }
    @if (deletions(); as text) {
      <span [class]="classPrefix() + '__deletions'">−{{ text }}</span>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GitDiffValues {
  readonly item = input.required<GitDiffCounts>();
  readonly classPrefix = input.required<GitDiffClassPrefix>();
  readonly locale = input<string>();
  readonly spaced = input(false, { transform: booleanAttribute });

  protected readonly additions = computed(() =>
    this.item().additions?.toLocaleString(this.locale()),
  );
  protected readonly deletions = computed(() =>
    this.item().deletions?.toLocaleString(this.locale()),
  );
}

/** The size of a change. With `open` it is a button that shows the difference. */
@Component({
  selector: "app-session-git-diff",
  imports: [GitDiffValues, NgTemplateOutlet, TranslatePipe],
  template: `
    @if (item().additions !== undefined || item().deletions !== undefined) {
      @if (open(); as open) {
        <button
          #source
          type="button"
          [class]="classPrefix() + '__diff'"
          [attr.aria-label]="'chat.sessionDiff.show' | t"
          (click)="open(source)"
        >
          <ng-container [ngTemplateOutlet]="values" />
        </button>
      } @else {
        <span [class]="classPrefix() + '__diff'">
          <ng-container [ngTemplateOutlet]="values" />
        </span>
      }
    }
    <ng-template #values>
      <app-git-diff-values
        [item]="item()"
        [classPrefix]="classPrefix()"
        [locale]="locale()"
        [spaced]="spaced()"
      />
    </ng-template>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionGitDiff {
  readonly item = input.required<GitDiffCounts>();
  readonly classPrefix = input.required<GitDiffClassPrefix>();
  readonly locale = input<string>();
  readonly spaced = input(false, { transform: booleanAttribute });
  /** `onOpen` of the source. Its presence makes the button, so it is not an output. */
  readonly open = input<(source: HTMLButtonElement) => void>();
}
