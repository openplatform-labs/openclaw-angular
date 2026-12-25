import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { iconMask, type IconName } from "../ui/icons";

/**
 * `<i [appSessionCssIcon]="'gitFork'"></i>`: the small icons of a session row. Without a size the
 * class decides it, so that the rail and the team slots can draw them larger.
 */
@Component({
  selector: "i[appSessionCssIcon]",
  template: "",
  styles: `
    .session-css-icon {
      display: inline-block;
      flex: none;
      background: currentColor;
      mask: center / contain no-repeat;
    }

    :where(.session-css-icon) {
      width: 12px;
      height: 12px;
    }

    @media (forced-colors: active) {
      .session-css-icon {
        background: CanvasText;
        forced-color-adjust: none;
      }
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "session-css-icon",
    "aria-hidden": "true",
    "[style.width.px]": "size()",
    "[style.height.px]": "size()",
    "[style.mask-image]": "mask()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionCssIcon {
  readonly appSessionCssIcon = input.required<IconName>();
  readonly size = input<number>();
  readonly stroke = input(2);
  protected readonly mask = computed(() => iconMask(this.appSessionCssIcon(), this.stroke()));
}
