import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { strokeIconData } from "@ui/components/icon-data-types.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { Spinner } from "../../../../shared/ui/spinner";
import type { CiCheckState, CiStatusView } from "../ci";
import type { CheckCount, CheckRollup } from "../pull-requests";

const STATUS_ICONS = {
  passed: iconData.check,
  failed: iconData.circleX,
  skipped: strokeIconData([
    ["circle", { cx: "12", cy: "12", r: "10" }],
    ["path", { d: "M8 12h8" }],
  ]),
  queued: iconData.clock,
} as const satisfies Partial<Record<CiCheckState, unknown>>;

/** The state of one job or step, named for everybody. */
@Component({
  selector: "app-ci-check-status",
  imports: [IconDirective, Spinner],
  template: `
    @let state = status().state;
    <span
      class="chat-ci__status"
      role="img"
      [attr.data-state]="state"
      [attr.aria-label]="status().label"
      [title]="status().label"
    >
      @if (state === "running") {
        <app-spinner [size]="15" />
      } @else {
        <svg [appIcon]="icons[state]"></svg>
      }
    </span>
  `,
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CiCheckStatus {
  readonly status = input.required<CiStatusView>();

  protected readonly icons = STATUS_ICONS;
}

const COUNT_ICONS = {
  failed: iconData.x,
  passed: iconData.check,
  skipped: iconData.circle,
} as const;

/** How many checks had each result: `counts` of the view models. */
@Component({
  selector: "app-checks-rows",
  imports: [IconDirective, Spinner],
  template: `
    @for (row of counts(); track row.state) {
      <div [class]="'chat-pr__checks-row chat-pr__checks-row--' + row.state">
        <span class="chat-pr__check-symbol" aria-hidden="true">
          @if (row.state === "running") {
            <app-spinner [size]="15" />
          } @else {
            <svg [appIcon]="icons[row.state]"></svg>
          }
        </span>
        <span class="chat-pr__checks-row-label">{{ row.label }}</span>
        <span class="chat-pr__checks-row-count">{{ row.count }}</span>
      </div>
    }
  `,
  styleUrl: "./styles/pull-request-checks.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChecksRows {
  readonly counts = input.required<readonly CheckCount[]>();

  protected readonly icons = COUNT_ICONS;
}

const ROLLUP_ICONS = {
  failed: iconData.circleX,
  passed: iconData.check,
  skipped: iconData.circle,
} as const;

/** The most important result, as the icon of a menu row. */
@Component({
  selector: "app-check-rollup-icon",
  imports: [IconDirective, Spinner],
  template: `
    <span class="oc-menu-item__icon chat-ci__status" [attr.data-state]="rollup()?.state">
      @if (icon(); as icon) {
        <svg [appIcon]="icon"></svg>
      } @else {
        <app-spinner [size]="15" />
      }
    </span>
  `,
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CheckRollupIcon {
  readonly rollup = input<CheckRollup>();

  protected readonly icon = computed(() => {
    const state = this.rollup()?.state;
    return state === "running" ? undefined : state ? ROLLUP_ICONS[state] : iconData.listChecks;
  });
}
