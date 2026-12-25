import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from "@angular/core";
import { hasNativeUpdateBridge } from "@ui/app/native-link-routing.ts";
import type { UpdateProgress } from "@ui/app/update-confirmation.ts";
import { isUpdateActionable } from "@ui/app/update-schedule-projection.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { storeSignal } from "../../core/state/store-signal";
import { SidebarUpdateCard, type SidebarUpdateCardProps } from "./sidebar-update-card";

const ADMIN = "operator.admin";

/** The update of the gateway in the inbox, with the rights of this connection. */
@Component({
  selector: "app-sidebar-update-surface",
  imports: [SidebarUpdateCard],
  template: `
    <openclaw-sidebar-update-card
      class="sidebar-issues-panel__update"
      data-attention-kind="updateAvailable"
      [props]="card()"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarUpdateSurface {
  readonly dismissible = input(false, { transform: booleanAttribute });
  readonly watchUpdateProgress =
    input<(listener: (progress: UpdateProgress) => void) => () => void>();
  readonly dismiss = output();
  /** Opens the page with all details of the update. */
  readonly reviewUpdate = output();

  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly overlays = storeSignal(
    this.context.overlays,
    () => this.context.overlays.snapshot,
  );
  private readonly gateway = storeSignal(this.context.gateway, () => this.context.gateway.snapshot);

  protected readonly card = computed((): Partial<SidebarUpdateCardProps> => {
    const { overlays } = this.context;
    const snapshot = this.overlays();
    const gateway = this.gateway();
    const canCheck = canCallGatewayMethod(gateway, "update.status", ADMIN);
    const canRun = canCallGatewayMethod(gateway, "update.run", ADMIN);
    return {
      compact: true,
      updateAvailable: snapshot.updateAvailable,
      updateSchedule: snapshot.updateSchedule,
      heldUpdateCampaignId: snapshot.heldUpdateCampaignId,
      updateBusy: snapshot.updateRunning || snapshot.updateReconciliationPending,
      updateRun: snapshot.updateRun,
      updateRunAcknowledged: snapshot.updateRunAcknowledged,
      connected: gateway.phase === "connected",
      serving: gateway.hello?.server,
      onAcknowledge: () => overlays.acknowledgeUpdateRun(),
      prepareRetry: this.prepareRetry,
      canStartNativeUpdate: () =>
        canCallGatewayMethod(this.context.gateway.snapshot, "update.run", ADMIN),
      onCheckStatus: canCheck ? () => overlays.refreshUpdateStatus() : undefined,
      statusBanner: snapshot.updateStatusBanner,
      watchUpdateProgress: this.watchUpdateProgress(),
      canUpdate: canCheck && canRun,
      canNativeUpdate: canRun,
      canHoldUpdate: canCallGatewayMethod(gateway, "update.hold", ADMIN),
      onUpdate: () => void overlays.runUpdate(),
      captureUpdateTarget: overlays.captureUpdateTarget,
      refreshRequired: false,
      onHoldUpdate: () => overlays.holdUpdate(),
      onReviewUpdate: () => this.reviewUpdate.emit(),
      onDismiss: this.dismissible() ? () => this.dismiss.emit() : undefined,
    };
  });

  /** Asks the gateway again before another attempt, and returns null when it may not start. */
  private readonly prepareRetry = async () => {
    const { gateway, overlays } = this.context;
    const canRetry = () => {
      const { snapshot } = gateway;
      const update = overlays.snapshot;
      return (
        !hasNativeUpdateBridge() &&
        snapshot.phase === "connected" &&
        canCallGatewayMethod(snapshot, "update.status", ADMIN) &&
        canCallGatewayMethod(snapshot, "update.run", ADMIN) &&
        !update.updateRunning &&
        !update.updateReconciliationPending &&
        update.updateSchedule?.campaign?.state !== "applying"
      );
    };
    if (!canRetry() || !(await overlays.refreshUpdateStatus()) || !canRetry()) {
      return null;
    }
    const { updateAvailable, updateSchedule } = overlays.snapshot;
    return isUpdateActionable(updateAvailable, updateSchedule, false)
      ? { updateAvailable, updateSchedule }
      : null;
  };
}
