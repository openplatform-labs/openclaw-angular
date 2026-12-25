import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import { hasNativeUpdateBridge } from "@ui/app/native-link-routing.ts";
import { confirmAndStartUpdate, createUpdateProgressWatcher } from "@ui/app/update-confirmation.ts";
import type { CustodianAlert } from "@ui/components/custodian-alert-contract.ts";
import { registerUpdateActionsEnglish } from "@ui/i18n/locales/en-update-actions.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { ownerSignal } from "../../../core/adapters/owner-signal";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";

registerEnglishCatalog(registerUpdateActionsEnglish);

/** Something the operator should know, such as a failed update, with what is known about it. */
@Component({
  selector: "app-custodian-alert-card",
  imports: [CdsButton, IconButton, TranslatePipe],
  template: `
    <div class="custodian__alert-heading">
      <strong>{{ alert().title }}</strong>
      <button
        appIconButton
        class="custodian__nudge-dismiss"
        [size]="28"
        [icon]="close"
        [label]="'common.dismiss' | t"
        (click)="dismiss.emit()"
      ></button>
    </div>
    <ul class="custodian__alert-facts">
      @for (fact of alert().facts; track $index) {
        <li>{{ fact }}</li>
      }
    </ul>
    @if (alert().action; as action) {
      <cds-button
        class="custodian__alert-action"
        size="sm"
        [attr.title]="updateRefused() ? ('updates.adminRequiredTooltip' | t) : null"
        [disabled]="updateRefused()"
        (click)="run()"
        >{{ action.label }}</cds-button
      >
    }
  `,
  styleUrls: ["./styles/nudge.css", "./styles/alert-card.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "custodian__nudge custodian__alert-card", role: "status" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustodianAlertCard {
  readonly alert = input.required<CustodianAlert>();
  readonly dismiss = output<void>();

  protected readonly close = iconFor("x");
  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly snapshot = ownerSignal(() => this.context.gateway, {
    read: (gateway) => gateway.snapshot,
    subscribe: (gateway, notify) => gateway.subscribe(notify),
  });
  protected readonly updateRefused = computed(
    () => this.alert().action?.target.kind === "update" && !this.mayUpdate(this.snapshot()),
  );

  protected run(): void {
    const { context } = this;
    const target = untracked(this.alert).action?.target;
    if (target?.kind === "navigate") {
      context.navigate(target.routeId);
      return;
    }
    if (target?.kind !== "update" || !this.mayUpdate(context.gateway.snapshot)) {
      return;
    }
    const { overlays } = context;
    void confirmAndStartUpdate({
      isCurrentTarget: overlays.captureUpdateTarget(),
      canStartNativeUpdate: () => this.mayUpdate(context.gateway.snapshot),
      startGatewayUpdate: () => void overlays.runUpdate(),
      watchUpdateProgress: createUpdateProgressWatcher(context),
      onAcknowledge: () => overlays.acknowledgeUpdateRun(),
      onCheckStatus: () => overlays.refreshUpdateStatus(),
      onReviewUpdate: () => context.navigate("updates"),
      updateAvailable: overlays.snapshot.updateAvailable,
      updateSchedule: overlays.snapshot.updateSchedule,
      viaNativeApp: hasNativeUpdateBridge(),
    });
  }

  private mayUpdate(snapshot: Parameters<typeof canCallGatewayMethod>[0]): boolean {
    return canCallGatewayMethod(snapshot, "update.run", "operator.admin");
  }
}
