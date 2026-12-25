import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { flag } from "../../../shared/carbon/carbon-element";
import { PanelEmptyState } from "../../../shared/panel/empty-state";
import { Spinner } from "../../../shared/ui/spinner";
import { DESKTOP_ICONS } from "../desktop-icons";

/** What a chat pane shows in place of the screen. As `overlay` it lies over the last picture. */
@Component({
  selector: "app-desktop-status-surface",
  imports: [IconDirective, PanelEmptyState, Spinner],
  template: `
    @if (overlay()) {
      <span class="desktop-status-surface__icon" aria-hidden="true">
        <svg [appIcon]="icon"></svg>
        @if (pending()) {
          <span class="desktop-status-surface__spinner"><app-spinner /></span>
        }
      </span>
      <strong>{{ heading() }}</strong>
    } @else {
      <app-panel-empty-state
        presentation="desktop"
        [heading]="heading()"
        [description]="description()"
      >
        <span data-panel-icon class="desktop-status-surface__icon">
          <svg [appIcon]="icon"></svg>
          @if (pending()) {
            <span class="desktop-status-surface__spinner"><app-spinner /></span>
          }
        </span>
        <ng-container ngProjectAs="[data-panel-action]"><ng-content /></ng-container>
      </app-panel-empty-state>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex: 1;
      flex-direction: column;
      order: 2;
      min-height: 0;
      overflow: auto;
      color: var(--muted);
      text-align: center;
    }

    :host(.overlay) {
      position: absolute;
      z-index: 2;
      inset: 0;
      align-items: center;
      justify-content: center;
      padding: 24px;
      background: color-mix(in srgb, var(--bg) 75%, transparent);
      pointer-events: none;

      > .desktop-status-surface__icon {
        margin-block-end: 16px;
      }

      > strong {
        color: var(--text);
        font-size: 14px;
        font-weight: 500;
      }
    }

    .desktop-status-surface__icon {
      position: relative;
      display: flex;

      > svg {
        width: 36px;
        height: 36px;
        stroke-width: 1.5;
      }
    }

    .desktop-status-surface__spinner {
      position: absolute;
      inset-inline-end: -6px;
      inset-block-end: -5px;
      display: flex;
      padding: 2px;
      border-radius: 50%;
      background: var(--bg);
    }
  `,
  host: {
    class: "desktop-status-surface",
    "[class.overlay]": "overlay()",
    "[attr.role]": "overlay() ? 'status' : null",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DesktopStatusSurface {
  readonly heading = input.required<string>();
  readonly description = input("");
  readonly pending = input(false, { transform: flag });
  readonly overlay = input(false, { transform: flag });

  protected readonly icon = DESKTOP_ICONS.monitor;
}
