import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { flag } from "../carbon/carbon-element";

/**
 * The bar at the top of a panel, with a title or tabs at the start and buttons at the end:
 *
 *     <app-panel-header [heading]="'chat.sidePanel.files' | t">
 *       <button data-panel-action appIconButton [size]="28" [icon]="close" [label]="…"></button>
 *     </app-panel-header>
 *
 *     <app-panel-header withTabs><app-panel-tab-strip … /></app-panel-header>
 *
 * Icon buttons inside take the size and colour of the bar. Mark one that opens a new browser tab
 * with `data-new-tab-action`. `--rail-header-height`, `--rail-header-padding-start` and the other
 * `--rail-*` variables change the bar.
 */
@Component({
  selector: "app-panel-header",
  template: `
    <div class="start">
      @if (heading()) {
        <span class="title" [title]="heading()">{{ heading() }}</span>
      }
      <ng-content />
    </div>
    <div class="actions"><ng-content select="[data-panel-action]" /></div>
  `,
  host: { "[class.with-tabs]": "withTabs()" },
  styles: `
    :host {
      --icon-button-glyph: var(--rail-header-action-glyph-size);
      --icon-button-stroke: 1.6px;
      --icon-button-color: var(--rail-header-action-color);

      display: flex;
      flex: none;
      gap: 8px;
      align-items: center;
      justify-content: space-between;
      height: var(--rail-header-height);
      min-height: var(--rail-header-height);
      padding: 0 var(--rail-header-padding-end) 0 var(--rail-header-padding-start);
      border-bottom: var(--rail-divider-size, 1px) solid var(--rail-divider-color, var(--border));
      background: var(--rail-header-background);
    }

    :host(.with-tabs) {
      --rail-header-height: 46px;
      --rail-header-padding-start: 8px;
    }

    .start {
      display: flex;
      flex: 1 1 auto;
      gap: 8px;
      align-items: center;
      min-width: 0;
    }

    .title {
      overflow: hidden;
      color: var(--text);
      font-size: var(--rail-header-title-size);
      font-weight: var(--rail-header-title-weight);
      line-height: 1.2;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .actions {
      display: flex;
      flex: none;
      gap: var(--rail-header-action-gap);
      align-items: center;

      &:empty {
        display: none;
      }
    }

    :host(.with-tabs) .actions {
      padding-inline-start: 8px;
      border-inline-start: 1px solid var(--border);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PanelHeader {
  readonly heading = input("");
  /** The lower bar of a dock with tabs. A line sets the buttons apart from the tabs. */
  readonly withTabs = input(false, { transform: flag });
}
