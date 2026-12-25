import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { DiffStat } from "@ui/lib/chat/tool-call-diff.ts";
import { useToolCardStyles } from "./tool-card-styles";

/** Added and removed lines. With `modified` it leaves out what is zero, and itself when all are. */
@Component({
  selector: "app-diff-stat-chips",
  template: `
    @if (showZeros() || stat().added > 0) {
      <span class="chat-diffstat__add">+{{ stat().added }}</span>
    }
    @if (showZeros() || stat().removed > 0) {
      <span class="chat-diffstat__del">-{{ stat().removed }}</span>
    }
    @if ((stat().modified ?? 0) > 0) {
      <span class="chat-diffstat__mod">~{{ stat().modified }}</span>
    }
  `,
  host: { "[class.chat-diffstat]": "shown()", "[style.display]": 'shown() ? null : "none"' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DiffStatChips {
  readonly stat = input.required<DiffStat & { modified?: number }>();
  protected readonly showZeros = computed(() => this.stat().modified === undefined);
  protected readonly shown = computed(() => {
    const { added, removed, modified } = this.stat();
    return this.showZeros() || Boolean(added || removed || modified);
  });

  constructor() {
    useToolCardStyles();
  }
}
