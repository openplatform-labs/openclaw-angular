import { ChangeDetectionStrategy, Component, ViewEncapsulation } from "@angular/core";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";

/** Someone without a name or picture, and everyone. */
@Component({
  selector: "app-unknown-person-avatar",
  imports: [IconDirective],
  template: `<svg [appIcon]="users"></svg>`,
  styles: `
    .activity-feed__unknown-avatar {
      display: grid;
      flex: none;
      place-items: center;
      box-sizing: border-box;
      width: 20px;
      height: 20px;
      border-radius: var(--radius-full);
      background: color-mix(in srgb, var(--text) 12%, var(--bg));
      color: var(--text);
    }

    .activity-feed__unknown-avatar svg {
      width: 12px;
      height: 12px;
    }

    @media (forced-colors: active) {
      .activity-feed__unknown-avatar {
        border: 1px solid CanvasText;
      }
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: { class: "activity-feed__unknown-avatar", "aria-hidden": "true" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnknownPersonAvatar {
  protected readonly users = iconFor("users");
}
