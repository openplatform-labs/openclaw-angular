import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import type { DiffLine } from "@ui/lib/chat/tool-call-diff.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import type { SessionDiff } from "./session-diff";
import type { SessionDiffEntry } from "./session-diff-model";

/** From this many lines on, the arrows bring in only a part. The same as in session-diff-gaps.ts. */
const WHOLE_GAP_MAX = 25;
const GAP_PART = 20;

/** The unchanged lines between two changes, with what brings them in. */
@Component({
  selector: "app-session-diff-gap",
  imports: [IconDirective, TranslatePipe],
  template: `
    @if (diff().desktop()) {
      @if (canExpand()) {
        <button
          type="button"
          class="session-diff__context-toggle"
          [title]="label()"
          [attr.aria-label]="label()"
          [attr.aria-expanded]="isExpanded()"
          (click)="toggle()"
        >
          <span aria-hidden="true">···</span>
          <span class="session-diff__context-full">{{ label() }}</span>
          <span class="session-diff__context-short" aria-hidden="true">{{ shortLabel() }}</span>
        </button>
      } @else {
        <span class="session-diff__context-label" [title]="label()">
          <span aria-hidden="true">···</span>
          <span class="session-diff__context-full">{{ label() }}</span>
          @if (shortLabel(); as short) {
            <span class="session-diff__context-short">{{ short }}</span>
          }
        </span>
      }
    } @else if (canExpand()) {
      <span class="session-diff__gap-controls">
        <button
          type="button"
          [attr.aria-label]="'chat.sessionDiff.expandPreviousLines' | t: { count: part() }"
          (click)="diff().expandGap(entry(), line(), 'up')"
        >
          <svg [appIcon]="icons.up"></svg>
        </button>
        <button
          type="button"
          class="session-diff__gap-count"
          [attr.aria-label]="'chat.sessionDiff.expandAllLines' | t: { count: count() }"
          (click)="diff().expandGap(entry(), line(), 'all')"
        >
          {{ line().text }}
        </button>
        <button
          type="button"
          [attr.aria-label]="'chat.sessionDiff.expandNextLines' | t: { count: part() }"
          (click)="diff().expandGap(entry(), line(), 'down')"
        >
          <svg [appIcon]="icons.down"></svg>
        </button>
      </span>
    } @else {
      {{ line().text || "⋯" }}
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionDiffGap {
  readonly diff = input.required<SessionDiff>();
  readonly entry = input.required<SessionDiffEntry>();
  readonly line = input.required<DiffLine>();

  protected readonly icons = { up: iconData.chevronUp, down: iconData.chevronDown };
  protected readonly canExpand = computed(
    () => this.line().gap !== undefined && this.diff().canExpandGaps(this.entry()),
  );
  protected readonly isExpanded = computed(() =>
    this.entry().source.expandedGaps().has(this.line()),
  );
  protected readonly count = computed(() => String(this.line().gap?.count ?? 0));
  protected readonly part = computed(() => {
    const count = this.line().gap?.count ?? 0;
    return String(count <= WHOLE_GAP_MAX ? count : GAP_PART);
  });
  protected readonly label = computed(() => {
    const count = this.line().gap?.count;
    if (count === undefined) {
      return this.line().text;
    }
    const isOne = count === 1;
    return t(
      this.isExpanded()
        ? isOne
          ? "chat.sessionDiff.collapseContextLine"
          : "chat.sessionDiff.collapseContext"
        : isOne
          ? "chat.sessionDiff.unmodifiedLine"
          : "chat.sessionDiff.unmodifiedLines",
      { count: String(count) },
    );
  });
  protected readonly shortLabel = computed(() => {
    const count = this.line().gap?.count;
    return count === undefined
      ? null
      : t(count === 1 ? "chat.sessionDiff.contextLine" : "chat.sessionDiff.contextLines", {
          count: String(count),
        });
  });

  protected toggle(): void {
    if (this.isExpanded()) {
      this.diff().collapseGap(this.entry(), this.line());
    } else {
      void this.diff().expandGap(this.entry(), this.line(), "all");
    }
  }
}
