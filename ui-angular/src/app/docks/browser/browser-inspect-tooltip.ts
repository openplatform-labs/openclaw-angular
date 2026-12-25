import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { BrowserInspectedNode } from "@ui/components/browser/browser-client.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";

/** What the element below the pointer is, beside the pointer. */
@Component({
  selector: "app-browser-inspect-tooltip",
  imports: [TranslatePipe],
  template: `
    @let element = node();
    <div class="bp-tooltip__title">
      <span class="bp-tooltip__selector">{{ selector() }}</span>
      <span class="bp-tooltip__size">{{ size() }}</span>
    </div>
    @if (element.name) {
      <div class="bp-tooltip__row">
        <span>{{ "browser.inspectName" | t }}</span>
        <span>{{ element.name }}</span>
      </div>
    }
    @if (element.role) {
      <div class="bp-tooltip__row">
        <span>{{ "browser.inspectRole" | t }}</span>
        <span>{{ element.role }}</span>
      </div>
    }
    <div class="bp-tooltip__row">
      <span>{{ "browser.inspectFocusable" | t }}</span>
      <span>{{ element.focusable ? "✓" : "–" }}</span>
    </div>
  `,
  styles: `
    :host {
      position: absolute;
      z-index: 3;
      max-width: 320px;
      padding: 8px 10px;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: var(--bg);
      box-shadow: var(--shadow-md);
      font-size: 12px;
      pointer-events: none;
    }

    .bp-tooltip__title {
      display: flex;
      gap: 8px;
      align-items: baseline;
      justify-content: space-between;
    }

    .bp-tooltip__selector {
      color: var(--accent);
      font-family: var(--mono);
      word-break: break-all;
    }

    .bp-tooltip__size {
      color: var(--muted);
      white-space: nowrap;
    }

    .bp-tooltip__row {
      display: flex;
      gap: 12px;
      justify-content: space-between;
      margin-top: 4px;
      color: var(--muted);
    }

    .bp-tooltip__row span:last-child {
      overflow: hidden;
      color: var(--text);
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  `,
  host: {
    class: "bp-tooltip",
    "[style.left.%]": "place(pointer().x * 100)",
    "[style.top.%]": "place(pointer().y * 100 + 2)",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrowserInspectTooltip {
  readonly node = input.required<BrowserInspectedNode>();
  /** As a fraction of the page. */
  readonly pointer = input.required<{ readonly x: number; readonly y: number }>();

  protected readonly selector = computed(() => {
    const { tag, id, classes } = this.node();
    return [tag, id && `#${id}`, ...classes.map((name) => `.${name}`)].join("");
  });
  protected readonly size = computed(() => {
    const { width, height } = this.node().rect;
    return `${Math.round(width)} × ${Math.round(height)}`;
  });

  protected place(percent: number): number {
    return Math.min(92, Math.max(0, percent));
  }
}
