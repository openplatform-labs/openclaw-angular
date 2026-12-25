import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import darkText from "../../../../../../ui/src/assets/brand/openclaw-horizontal-dark-text.svg" with {
  loader: "dataurl",
};
import lightText from "../../../../../../ui/src/assets/brand/openclaw-horizontal-light-text.svg" with {
  loader: "dataurl",
};

/** The sidebar while the first connection is made. */
@Component({
  selector: "app-gateway-sidebar-skeleton",
  template: `
    <div class="sidebar-connection-skeleton" aria-hidden="true">
      <span class="sidebar-connection-skeleton__brand">
        <img class="sidebar-connection-skeleton__brand-light" alt="" [src]="darkText" />
        <img class="sidebar-connection-skeleton__brand-dark" alt="" [src]="lightText" />
      </span>
      <div class="sidebar-connection-skeleton__rows">
        @for (row of [0, 1, 2, 3]; track row) {
          <span class="sidebar-connection-skeleton__row"><span></span><span></span></span>
        }
      </div>
    </div>
  `,
  styleUrl: "./styles/gateway-skeleton.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GatewaySidebarSkeleton {
  protected readonly darkText = darkText;
  protected readonly lightText = lightText;
}

/** A round placeholder for the picture of an agent or of the user. */
@Component({
  selector: "app-gateway-identity-placeholder",
  template: "",
  styleUrl: "./styles/gateway-skeleton.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "gateway-identity-placeholder",
    "aria-hidden": "true",
    "[attr.data-kind]": "kind()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GatewayIdentityPlaceholder {
  readonly kind = input.required<"agent" | "user">();
}
