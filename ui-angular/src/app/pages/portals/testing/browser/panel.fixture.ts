import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { PortalsView } from "../../views/portals-view";

/**
 * Test support only. The view as the side panel of a session has it, for `mock/screens.mjs
 * --component`: /portals?panel=mobile&portal=p3000 or /portals?environment=machine.
 */
@Component({
  selector: "app-portals-panel-fixture",
  imports: [PortalsView],
  template: `
    <openclaw-portals-page
      embedded
      [mobile]="search.get('panel') === 'mobile'"
      [requestedPortalId]="search.get('portal')"
      [requestedEnvironmentId]="search.get('environment')"
    />
  `,
  styles: `
    :host {
      display: flex;
      flex: none;
      width: 100%;
      max-width: 460px;
      height: 640px;
      overflow: hidden;
      border: 1px solid var(--border);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class PortalsPanelFixture {
  readonly routeId = input<string>();
  protected readonly search = new URLSearchParams(location.search);
}
