import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { PanelEmptyState } from "../../../shared/panel/empty-state";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import type { PortalsModel } from "../state/portals-model";

/** Why there is no portal to show: nothing is open, it is gone, or it may not be read. */
@Component({
  selector: "app-portals-empty",
  imports: [CdsButton, InlineAlert, PanelEmptyState, TranslatePipe],
  template: `
    @let state = model();
    @if (inPanel()) {
      <app-panel-empty-state
        [presentation]="mobile() ? 'mobile' : 'desktop'"
        [icon]="icons.panelsTopLeft"
        [heading]="
          (state.presentation().requestedPortalId
            ? 'portalsPage.embeddedUnavailableTitle'
            : 'portalsPage.embeddedEmptyTitle'
          ) | t
        "
        [description]="
          (state.presentation().requestedPortalId
            ? 'portalsPage.embeddedUnavailableBody'
            : 'portalsPage.embeddedEmptyBody'
          ) | t
        "
      />
    } @else {
      <section class="portals-empty" role="status" aria-live="polite">
        @switch (state.emptyReason()) {
          @case ("read-denied") {
            <div class="portals-empty__note">{{ "portalsPage.readPermissionDenied" | t }}</div>
          }
          @case ("loading") {
            <div class="portals-empty__title">{{ "portalsPage.loading" | t }}</div>
          }
          @default {
            @if (requested()) {
              <div class="portals-empty__title">{{ "portalsPage.unavailable" | t }}</div>
            } @else if (state.supported()) {
              <div class="portals-empty__title">{{ "portalsPage.emptyHint" | t }}</div>
            }
            @if (state.presentation().routePortalId) {
              <cds-button size="sm" kind="tertiary" (click)="state.showAll()">{{
                "portalsPage.restore" | t
              }}</cds-button>
            }
            @if (!state.supported()) {
              <div class="portals-empty__note">{{ "portalsPage.unsupported" | t }}</div>
            } @else if (!requested()) {
              <div class="portals-empty__prompts">
                <span>{{ "portalsPage.promptShow" | t }}</span>
                <span>{{ "portalsPage.promptStart" | t }}</span>
                <span>{{ "portalsPage.promptMakeAvailable" | t }}</span>
              </div>
            }
            @if (state.error(); as error) {
              <app-inline-alert tone="danger" role="none">{{ error }}</app-inline-alert>
            }
          }
        }
      </section>
    }
  `,
  host: { "[style.display]": "'contents'" },
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortalsEmpty {
  readonly model = input.required<PortalsModel>();
  readonly mobile = input(false);

  protected readonly icons = iconData;
  protected readonly requested = computed(() => {
    const { requestedPortalId, routePortalId } = this.model().presentation();
    return Boolean(requestedPortalId ?? routePortalId);
  });
  protected readonly inPanel = computed(() => {
    const model = this.model();
    const { embedded, requestedPortalId } = model.presentation();
    const reason = model.emptyReason();
    return (
      embedded &&
      (reason === "none" || reason === "unavailable") &&
      !model.error() &&
      !(this.mobile() && requestedPortalId)
    );
  });
}
