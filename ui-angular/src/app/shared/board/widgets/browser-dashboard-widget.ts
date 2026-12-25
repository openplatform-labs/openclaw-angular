import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { BoardGetParams } from "@openclaw/gateway-protocol";
import type { BoardWidget } from "@ui/lib/board/types.ts";
import { sameScope } from "../../../core/adapters/owner-context";
import { injectBoardApplication } from "../application";
import { BrowserDashboardView } from "./browser-dashboard";

/**
 * The widget `browser:dashboard`: a browser that belongs to the widget and that everybody who sees
 * the board shares. Port of ui/src/lib/board/widgets/browser.tsx.
 */
@Component({
  selector: "openclaw-browser-dashboard-widget",
  imports: [BrowserDashboardView],
  template: `
    @for (current of [scope()]; track current) {
      <app-browser-dashboard [widget]="widget()" [session]="session()" [active]="active()" />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrowserDashboardWidget {
  readonly widget = input<BoardWidget>();
  readonly session = input<BoardGetParams>({ sessionKey: "" });
  readonly active = input(true);

  private readonly application = injectBoardApplication();
  /** Everything that the browser belongs to. */
  protected readonly scope = computed(
    () => {
      const snapshot = this.application.gateway();
      const widget = this.widget();
      return {
        client: snapshot?.client,
        key: JSON.stringify([
          this.session(),
          widget?.instanceId,
          widget?.name,
          widget?.props,
          snapshot?.hello?.auth,
        ]),
      };
    },
    { equal: sameScope },
  );
}
